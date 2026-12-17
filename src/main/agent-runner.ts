import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

// The coding agents ForeLens drives: the user's own installed and signed-in `claude` and `codex`. ForeLens never
// handles their credentials (docs/engineering/architecture-research.md section 7).
export type AgentProgram = 'claude' | 'codex'
export interface AgentStatus {
  installed: boolean
  loggedIn: boolean
}
export type AgentEvent = { runId: string; kind: 'text'; text: string } | { runId: string; kind: 'done' } | { runId: string; kind: 'error'; message: string }

// GUI apps on macOS start with a short PATH; add the places these CLIs are installed so they can be found.
const PATH = [process.env['PATH'] ?? '', join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin'].filter(Boolean).join(':')
const env = (): NodeJS.ProcessEnv => ({ ...process.env, PATH })

const run = (cmd: string, args: string[]): Promise<{ ok: boolean; out: string }> =>
  new Promise((resolve) => {
    execFile(cmd, args, { env: env(), timeout: 15_000 }, (error, stdout, stderr) => resolve({ ok: !error, out: `${stdout}${stderr}` }))
  })

export async function agentStatus(program: AgentProgram): Promise<AgentStatus> {
  if (program === 'claude') {
    const r = await run('claude', ['auth', 'status'])
    if (!r.ok && !r.out.includes('loggedIn')) return { installed: (await run('claude', ['--version'])).ok, loggedIn: false }
    return { installed: true, loggedIn: /"loggedIn":\s*true/.test(r.out) }
  }
  const version = await run('codex', ['--version'])
  if (!version.ok) return { installed: false, loggedIn: false }
  const login = await run('codex', ['login', 'status'])
  return { installed: true, loggedIn: login.ok && /logged in/i.test(login.out) }
}

// The folder an agent works in for a project kept in memory: one per project under the projects folder.
export function agentWorkdir(projectsDir: string, projectId: string): string {
  const dir = join(projectsDir, '.forelens-agents', projectId)
  mkdirSync(dir, { recursive: true })
  return dir
}

const running = new Map<string, ChildProcess>()

// Runs one turn of an agent and reports its reply text as it comes, then done or an error.
// `dirs` are folders holding the user's materials; Claude Code reads outside its working folder only where it is allowed to.
export function runAgent(runId: string, program: AgentProgram, cwd: string, prompt: string, dirs: string[], emit: (event: AgentEvent) => void): void {
  const args = program === 'claude' ? ['-p', '--output-format', 'stream-json', '--verbose', ...dirs.flatMap((d) => ['--add-dir', d]), prompt] : ['exec', '--json', '--skip-git-repo-check', prompt]
  const child = spawn(program, args, { cwd, env: env(), stdio: ['ignore', 'pipe', 'pipe'] })
  running.set(runId, child)
  let buffer = ''
  let stderr = ''
  let ended = false
  const end = (event: AgentEvent): void => {
    if (ended) return
    ended = true
    running.delete(runId)
    emit(event)
  }
  child.stdout.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8')
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      let event: Record<string, unknown>
      try {
        event = JSON.parse(line) as Record<string, unknown>
      } catch {
        continue
      }
      const text = replyText(program, event)
      if (text) emit({ runId, kind: 'text', text })
      if ((program === 'claude' && event['type'] === 'result') || (program === 'codex' && event['type'] === 'turn.completed')) {
        if (event['is_error'] === true) end({ runId, kind: 'error', message: String(event['result'] ?? 'error') })
        else end({ runId, kind: 'done' })
      }
    }
  })
  child.stderr.on('data', (chunk: Buffer) => {
    stderr = (stderr + chunk.toString('utf8')).slice(-2000)
  })
  child.on('error', (error) => end({ runId, kind: 'error', message: error.message }))
  child.on('close', (code) => end(code === 0 ? { runId, kind: 'done' } : { runId, kind: 'error', message: stderr.trim() || `exited with ${code}` }))
}

export function stopAgent(runId: string): void {
  running.get(runId)?.kill()
}

function replyText(program: AgentProgram, event: Record<string, unknown>): string {
  if (program === 'claude') {
    if (event['type'] !== 'assistant') return ''
    const content = (event['message'] as { content?: { type: string; text?: string }[] } | undefined)?.content ?? []
    return content.filter((c) => c.type === 'text' && c.text).map((c) => c.text).join('')
  }
  const item = event['item'] as { type?: string; text?: string } | undefined
  return event['type'] === 'item.completed' && item?.type === 'agent_message' ? (item.text ?? '') : ''
}
