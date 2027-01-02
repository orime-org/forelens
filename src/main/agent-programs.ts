import { spawn } from 'node:child_process'
import { acpStatus, installAgent, signIn, type Preparing } from './acp-agents.js'
import { env, GROUP, rpc, run, starting, stopper } from './agent-process.js'
import type { AgentStatus, Program } from '../shared/agents.js'
import { homedir } from 'node:os'

// The coding agents ForeLens drives, all of them the user's own: Claude Code and Codex, which it speaks to directly, and
// the agents of the Agent Client Protocol registry (acp-agents.ts). ForeLens never handles their credentials.
const MAKERS = ['claude', 'codex'] as const
type MakerProgram = (typeof MAKERS)[number]
const isMaker = (program: Program): program is MakerProgram => (MAKERS as readonly string[]).includes(program)

export const preparing = new Map<Program, Preparing & { step: 'install' | 'login'; done: Promise<void> }>()

const maker = { methods: [], problem: null, model: null, outdated: false, terminal: false }
export async function agentStatus(program: Program): Promise<AgentStatus> {
  const now = preparing.get(program)
  const doing = { busy: now?.step ?? null, percent: now?.percent ?? null }
  // An agent being installed or signed in to is not disturbed by a look at it.
  if (!isMaker(program)) return { ...(now ? { installed: now.step === 'login', loggedIn: false, ...maker } : await acpStatus(program)), ...doing }
  const rest = { ...doing, ...maker }
  if (program === 'claude') {
    const r = await run('claude', ['auth', 'status'])
    if (!r.ok && !r.out.includes('loggedIn')) return { installed: (await run('claude', ['--version'])).ok, loggedIn: false, ...rest }
    return { installed: true, loggedIn: /"loggedIn":\s*true/.test(r.out), ...rest }
  }
  if (!(await run('codex', ['--version'])).ok) return { installed: false, loggedIn: false, ...rest }
  return { installed: true, loggedIn: await codexReady(), ...rest }
}

// Codex can work when it is signed in, and when its own configuration points it at a provider with a key of the user's.
async function codexReady(): Promise<boolean> {
  const child = spawn(...starting('codex', ['app-server']), { cwd: homedir(), env: env(), stdio: ['pipe', 'pipe', 'pipe'] })
  let late: NodeJS.Timeout | undefined
  const asked = async (): Promise<boolean> => {
    const io = rpc(child, { notification: () => undefined })
    await io.request('initialize', { clientInfo: { name: 'forelens', title: 'ForeLens', version: '0.0.0' }, capabilities: null })
    io.notify('initialized')
    const account = await io.request('account/read', {})
    return account['account'] != null || account['requiresOpenaiAuth'] === false
  }
  try {
    // One that was started by another program goes on after that is killed, and would be waited for without end.
    return await Promise.race([asked(), new Promise<boolean>((done) => (late = setTimeout(() => done(false), 15_000)))])
  } catch {
    return false
  } finally {
    clearTimeout(late)
    child.kill()
  }
}

// Each maker's own installer, which puts the program in the user's home folder and needs no administrator, and its own
// sign-in, which opens the user's browser.
const INSTALLERS: Record<MakerProgram, string> = { claude: 'https://claude.ai/install', codex: 'https://chatgpt.com/codex/install' }
const installing = (program: MakerProgram): [string, string[]] =>
  process.platform === 'win32'
    ? ['powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', `$ErrorActionPreference='Stop'; irm ${INSTALLERS[program]}.ps1 | iex`]]
    : ['bash', ['-c', `set -o pipefail; curl -fsSL ${INSTALLERS[program]}.sh | bash`]]
const LOGIN: Record<MakerProgram, string[]> = { claude: ['auth', 'login'], codex: ['login'] }
const LOGIN_MS = 10 * 60_000

// Installs an agent or signs in to it; asked again while it is at it, waits for the same one.
export function prepareProgram(program: Program, step: 'install' | 'login', method?: string): Promise<void> {
  const already = preparing.get(program)
  if (already) return already.done
  const by: Preparing = { percent: null, stop: new AbortController() }
  // A sign-in nobody finishes in the browser waits for ever.
  const limit = step === 'login' ? setTimeout(() => by.stop.abort(new Error('nobody finished the sign-in')), LOGIN_MS) : undefined
  const work = isMaker(program) ? withMaker(program, step, by) : step === 'install' ? installAgent(program, by) : signIn(program, method, by)
  const done = work.finally(() => {
    clearTimeout(limit)
    preparing.delete(program)
  })
  preparing.set(program, Object.assign(by, { step, done }))
  return done
}

function withMaker(program: MakerProgram, step: 'install' | 'login', by: Preparing): Promise<void> {
  const [cmd, args] = step === 'install' ? installing(program) : starting(program, LOGIN[program])
  const child = spawn(cmd, args, { cwd: homedir(), env: { ...env(), CODEX_NON_INTERACTIVE: '1' }, stdio: ['ignore', 'pipe', 'pipe'], ...GROUP })
  by.stop.signal.addEventListener('abort', stopper(child))
  return new Promise<void>((resolve, reject) => {
    let out = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk: Buffer) => (out = (out + chunk.toString('utf8')).slice(-600)))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(out.trim() || `exited with ${code}`))))
  })
}
