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

interface Run {
  secret: string
  // Shows the card in the run's chat and settles with the user's answers.
  ask(card: AskUser): Promise<Answer>
}
const runs = new Map<string, Run>()
let port: number | null = null

// The address a run's program reaches the tools at; the server starts on the first run.
export async function toolsAddress(runId: string, ask: Run['ask']): Promise<string> {
  const secret = randomUUID()
  runs.set(runId, { secret, ask })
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
  if (message.method === 'tools/list') return reply({ tools: [ASK_USER_TOOL] })
  if (message.method === 'tools/call' && message.params?.name === 'ask_user') {
    const card = AskUserSchema.safeParse(message.params.arguments)
    if (!card.success) return reply({ isError: true, content: [{ type: 'text', text: z.prettifyError(card.error) }] })
    const answers = await run.ask(card.data)
    return reply({ content: [{ type: 'text', text: JSON.stringify({ answers }) }] })
  }
  if (message.method === 'ping') return reply({})
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `unknown method ${message.method}` } }))
}
