import { execFile, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { z } from 'zod'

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
// On Windows a program installed while ForeLens runs is on the PATH of the next start only, so those places are named too.
const EXTRA =
  process.platform === 'win32'
    ? [join(homedir(), '.local', 'bin'), join(process.env['LOCALAPPDATA'] ?? join(homedir(), 'AppData', 'Local'), 'Programs', 'OpenAI', 'Codex', 'bin')]
    : [join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin']
export const env = (): NodeJS.ProcessEnv => {
  const base = shellEnv ?? process.env
  return { ...process.env, ...base, PATH: [base['PATH'] ?? '', ...EXTRA].filter(Boolean).join(delimiter) }
}

// How `cmd` is started. npm and pnpm put a script beside the program on Windows, which cannot be started without a shell
// that has its own way of reading arguments; what the script starts is started instead.
export function starting(cmd: string, args: string[], path = env()['PATH'] ?? '', platform = process.platform): [string, string[]] {
  if (platform !== 'win32') return [cmd, args]
  for (const dir of path.split(';').filter(Boolean)) {
    if (existsSync(join(dir, `${cmd}.exe`))) return [join(dir, `${cmd}.exe`), args]
    const script = join(dir, `${cmd}.cmd`)
    if (!existsSync(script)) continue
    const [, inside] = readFileSync(script, 'utf8').match(/"%(?:dp0%|~dp0)\\?([^"%]+)"\s+%\*/) ?? []
    if (!inside) continue
    const target = join(dir, ...inside.split('\\'))
    if (!/\.[cm]?js$/.test(target)) return [target, args]
    const node = join(dir, 'node.exe')
    return [existsSync(node) ? node : 'node', [target, ...args]]
  }
  return [cmd, args]
}

export const run = (cmd: string, args: string[]): Promise<{ ok: boolean; out: string }> =>
  new Promise((resolve) => {
    execFile(...starting(cmd, args), { env: env(), timeout: 15_000 }, (error, stdout, stderr) => resolve({ ok: !error, out: `${stdout}${stderr}` }))
  })

// Agents start with a process group of their own (`GROUP`), so that stopping one stops the programs it started too: any
// of them left holds the agent's output open, and its turn would not end.
export const GROUP = { detached: process.platform !== 'win32' }
export const stopper = (child: ChildProcess) => (): void => {
  end(child, 'SIGTERM')
  // The agent's next turn waits for this one to be gone.
  setTimeout(() => end(child, 'SIGKILL'), 3000).unref()
}
function end(child: ChildProcess, how: 'SIGTERM' | 'SIGKILL'): void {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
  // Windows has no such groups: its own tool ends a program with all it started.
  if (process.platform === 'win32') return void execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => child.kill())
  try {
    process.kill(-child.pid, how)
  } catch (error) {
    // It ended by itself just now: macOS answers EPERM while a group is only waiting to be cleared away, ESRCH after.
    if (!['EPERM', 'ESRCH'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
  }
}

export function lines(child: ChildProcess, onLine: (value: Record<string, unknown>) => void): void {
  let buffer = ''
  // Decoded as a stream, so that a character cut in two between chunks stays whole.
  child.stdout!.setEncoding('utf8')
  child.stdout!.on('data', (chunk: string) => {
    buffer += chunk
    const parts = buffer.split('\n')
    buffer = parts.pop() ?? ''
    for (const line of parts) {
      if (!line.trim()) continue
      let value: unknown
      try {
        value = JSON.parse(line)
      } catch {
        // A line that is not JSON is the program's own log output.
        continue
      }
      if (typeof value === 'object' && value !== null) onLine(value as Record<string, unknown>)
    }
  })
}

export class RpcError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message)
  }
}
export interface Rpc {
  request(method: string, params: unknown): Promise<Record<string, unknown>>
  notify(method: string, params?: unknown): void
}

// JSON-RPC over a program's stdin and stdout, as Codex's app server and the Agent Client Protocol speak it.
export function rpc(
  child: ChildProcess,
  on: { notification(method: string, params: Record<string, unknown>): void; request?(method: string, params: Record<string, unknown>): Promise<unknown> },
): Rpc {
  let nextId = 0
  const pending = new Map<number, { resolve(result: Record<string, unknown>): void; reject(error: Error): void }>()
  let stderr = ''
  const send = (message: unknown): void => void (child.stdin!.writable && child.stdin!.write(JSON.stringify({ jsonrpc: '2.0', ...(message as object) }) + '\n'))
  const fail = (error: Error): void => {
    for (const { reject } of pending.values()) reject(error)
    pending.clear()
  }
  child.stdin!.on('error', () => undefined)
  child.stderr!.on('data', (chunk: Buffer) => (stderr = (stderr + chunk.toString('utf8')).slice(-2000)))
  child.on('error', fail)
  child.on('close', (code) => fail(new Error(stderr.trim() || `the program exited with ${code}`)))
  lines(child, (message) => {
    const { id, method } = message
    const params = (message['params'] ?? {}) as Record<string, unknown>
    if (typeof method === 'string') {
      if (id === undefined) return on.notification(method, params)
      const answer = on.request?.(method, params) ?? Promise.reject(new RpcError(`unknown method ${method}`, -32601))
      answer.then(
        (result) => send({ id, result }),
        (error: unknown) =>
          send({
            id,
            error: { code: error instanceof RpcError ? (error.code ?? -32603) : -32603, message: error instanceof Error ? error.message : String(error) },
          }),
      )
      return
    }
    const waiting = typeof id === 'number' ? pending.get(id) : undefined
    if (!waiting) return
    pending.delete(id as number)
    const error = message['error'] as { message?: string; code?: number; data?: unknown } | undefined
    const details =
      typeof error?.data === 'string'
        ? error.data
        : ((error?.data as { details?: unknown; message?: unknown } | undefined)?.details ?? (error?.data as { message?: unknown } | undefined)?.message)
    if (error) waiting.reject(new RpcError([error.message ?? 'error', typeof details === 'string' ? details : ''].filter(Boolean).join(': '), error.code))
    else waiting.resolve((message['result'] as Record<string, unknown> | null) ?? {})
  })
  return {
    request: (method, params) =>
      new Promise((resolve, reject) => {
        if (child.exitCode !== null) return reject(new Error(stderr.trim() || `the program exited with ${child.exitCode}`))
        const id = ++nextId
        pending.set(id, { resolve, reject })
        send({ id, method, params })
      }),
    notify: (method, params) => send({ method, ...(params === undefined ? {} : { params }) }),
  }
}
