import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AskUserSchema, type Answer, type AskUser } from '../shared/ask-user.js'
export { AnswerSchema, type Answer, type AskUser } from '../shared/ask-user.js'

// The tools ForeLens offers the agents' programs (Claude Code, Codex) over MCP, from a server on this computer only.
// Each run reaches it at /mcp/<run id>/<secret>, so a call is known to come from that run.


const ASK_USER_TOOL = {
  name: 'ask_user',
  description:
    'Ask the user what you need to know before you go on, as a card of one to four questions. The call waits until the user answers; ' +
    'the result is their answers (the options they picked and anything they wrote, each naming its question by index from 0). ' +
    'Use it when you genuinely need an answer to continue. Put every answer you are offering in the options; each question also gets a line for the user\'s own words.',
  inputSchema: z.toJSONSchema(AskUserSchema),
}

const ASSIGN_TOOL = {
  name: 'assign_task',
  description:
    'Hand a piece of work to an agent of the crew, by its name. It goes into that agent\'s chat as a task from you and starts once your reply is finished. ' +
    'Say everything the agent needs: what to do, for which scene or character, and what it should hand back.',
  inputSchema: z.toJSONSchema(z.object({ agent: z.string().min(1).describe('The agent\'s name, as the crew list gives it'), task: z.string().min(1).describe('The work, in the user\'s language') })),
}

const BACKGROUND_TOOL = {
  name: 'run_in_background',
  description:
    'Start a piece of work that takes more than a minute (building a set, making a model, generating pictures or video) in the background, and return at once. ' +
    'A worker with your role, your project folder and your tools does it; several can run at the same time. When it finishes, its report comes back to you as a message: check the result then and tell the user. ' +
    'The brief is all the worker knows of the conversation, so write everything it needs.',
  inputSchema: z.toJSONSchema(z.object({ title: z.string().min(1).max(60).describe('A few words naming the work, in the user\'s language'), brief: z.string().min(1).describe('The whole job: what to do, where, and what to report back') })),
}

// What a run can do through the tools; a tool is offered only when its handler is given.
export interface RunTools {
  // Shows the card in the run's chat and settles with the user's answers.
  ask?(card: AskUser): Promise<Answer>
  // Hands work to the agent of that name; an error message when there is none.
  assign?(agent: string, task: string): string | null
  // Starts a job in the background.
  background?(title: string, brief: string): void
}
interface Run extends RunTools {
  secret: string
}
const runs = new Map<string, Run>()
let port: number | null = null

// The address a run's program reaches the tools at; the server starts on the first run.
export async function toolsAddress(runId: string, tools: RunTools): Promise<string> {
  const secret = randomUUID()
  runs.set(runId, { secret, ...tools })
  if (port === null) port = await start()
  return `http://127.0.0.1:${port}/mcp/${runId}/${secret}`
}
export const forgetRun = (runId: string): void => void runs.delete(runId)

function start(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer((req, res) => void handle(req, res))
    // A call stays open while the user answers.
    server.requestTimeout = 0
    server.listen(0, '127.0.0.1', () => resolve((server.address() as { port: number }).port))
  })
}

const read = (req: IncomingMessage): Promise<string> =>
  new Promise((resolve) => {
    let body = ''
    req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')))
    req.on('end', () => resolve(body))
  })

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const [, mcp, runId, secret] = (req.url ?? '').split('/')
  const run = mcp === 'mcp' && runId ? runs.get(runId) : undefined
  if (!run || run.secret !== secret) return void res.writeHead(404).end()
  if (req.method !== 'POST') return void res.writeHead(405).end()
  const message = JSON.parse(await read(req)) as { id?: number | string; method: string; params?: { name?: string; arguments?: unknown; protocolVersion?: string } }
  if (message.id === undefined) return void res.writeHead(202).end()
  const reply = (result: unknown): void => void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }))
  if (message.method === 'initialize') return reply({ protocolVersion: message.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'forelens', version: '0.0.0' } })
  if (message.method === 'tools/list') return reply({ tools: [run.ask && ASK_USER_TOOL, run.assign && ASSIGN_TOOL, run.background && BACKGROUND_TOOL].filter(Boolean) })
  const fail = (text: string): void => reply({ isError: true, content: [{ type: 'text', text }] })
  const ok = (text: string): void => reply({ content: [{ type: 'text', text }] })
  if (message.method === 'tools/call' && message.params?.name === 'ask_user' && run.ask) {
    const card = AskUserSchema.safeParse(message.params.arguments)
    if (!card.success) return fail(z.prettifyError(card.error))
    const answers = await run.ask(card.data)
    return ok(JSON.stringify({ answers }))
  }
  if (message.method === 'tools/call' && message.params?.name === 'assign_task' && run.assign) {
    const args = z.object({ agent: z.string().min(1), task: z.string().min(1) }).safeParse(message.params.arguments)
    if (!args.success) return fail(z.prettifyError(args.error))
    const problem = run.assign(args.data.agent, args.data.task)
    return problem ? fail(problem) : ok(`Handed to ${args.data.agent}; it starts once your reply is finished.`)
  }
  if (message.method === 'tools/call' && message.params?.name === 'run_in_background' && run.background) {
    const args = z.object({ title: z.string().min(1), brief: z.string().min(1) }).safeParse(message.params.arguments)
    if (!args.success) return fail(z.prettifyError(args.error))
    run.background(args.data.title, args.data.brief)
    return ok('Started in the background. Its report will come to you as a message when it is done; tell the user what you started and carry on.')
  }
  if (message.method === 'ping') return reply({})
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `unknown method ${message.method}` } }))
}
