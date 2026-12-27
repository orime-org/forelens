import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { describe, expect, it } from 'vitest'
import { GROUP, stopper } from '../agent-process.js'

describe.skipIf(process.platform === 'win32')('stopping an agent', () => {
  it('stops the programs it started, so that its output closes', async () => {
    const child = spawn('/bin/sh', ['-c', 'sleep 30; echo late'], { stdio: ['ignore', 'pipe', 'ignore'], ...GROUP })
    await once(child, 'spawn')
    stopper(child)()
    await once(child, 'close')
    expect(child.signalCode).toBe('SIGTERM')
  }, 3000)

  it('ends one that does not listen', async () => {
    const child = spawn('/bin/sh', ['-c', 'trap "" TERM; echo ready; while :; do sleep 1; done'], { stdio: ['ignore', 'pipe', 'ignore'], ...GROUP })
    await once(child.stdout, 'data')
    stopper(child)()
    await once(child, 'exit')
    expect(child.signalCode).toBe('SIGKILL')
  }, 8000)

  it('is quiet about one that has ended before the app has heard of it', async () => {
    const child = spawn('/bin/sh', ['-c', 'exit 0'], { stdio: 'ignore', ...GROUP })
    // The program ends while this thread is held, so it is still waiting to be cleared away.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500)
    expect(child.exitCode).toBeNull()
    expect(stopper(child)).not.toThrow()
    await once(child, 'exit')
  })
})
