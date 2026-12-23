import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { AskUserSchema } from '../shared/ask-user.js'
import { ASK_USER_TOOL, ASSIGN_TOOL, BACKGROUND_TOOL, forgetRun, toolsAddress, type Answer, type AskUser, type Tool } from './agent-tools.js'
import { builtinCodex, type Builtin } from './builtin-codex.js'
import { WEB_TOOLS } from './web.js'
import { filmTools, type Studio } from './film-tools.js'
import { writeProjectRules } from './project-rules.js'
import { setWaiting, waitForTask, type WaitingTask } from './gateway.js'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// The coding agents ForeLens drives: the user's own installed and signed-in `claude` and `codex`, whose credentials
// ForeLens never handles (docs/engineering/architecture-research.md section 7), and `builtin`, the open-source Codex
// that comes with the app and works with the user's gateway key.
export type AgentProgram = 'claude' | 'codex' | 'builtin'
export type OwnProgram = Exclude<AgentProgram, 'builtin'>
export interface AgentStatus {
  installed: boolean
  loggedIn: boolean
  // What ForeLens is doing for this program now, after the user asked for it.
  busy: 'install' | 'login' | null
}
// What a run reports: reply text as it streams, then the whole reply, or why it failed.
export type AgentEvent =
  | { runId: string; kind: 'delta'; text: string }
  | { runId: string; kind: 'done'; text: string }
  | { runId: string; kind: 'error'; message: string }
  | { runId: string; kind: 'ask'; callId: string; card: AskUser }
  | { runId: string; kind: 'thinking'; text: string }
  | { runId: string; kind: 'tool'; tool: AgentTool | null }
  // The director handed work to an agent of the crew.
  | { runId: string; kind: 'assign'; agent: string; title: string; task: string }
  // A job an agent started in the background, as it starts and ends; the run that started it may be over by then.
  | { runId: string; kind: 'background'; projectId: string; agentId: string; title: string; state: 'started' | 'done' | 'failed'; report: string }
  // What a background job is doing now: the last thing its worker said, and the tool it is using.
  | { runId: string; kind: 'backgroundProgress'; projectId: string; said: string; tool: AgentTool | null }

// GUI apps on macOS start without the user's shell environment: PATH is short, so `python3` in the user's own hooks
// is the system one instead of theirs. The agents run with the environment of the user's login shell, read once at
// start as VS Code does; until it arrives, or if the shell fails, the places these CLIs are installed are added.
let shellEnv: NodeJS.ProcessEnv | undefined
if (process.platform !== 'win32') {
  const mark = randomUUID()
  const script = `printf ${mark}; '${process.execPath}' -p 'JSON.stringify(process.env)'; printf ${mark}`
  execFile(process.env['SHELL'] || '/bin/zsh', ['-ilc', script], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 10_000 }, (error, stdout) => {
    try {
      const read = z.record(z.string(), z.string()).parse(JSON.parse(stdout.split(mark)[1] ?? ''))
      delete read['ELECTRON_RUN_AS_NODE']
      if (!error) shellEnv = read
    } catch {
      shellEnv = undefined
    }
  })
}
const EXTRA = [join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin']
const env = (): NodeJS.ProcessEnv => {
  const base = shellEnv ?? process.env
  return { ...process.env, ...base, PATH: [base['PATH'] ?? '', ...EXTRA].filter(Boolean).join(':') }
}

const run = (cmd: string, args: string[]): Promise<{ ok: boolean; out: string }> =>
  new Promise((resolve) => {
    execFile(cmd, args, { env: env(), timeout: 15_000 }, (error, stdout, stderr) => resolve({ ok: !error, out: `${stdout}${stderr}` }))
  })

const preparing = new Map<OwnProgram, { step: 'install' | 'login'; done: Promise<void>; stop(): void }>()

export async function agentStatus(program: OwnProgram): Promise<AgentStatus> {
  const busy = preparing.get(program)?.step ?? null
  if (program === 'claude') {
    const r = await run('claude', ['auth', 'status'])
    if (!r.ok && !r.out.includes('loggedIn')) return { installed: (await run('claude', ['--version'])).ok, loggedIn: false, busy }
    return { installed: true, loggedIn: /"loggedIn":\s*true/.test(r.out), busy }
  }
  const version = await run('codex', ['--version'])
  if (!version.ok) return { installed: false, loggedIn: false, busy }
  const login = await run('codex', ['login', 'status'])
  return { installed: true, loggedIn: login.ok && /logged in/i.test(login.out), busy }
}

// Each maker's own installer, which puts the program in the user's home folder and needs no administrator, and its own
// sign-in, which opens the user's browser.
const INSTALLERS: Record<OwnProgram, string> = { claude: 'https://claude.ai/install.sh', codex: 'https://chatgpt.com/codex/install.sh' }
const LOGIN: Record<OwnProgram, string[]> = { claude: ['auth', 'login'], codex: ['login'] }
const LOGIN_MS = 10 * 60_000

// Installs the program or signs in to it; asked again while it is at it, waits for the same one.
export function prepareProgram(program: OwnProgram, step: 'install' | 'login'): Promise<void> {
  const already = preparing.get(program)
  if (already) return already.done
  const [cmd, args]: [string, string[]] = step === 'install' ? ['bash', ['-c', `set -o pipefail; curl -fsSL ${INSTALLERS[program]} | bash`]] : [program, LOGIN[program]]
  // A process group of its own, so that stopping it stops the downloads it started.
  const child = spawn(cmd, args, { cwd: homedir(), env: { ...env(), CODEX_NON_INTERACTIVE: '1' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true })
  const stop = (): void => {
    if (child.pid && child.exitCode === null) process.kill(-child.pid)
  }
  const done = new Promise<void>((resolve, reject) => {
    let out = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk: Buffer) => (out = (out + chunk.toString('utf8')).slice(-600)))
    // A sign-in nobody finishes in the browser waits for ever.
    const limit = step === 'login' ? setTimeout(stop, LOGIN_MS) : undefined
    const end = (error: Error | null): void => {
      clearTimeout(limit)
      preparing.delete(program)
      if (error) reject(error)
      else resolve()
    }
    child.on('error', end)
    child.on('close', (code) => end(code === 0 ? null : new Error(out.trim() || `exited with ${code}`)))
  })
  preparing.set(program, { step, done, stop })
  return done
}

// The folder an agent works in for a project kept in memory: one per project under the projects folder.
export function agentWorkdir(projectsDir: string, projectId: string): string {
  const dir = join(projectsDir, '.forelens-agents', projectId)
  mkdirSync(dir, { recursive: true })
  return dir
}

const running = new Map<string, ChildProcess>()

// Each agent of a project keeps one session of its program, resumed on every message, so it remembers the
// conversation itself. The session id is kept in the agent's working folder.
const sessionFile = (cwd: string, agentId: string): string => join(cwd, '.forelens', 'agents', `${agentId}.json`)
function loadSession(cwd: string, agentId: string, program: AgentProgram): string | null {
  try {
    const saved = JSON.parse(readFileSync(sessionFile(cwd, agentId), 'utf8')) as { program?: string; sessionId?: string }
    return saved.program === program && typeof saved.sessionId === 'string' ? saved.sessionId : null
  } catch {
    return null
  }
}
function saveSession(cwd: string, agentId: string, program: AgentProgram, sessionId: string): void {
  mkdirSync(join(cwd, '.forelens', 'agents'), { recursive: true })
  writeFileSync(sessionFile(cwd, agentId), JSON.stringify({ program, sessionId }))
}

export interface AgentRun {
  runId: string
  program: AgentProgram
  cwd: string
  agentId: string
  // Who the agent is and how it answers; given with every turn as its system or developer instructions.
  instructions: string
  // What the user just said, with the files they gave.
  message: string
  // The agent's earlier conversation in this project as the chat shows it, given to a program that has no session for
  // it yet (the project switched programs), so the new session starts from it.
  history: string
  // Where the run's program reaches ForeLens's tools over MCP; set when the run starts.
  tools?: string
  // Folders holding the user's files; Claude Code reads outside its working folder only where it is allowed to.
  dirs: string[]
  projectId: string
  // The names of the project's agents; a director can hand work to them.
  crew: string[]
  director: boolean
  // A job started with run_in_background: it has nobody to ask and hands out no work.
  background?: boolean
  // What the built-in program works with.
  builtin?: Builtin
  // The open project's scenes, the window and the gateway, for the agents that shoot and make.
  studio?: Studio
}

const BACKGROUND_NOTE = 'You are now a background worker for this agent. Do the job in the brief completely, without asking the user anything, then reply with a short report: what you made or changed, where, and anything left open.'

// Runs one turn of an agent, streaming its reply text, then the whole reply or an error.
// A card waiting for the user's answers, by its call id.
const asking = new Map<string, (answers: Answer) => void>()
export function answerAsk(callId: string, answers: Answer): void {
  asking.get(callId)?.(answers)
  asking.delete(callId)
}

export async function runAgent(run: AgentRun, emit: (event: AgentEvent) => void): Promise<void> {
  if (run.program === 'builtin' && !run.builtin) return emit({ runId: run.runId, kind: 'error', message: 'there is no gateway key to work with' })
  writeProjectRules(run.cwd)
  const ask = (card: AskUser): Promise<Answer> => {
    const callId = randomUUID()
    emit({ runId: run.runId, kind: 'ask', callId, card })
    return new Promise<Answer>((resolve) => asking.set(callId, resolve))
  }
  const follow = (key: string, id: string, title: string, scene?: string): void => followTask(run, key, { id, title, agentId: run.agentId, ...(scene ? { scene } : {}) }, run.studio!, emit)
  const tools: Tool[] = [
    ...(run.background
      ? []
      : [
          {
            ...ASK_USER_TOOL,
            run: async (raw: unknown) => {
              const card = AskUserSchema.safeParse(raw)
              if (!card.success) return { text: z.prettifyError(card.error), error: true }
              return { text: JSON.stringify({ answers: await ask(card.data) }) }
            },
          },
          {
            ...BACKGROUND_TOOL,
            run: async (raw: unknown) => {
              const args = z.object({ title: z.string().min(1), brief: z.string().min(1) }).safeParse(raw)
              if (!args.success) return { text: z.prettifyError(args.error), error: true }
              startBackground(run, args.data.title, args.data.brief, emit)
              return { text: 'Started in the background. Its report comes to you as a new message, and only once this reply of yours has ended: do not sleep, wait or check for it here. Tell the user what you started and end your reply.' }
            },
          },
        ]),
    ...(run.director && !run.background
      ? [
          {
            ...ASSIGN_TOOL,
            run: async (raw: unknown) => {
              const args = z.object({ agent: z.string().min(1), title: z.string().min(1), task: z.string().min(1) }).safeParse(raw)
              if (!args.success) return { text: z.prettifyError(args.error), error: true }
              if (!run.crew.includes(args.data.agent)) return { text: `There is no agent named ${args.data.agent}. The crew: ${run.crew.join(', ')}.`, error: true }
              emit({ runId: run.runId, kind: 'assign', agent: args.data.agent, title: args.data.title, task: args.data.task })
              return { text: `Handed to ${args.data.agent}; it starts once your reply is finished. Tell the user what you gave ${args.data.agent} to do and that you will check it when it comes back.` }
            },
          },
        ]
      : []),
    // The director checks scenes; shooting and making is the crew's.
    ...(run.studio ? filmTools(run.cwd, run.studio, follow, run.background ? undefined : ask).filter((t) => !run.director || t.name === 'check_scene') : []),
    // Claude Code and Codex signed in with ChatGPT search with their maker's own service.
    ...(run.program === 'builtin' ? WEB_TOOLS : []),
  ]
  run = { ...run, tools: await toolsAddress(run.runId, tools) }
  const fresh = loadSession(run.cwd, run.agentId, run.program) === null
  const models = (dir: string): string[] => (existsSync(join(run.cwd, dir)) ? readdirSync(join(run.cwd, dir)) : [])
  const inProject = `Built-in models (world/prefabs): ${models('world/prefabs').map((f) => f.replace(/\.json$/, '')).join(', ') || 'none yet'}. Model files in models/: ${models('models').join(', ') || 'none yet'}.`
  const message = fresh && run.history ? `Earlier conversation in this project, held with another program:\n\n${run.history}\n\nCarry on from there. Now:\n\n${run.message}\n\n${inProject}` : `${run.message}\n\n${inProject}`
  if (run.program === 'claude') runClaude({ ...run, message }, emit)
  else runCodex({ ...run, message }, emit)
}

// Work that goes on after the run that started it: its report goes back to the agent as a message.
function inBackground(parent: Pick<AgentRun, 'projectId' | 'agentId'>, title: string, work: (jobId: string) => Promise<string>, emit: (event: AgentEvent) => void, jobId: string = randomUUID()): void {
  const report = (state: 'started' | 'done' | 'failed', text: string): void => emit({ runId: jobId, kind: 'background', projectId: parent.projectId, agentId: parent.agentId, title, state, report: text })
  report('started', '')
  work(jobId).then(
    (text) => report('done', text),
    (error: unknown) => report('failed', error instanceof Error ? error.message : String(error)),
  )
}

// Waits for a generation at the gateway, also when ForeLens is closed before it ends: the project keeps the task until
// its result is in, and opening the project again goes on waiting.
// ponytail: after a reopen the report goes to the agent that asked for it, not on to who handed it the work.
const following = new Set<string>()
export function followTask(run: Pick<AgentRun, 'cwd' | 'projectId'>, key: string, task: WaitingTask, studio: Pick<Studio, 'text' | 'realVideo'>, emit: (event: AgentEvent) => void): void {
  if (following.has(task.id)) return
  following.add(task.id)
  setWaiting(run.cwd, task, true)
  const wait = async (): Promise<string> => {
    try {
      const { report, files } = await waitForTask(run.cwd, key, task.id, task.title, studio.text)
      // The app itself shows the clip: the agent may be busy, or waiting for the user, for a long time.
      const clip = task.scene ? files.find((f) => /\.(mp4|webm|mov)$/.test(f)) : undefined
      if (!clip) return report
      studio.realVideo(run.cwd, task.scene!, clip)
      return `${report}\n\n${studio.text('gen.done.placed')}`
    } catch (error) {
      if (task.scene) studio.realVideo(run.cwd, task.scene, null)
      throw error
    } finally {
      following.delete(task.id)
      setWaiting(run.cwd, task, false)
    }
  }
  inBackground({ projectId: run.projectId, agentId: task.agentId }, task.title, wait, emit, task.id)
}

// A job runs as a session of its own with the agent's role.
function startBackground(parent: AgentRun, title: string, brief: string, emit: (event: AgentEvent) => void): void {
  inBackground(parent, title, (jobId) =>
    new Promise<string>((resolve, reject) => {
      let said = ''
      let tool: AgentTool | null = null
      const progress = (): void => {
        const last = said.trim().split(/\n+/).pop() ?? ''
        emit({ runId: jobId, kind: 'backgroundProgress', projectId: parent.projectId, said: last.length > 200 ? `${last.slice(0, 200)}…` : last, tool })
      }
      void runAgent({ ...parent, runId: jobId, agentId: `${parent.agentId}.job-${jobId}`, instructions: `${parent.instructions}\n\n${BACKGROUND_NOTE}`, message: brief, history: '', background: true }, (e) => {
        if (e.kind === 'delta') {
          said += e.text
          if (e.text.includes('\n') || /[。.!?！？]$/.test(e.text)) progress()
        }
        if (e.kind === 'tool') {
          tool = e.tool
          progress()
        }
        if (e.kind === 'done') resolve(e.text)
        if (e.kind === 'error') reject(new Error(e.message))
      })
    }), emit)
}

export function stopAgent(runId: string): void {
  running.get(runId)?.kill()
}

// The agents' programs are processes of their own and go on by themselves once the app is gone.
export function stopAgents(): void {
  for (const child of running.values()) child.kill()
  for (const { stop } of preparing.values()) stop()
}

// Calls `done` once, whichever way the run ends.
function finisher(runId: string, emit: (event: AgentEvent) => void): (event: AgentEvent) => void {
  let ended = false
  return (event) => {
    if (ended) return
    ended = true
    running.get(runId)?.kill()
    running.delete(runId)
    forgetRun(runId)
    emit(event)
  }
}

// What the agent's program is using now, in the kinds the chat names; any other tool goes by its own name.
export type AgentTool = 'command' | 'writeFile' | 'readFile' | 'web' | 'ask' | 'plan' | 'assign' | 'background' | string
const CLAUDE_TOOLS: Record<string, AgentTool> = { Bash: 'command', Write: 'writeFile', Edit: 'writeFile', MultiEdit: 'writeFile', NotebookEdit: 'writeFile', Read: 'readFile', Glob: 'readFile', Grep: 'readFile', LS: 'readFile', WebSearch: 'web', WebFetch: 'web', TodoWrite: 'plan', mcp__forelens__ask_user: 'ask', mcp__forelens__assign_task: 'assign', mcp__forelens__run_in_background: 'background', mcp__forelens__web_search: 'web', mcp__forelens__read_web_page: 'web' }
const CODEX_ITEMS: Record<string, AgentTool> = { commandExecution: 'command', fileChange: 'writeFile', webSearch: 'web', plan: 'plan' }

function lines(child: ChildProcess, onLine: (value: Record<string, unknown>) => void): void {
  let buffer = ''
  child.stdout!.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8')
    const parts = buffer.split('\n')
    buffer = parts.pop() ?? ''
    for (const line of parts) {
      if (!line.trim()) continue
      try {
        onLine(JSON.parse(line) as Record<string, unknown>)
      } catch {
        // A line that is not JSON is the program's own log output.
      }
    }
  })
}

function runClaude(run: AgentRun, emit: (event: AgentEvent) => void): void {
  const session = loadSession(run.cwd, run.agentId, 'claude')
  const mcp = JSON.stringify({ mcpServers: { forelens: { type: 'http', url: run.tools } } })
  // --add-dir takes every word after it, so the message comes after the end of the options.
  const args = ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-mode', 'acceptEdits', '--mcp-config', mcp, '--allowedTools', 'mcp__forelens', '--append-system-prompt', run.instructions, ...(session ? ['--resume', session] : []), ...run.dirs.flatMap((d) => ['--add-dir', d]), '--', run.message]
  // An answer can take as long as the user needs.
  const child = spawn('claude', args, { cwd: run.cwd, env: { ...env(), MCP_TOOL_TIMEOUT: String(24 * 3600 * 1000) }, stdio: ['ignore', 'pipe', 'pipe'] })
  running.set(run.runId, child)
  const end = finisher(run.runId, emit)
  let text = ''
  let stderr = ''
  lines(child, (event) => {
    if (event['type'] === 'system' && event['subtype'] === 'init' && typeof event['session_id'] === 'string') saveSession(run.cwd, run.agentId, 'claude', event['session_id'])
    if (event['type'] === 'stream_event') {
      const inner = event['event'] as { type?: string; delta?: { type?: string; text?: string; thinking?: string }; content_block?: { type?: string; name?: string } }
      if (inner.type === 'content_block_start') emit({ runId: run.runId, kind: 'tool', tool: inner.content_block?.type === 'tool_use' ? (CLAUDE_TOOLS[inner.content_block.name ?? ''] ?? inner.content_block.name ?? null) : null })
      if (inner.type === 'content_block_delta' && inner.delta?.type === 'thinking_delta' && inner.delta.thinking) emit({ runId: run.runId, kind: 'thinking', text: inner.delta.thinking })
      // A new text block after earlier text starts a new paragraph.
      if (inner.type === 'content_block_start' && inner.content_block?.type === 'text' && text) {
        text += '\n\n'
        emit({ runId: run.runId, kind: 'delta', text: '\n\n' })
      }
      if (inner.type === 'content_block_delta' && inner.delta?.type === 'text_delta' && inner.delta.text) {
        text += inner.delta.text
        emit({ runId: run.runId, kind: 'delta', text: inner.delta.text })
      }
    }
    if (event['type'] === 'result') end(event['is_error'] === true ? { runId: run.runId, kind: 'error', message: String(event['result'] ?? 'error') } : { runId: run.runId, kind: 'done', text })
  })
  child.stderr!.on('data', (chunk: Buffer) => {
    stderr = (stderr + chunk.toString('utf8')).slice(-2000)
  })
  child.on('error', (error) => end({ runId: run.runId, kind: 'error', message: error.message }))
  child.on('close', (code) => end(code === 0 ? { runId: run.runId, kind: 'done', text } : { runId: run.runId, kind: 'error', message: stderr.trim() || `exited with ${code}` }))
}

// Codex streams through its app server (JSON-RPC over stdio): start or resume the agent's thread, start a turn, read
// the agent message deltas until the turn completes.
function runCodex(run: AgentRun, emit: (event: AgentEvent) => void): void {
  const own = run.builtin ? builtinCodex(run.builtin) : { command: 'codex', args: [], env: {} }
  const child = spawn(own.command, ['app-server', ...own.args, '-c', `mcp_servers.forelens.url="${run.tools}"`, '-c', 'mcp_servers.forelens.tool_timeout_sec=86400', '-c', 'mcp_servers.forelens.default_tools_approval_mode="approve"'], { cwd: run.cwd, env: { ...env(), ...own.env }, stdio: ['pipe', 'pipe', 'pipe'] })
  running.set(run.runId, child)
  const end = finisher(run.runId, emit)
  let nextId = 0
  const pending = new Map<number, (result: Record<string, unknown> | null, error: string | null) => void>()
  const request = (method: string, params: unknown): Promise<Record<string, unknown>> =>
    new Promise((resolve, reject) => {
      const id = ++nextId
      pending.set(id, (result, error) => (error ? reject(new Error(error)) : resolve(result ?? {})))
      child.stdin!.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    })
  let text = ''
  let stderr = ''
  lines(child, (message) => {
    const id = message['id']
    if (typeof id === 'number' && !('method' in message)) {
      const error = message['error'] as { message?: string } | undefined
      pending.get(id)?.((message['result'] as Record<string, unknown>) ?? null, error ? (error.message ?? 'error') : null)
      pending.delete(id)
      return
    }
    const params = (message['params'] ?? {}) as Record<string, unknown>
    if (message['method'] === 'item/agentMessage/delta' && typeof params['delta'] === 'string') {
      text += params['delta']
      emit({ runId: run.runId, kind: 'delta', text: params['delta'] })
    }
    if ((message['method'] === 'item/reasoning/summaryTextDelta' || message['method'] === 'item/reasoning/textDelta') && typeof params['delta'] === 'string') emit({ runId: run.runId, kind: 'thinking', text: params['delta'] })
    const item = params['item'] as { type?: string; tool?: string; server?: string } | undefined
    // Each agent message of a turn is its own paragraph, as the text blocks of a Claude reply are.
    if (message['method'] === 'item/started' && item?.type === 'agentMessage' && text !== '' && !text.endsWith('\n\n')) {
      text += '\n\n'
      emit({ runId: run.runId, kind: 'delta', text: '\n\n' })
    }
    if (message['method'] === 'item/started' && item?.type) {
      const tool = item.type === 'mcpToolCall' ? (item.server === 'forelens' ? (CLAUDE_TOOLS[`mcp__forelens__${item.tool ?? ''}`] ?? item.tool ?? null) : (item.tool ?? null)) : (CODEX_ITEMS[item.type] ?? null)
      if (tool) emit({ runId: run.runId, kind: 'tool', tool })
    }
    if (message['method'] === 'item/completed' && item?.type && item.type !== 'reasoning' && item.type !== 'agentMessage') emit({ runId: run.runId, kind: 'tool', tool: null })
    // An error Codex goes on to try again is not the end of the turn.
    if (message['method'] === 'error' && params['willRetry'] !== true) end({ runId: run.runId, kind: 'error', message: (params['error'] as { message?: string } | undefined)?.message ?? JSON.stringify(params) })
    if (message['method'] === 'turn/completed') {
      const turn = params['turn'] as { status?: string; error?: { message?: string } | null } | undefined
      end(turn?.status === 'failed' ? { runId: run.runId, kind: 'error', message: turn.error?.message ?? 'the turn failed' } : { runId: run.runId, kind: 'done', text })
    }
  })
  child.stderr!.on('data', (chunk: Buffer) => {
    stderr = (stderr + chunk.toString('utf8')).slice(-2000)
  })
  child.on('error', (error) => end({ runId: run.runId, kind: 'error', message: error.message }))
  child.on('close', (code) => end({ runId: run.runId, kind: 'error', message: stderr.trim() || `codex app-server exited with ${code}` }))
  void (async () => {
    await request('initialize', { clientInfo: { name: 'forelens', title: 'ForeLens', version: '0.0.0' }, capabilities: null })
    child.stdin!.write(JSON.stringify({ jsonrpc: '2.0', method: 'initialized' }) + '\n')
    const saved = loadSession(run.cwd, run.agentId, run.program)
    const options = { cwd: run.cwd, approvalPolicy: 'never', ...(run.builtin ? {} : { sandbox: 'workspace-write' }), developerInstructions: run.instructions }
    const opened = saved ? await request('thread/resume', { threadId: saved, ...options }).catch(() => request('thread/start', options)) : await request('thread/start', options)
    const threadId = (opened['thread'] as { id: string }).id
    saveSession(run.cwd, run.agentId, run.program, threadId)
    await request('turn/start', { threadId, input: [{ type: 'text', text: run.message, text_elements: [] }] })
  })().catch((error: unknown) => end({ runId: run.runId, kind: 'error', message: error instanceof Error ? error.message : String(error) }))
}
