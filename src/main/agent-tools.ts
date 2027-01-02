import { BreakdownSchema } from '../shared/workspace/breakdown.js'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AskUserSchema } from '../shared/ask-user.js'
import { FILMING_MAX, JoiningSchema, SHOWN, STEP_STATES, type CrewMember, type Task } from '../shared/workspace/records.js'
export { AnswerSchema, type Answer, type AskUser } from '../shared/ask-user.js'

// The tools ForeLens offers the agents' programs (Claude Code, Codex) over MCP, from a server on this computer only.
// Each run reaches it at /mcp/<run id>/<secret>, so a call is known to come from that run.

export const ASK_USER_TOOL = {
  name: 'ask_user',
  description:
    'Ask the user what you need to know before you go on, as a card of one to four questions. The call waits until the user answers; ' +
    'the result is their answers (the options they picked and anything they wrote, each naming its question by index from 0). ' +
    'What the user has to judge by eye, such as how near the camera is, where the light comes from, where somebody stands, a colour or a look, is shown, never described: every option then carries a `picture` of what it leads to, alike in all but that. The questions are about what is seen in the film, in words a viewer uses. ' +
    "Use it when you genuinely need an answer to continue. Put every answer you are offering in the options; each question also gets a line for the user's own words.",
  inputSchema: z.toJSONSchema(AskUserSchema),
}

export const ASSIGN_TOOL = {
  name: 'assign_task',
  description:
    "Hand a piece of work to an agent of the crew, by its name. It goes into that agent's chat as a task from you and starts once your reply is finished, or as soon as you ask the user something. " +
    'Say everything the agent needs: what to do, for which scene or character, and what it should hand back. ' +
    'End your reply by telling the user who you have given what to do, and that you will check it when it comes back.',
  inputSchema: z.toJSONSchema(
    z.object({
      agent: z.string().min(1).describe("The agent's name, as the crew list gives it"),
      title: z.string().min(1).max(60).describe("A few words naming the work, in the user's language; the user sees them while the agent works"),
      task: z.string().min(1).describe("The work, in the user's language"),
    }),
  ),
}

export const ASK_DIRECTOR_TOOL = {
  name: 'ask_director',
  description:
    "Pass on to the project's director what is the director's to do, such as a new scene, a change to the script, or adding an agent to the crew or removing one. " +
    "It goes into the director's chat as a message from you and is taken up once your reply is finished. From then on it is the director's: nothing comes back to you and there is nothing for you to check. " +
    'End your reply by telling the user that the director has it and will answer them in its own chat.',
  inputSchema: z.toJSONSchema(
    z.object({
      title: z.string().min(1).max(60).describe("A few words naming it, in the user's language; the user sees them"),
      request: z.string().min(1).describe("What the user wants, in the user's language, with all they said about it: the director has not read your chat"),
    }),
  ),
}

const NewMemberSchema = z.object({
  name: z.string().trim().min(1).max(40).describe("A name nobody in the crew has yet, in the user's language; an actor goes by the character's name"),
  template: JoiningSchema.describe(
    'filming: stages and shoots scenes and makes their clips; actor: plays one character; general: whatever its responsibility says',
  ),
  responsibility: z
    .string()
    .min(1)
    .describe("What it is responsible for, in the user's language, told apart from what others of its kind do, such as which scenes"),
  plays: z.string().min(1).optional().describe('For an actor: the character, named exactly as in the script'),
})
export const CrewChangeSchema = z.object({
  add: z.array(NewMemberSchema).default([]),
  remove: z.array(z.string()).default([]).describe('The names of the agents to remove, as the crew list gives them'),
})

export const CREW_TOOL = {
  name: 'change_crew',
  description:
    'Add agents to the crew and remove agents from it. An agent added is there at once: it can be given work in the same reply. ' +
    'An agent removed stops what it is doing, and what it made stays in the project. The director, the filming agent and the audiovisual agent the project started with cannot be removed.',
  inputSchema: z.toJSONSchema(CrewChangeSchema, { io: 'input' }),
}

// Who joins and who leaves, or why the change cannot be made; nothing is changed by halves.
export function changeCrew(crew: CrewMember[], { add, remove }: z.infer<typeof CrewChangeSchema>): { add: CrewMember[]; remove: string[] } | string {
  if (add.length + remove.length === 0) return 'Say whom to add or whom to remove.'
  const leaving = remove.map((name) => crew.find((a) => a.name === name) ?? name)
  const stranger = leaving.find((a) => typeof a === 'string')
  if (stranger !== undefined) return `There is no agent named ${stranger}. The crew: ${crew.map((a) => a.name).join(', ')}.`
  const gone = leaving.filter((a) => typeof a !== 'string')
  const kept = gone.find((a) => a.addedBy === 'default')
  if (kept) return `${kept.name} came with the project and cannot be removed.`
  const next = crew.filter((a) => !gone.includes(a))
  for (const { name, template, responsibility, plays } of add) {
    if (next.some((a) => a.name === name)) return `There is already an agent named ${name}.`
    const taken = plays && next.find((a) => a.boundEntityId === plays)
    if (taken) return `${taken.name} already plays ${plays}.`
    if (template === 'actor' && !plays) return `Say which character ${name} plays.`
    next.push({
      id: `agent-${randomUUID()}`,
      name,
      template,
      description: responsibility,
      addedBy: 'director',
      ...(template === 'actor' ? { boundEntityId: plays! } : {}),
    })
  }
  if (add.some((a) => a.template === 'filming') && next.filter((a) => a.template === 'filming').length > FILMING_MAX)
    return `There can be ${FILMING_MAX} filming agents at most. Give the scenes to those there are.`
  return { add: next.filter((a) => !crew.includes(a)), remove: gone.map((a) => a.id) }
}

export const StopSchema = z.object({
  ids: z.array(z.string()).default([]).describe('The ids of the work to stop; left out to see the list of what is going on and waiting'),
  why: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Always with ids: why it is stopped and what is to wait for what, in a sentence in the user's language. It stands in the chat, and the agent reads it before it does anything else",
    ),
})
export const STOP_TOOL = {
  name: 'stop_work',
  description:
    'Stop work the user no longer wants: a turn an agent is in, work waiting for an agent, a background job. Call it without ids to see what there is, then with the ids to stop and why. ' +
    "The director can stop anybody's work, every other agent its own. What was made so far stays. A generation that has been submitted cannot be called back and is not listed.",
  inputSchema: z.toJSONSchema(StopSchema, { io: 'input' }),
}

// The work that can be stopped: turns going on, and work waiting. A result waiting to be checked is not work to stop.
export function stoppable(tasks: Task[], by: { agentId: string; director: boolean; runId: string }): Task[] {
  return tasks.filter(
    (k) =>
      (by.director || k.agentId === by.agentId) &&
      by.runId !== `run-${k.id}` &&
      (k.status === 'in_progress' || (k.status === 'queued' && k.source !== 'report' && k.assignedBy !== 'background')),
  )
}

export const TableSchema = z.object({
  rows: z
    .array(
      z.object({
        title: z.string().min(1).max(80).describe("The work and what it is for, such as the scene, in the user's language"),
        who: z.string().optional().describe('The agent who does it, by its name in the crew list; left out when it is yet to be decided'),
        state: z
          .enum(STEP_STATES)
          .describe(
            "todo; in_progress; awaiting_user: only for the script and the film's plan with its shots, before the work begins, and for the whole film at the very end, once review_film finds nothing: a card above your message box shows the user its title, buttons that open what it is about, buttons to agree or not, and a line for what to change, so do not ask with ask_user besides; checking: ForeLens sets it while somebody looks; done: made, and right by your own look. ForeLens then has somebody who did not make it check the row, unless its pictures and clips were looked at already, and only when they pass it is it done; else it goes back to in_progress and you are told why. The user judges pictures and clips by looking at them and pinning notes, so those never wait for them",
          ),
        files: z
          .array(z.string().min(1))
          .optional()
          .describe(
            'For done: what was made, all of it, pictures, videos, sounds, scenes or texts, by path in the project folder, such as generated/mei.png; whoever checks the row looks at these. For awaiting_user: what the user looks at to agree, when it is a file of its own; the script, the plan, the shots and the whole film go into shows',
          ),
        shows: z
          .array(z.enum(SHOWN))
          .optional()
          .describe(
            'For awaiting_user: what the user looks at in ForeLens to agree. Each gives the card a button that opens it: original, script, plan (picture and sound), shots, or film, which plays the finished film from its beginning. A row that waits for the user always has shows or files',
          ),
        remakes: z
          .string()
          .optional()
          .describe('Only on a row ForeLens put in: the file this row makes again. Leave it on the row; done once the film shows a new one in its place'),
      }),
    )
    .min(1),
})
export const TABLE_TOOL = {
  name: 'task_table',
  description:
    "Writes the film's task table, which the user sees in your tasks tab: all the work from here to the finished film, in the order it is done. " +
    'Give the whole table every time; it takes the place of the one before, so rows can be added, changed, moved and left out. Every row goes the same way: on the list, made, checked by somebody else, done. The checks take some minutes. You need not wait for them: go on, or end your reply, and what they found comes to you as a message. When a picture or voice is exchanged, ForeLens puts in a row for everything the film still shows that was made from the old one; those stay until each is made again and checked.',
  inputSchema: z.toJSONSchema(TableSchema),
}

export const PlanSchema = z.object({
  plan: BreakdownSchema.describe(
    'The whole of it, every scene, also what stays as it was; "original" can come alone at any time, and the rest then stays as it was',
  ),
  meant: z
    .array(z.string().min(1))
    .default([])
    .describe("What is so on purpose, each with the reason: lines and turns of the story that are the user's own, what they want decided by chance"),
})
export const PLAN_TOOL = {
  name: 'write_plan',
  description:
    'Writes the breakdown of the film into the project: its plan, the script, the scenes with their shots, the people, places and props. ' +
    'First somebody who did not write it judges it, one stage after the other: the script, whether the story works; the look and sound of the film; the shots, whether two people who cannot ask would make the same scenes from the words, in space, movement, feeling, looks, light, camera, time and sound, and whether it could happen at all. ForeLens brings that agent itself; it takes some minutes. Every scene is judged once: what you change afterwards goes in without a second look. ' +
    'What is found is severe, major or minor. Only what is severe, because it contradicts itself or could never happen, is sent back: nothing is written until you have settled it in the words, brought what rests on it in line, and called it again. Everything else is noted and holds nothing up: the user reads it, and sees it with the sample. Do not write the plan again for it. ' +
    'It takes the place of the breakdown before, so give the whole of it every time; only "original" can come alone, and is not judged.',
  inputSchema: z.toJSONSchema(PlanSchema, { io: 'input' }),
}

export const BACKGROUND_TOOL = {
  name: 'run_in_background',
  description:
    'Start a piece of work that takes more than a minute (building a set, making a model, cutting clips together, checking what is there) in the background, and return at once. ' +
    'A worker with your role, your project folder and your tools, except those that ask the user and `generate`, does it: call `generate` yourself, which goes on in the background by itself; several can run at the same time. When it finishes, its report comes back to you as a new message, which can only reach you after your present reply has ended: never sleep or wait for it. Check the result then and tell the user. ' +
    'The brief is all the worker knows of the conversation, so write everything it needs.',
  inputSchema: z.toJSONSchema(
    z.object({
      title: z.string().min(1).max(60).describe("A few words naming the work, in the user's language"),
      brief: z.string().min(1).describe('The whole job: what to do, where, and what to report back'),
    }),
  ),
}

// One tool a run offers: its MCP description and what calling it does. The text goes back to the agent; an error
// result says what was wrong with the call.
export interface Tool {
  name: string
  description: string
  inputSchema: unknown
  // The signal says that the agent no longer waits for the answer.
  run(args: unknown, signal: AbortSignal): Promise<ToolAnswer>
}
export interface ToolAnswer {
  text: string
  error?: boolean
}
interface Run {
  secret: string
  tools: Tool[]
}
const runs = new Map<string, Run>()
let port: number | null = null

// The address a run's program reaches the tools at; the server starts on the first run.
export async function toolsAddress(runId: string, tools: Tool[]): Promise<string> {
  const secret = randomUUID()
  runs.set(runId, { secret, tools })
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
  const message = JSON.parse(await read(req)) as {
    id?: number | string
    method: string
    params?: { name?: string; arguments?: unknown; protocolVersion?: string }
  }
  if (message.id === undefined) return void res.writeHead(202).end()
  const reply = (result: unknown): void =>
    void res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: message.id, result }))
  if (message.method === 'initialize')
    return reply({
      protocolVersion: message.params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'forelens', version: '0.0.0' },
    })
  if (message.method === 'tools/list') return reply({ tools: run.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) })
  const tool = message.method === 'tools/call' ? run.tools.find((t) => t.name === message.params?.name) : undefined
  if (tool) {
    const given = new AbortController()
    res.on('close', () => given.abort())
    const result = await tool
      .run(message.params?.arguments ?? {}, given.signal)
      .catch((error: unknown) => ({ text: error instanceof Error ? error.message : String(error), error: true }))
    return reply({ ...(result.error ? { isError: true } : {}), content: [{ type: 'text', text: result.text }] })
  }
  if (message.method === 'ping') return reply({})
  res
    .writeHead(200, { 'content-type': 'application/json' })
    .end(JSON.stringify({ jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `unknown method ${message.method}` } }))
}

// ForeLens's tools for an agent of the registry: every one of them can start an MCP server and speak to it over stdio,
// so this passes the messages on to the tool server of this app. While a tool works (the user may take an hour to
// answer a card) it reports progress, which keeps the agent from giving the call up.
export const TOOLS_BRIDGE = `
const say = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
const calls = new Map()
require('node:readline').createInterface({ input: process.stdin }).on('line', async (line) => {
  if (!line.trim()) return
  const m = JSON.parse(line)
  if (m.method === 'notifications/cancelled') return calls.get(m.params?.requestId)?.destroy()
  const token = m.params?._meta?.progressToken
  let progress = 0
  const beat = token === undefined ? undefined : setInterval(() => say({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: token, progress: ++progress } }), 10000)
  try {
    const { status, text } = await new Promise((done, failed) => {
      const req = require('node:http').request(process.env.FORELENS_TOOLS, { method: 'POST', headers: { 'content-type': 'application/json' } }, (res) => {
        let text = ''
        res.setEncoding('utf8').on('data', (c) => (text += c)).on('end', () => done({ status: res.statusCode, text }))
      })
      if (m.id !== undefined) calls.set(m.id, req)
      req.on('error', failed).end(line)
    })
    if (m.id !== undefined) say(status === 200 ? JSON.parse(text) : { jsonrpc: '2.0', id: m.id, error: { code: -32603, message: 'ForeLens answered ' + status } })
  } catch (error) {
    if (m.id !== undefined) say({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: String(error) } })
  } finally {
    calls.delete(m.id)
    clearInterval(beat)
  }
}).on('close', () => process.exit())`
