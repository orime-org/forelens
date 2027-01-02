import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { env, rpc, starting } from './agent-process.js'

// On Windows Codex runs commands without any limit until its sandbox has been set up, once per computer and with an
// administrator's yes, which Windows itself asks for. Without that yes there is a weaker one: it keeps what commands
// write to the project, but not what they read.
export type WindowsSandbox = 'elevated' | 'unelevated'

const SETUP_MS = 10 * 60_000
let settled: Promise<WindowsSandbox> | undefined
// Asked again at the next start of ForeLens at the earliest, and only while it is not set up. `asking`: Windows is about
// to ask the user.
export const windowsSandbox = (asking: () => void): Promise<WindowsSandbox> => (settled ??= setUp(asking).catch(() => 'unelevated'))

async function setUp(asking: () => void): Promise<WindowsSandbox> {
  const child = spawn(...starting('codex', ['app-server', '-c', 'windows.sandbox="elevated"']), {
    cwd: homedir(),
    env: env(),
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  let late: NodeJS.Timeout | undefined
  try {
    return await new Promise<WindowsSandbox>((resolve, reject) => {
      late = setTimeout(() => resolve('unelevated'), SETUP_MS)
      const io = rpc(child, {
        notification: (method, params) => {
          if (method === 'windowsSandbox/setupCompleted') resolve(params['success'] === true ? 'elevated' : 'unelevated')
        },
      })
      void (async () => {
        await io.request('initialize', { clientInfo: { name: 'forelens', title: 'ForeLens', version: '0.0.0' }, capabilities: null })
        io.notify('initialized')
        if ((await io.request('windowsSandbox/readiness', undefined))['status'] === 'ready') return resolve('elevated')
        asking()
        await io.request('windowsSandbox/setupStart', { mode: 'elevated' })
      })().catch(reject)
    })
  } finally {
    clearTimeout(late)
    child.kill()
  }
}
