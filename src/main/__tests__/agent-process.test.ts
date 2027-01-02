import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GROUP, starting, stopper } from '../agent-process.js'

// The last line of the scripts npm writes for Codex and Claude Code.
const CODEX_CMD = 'endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n'
const CLAUDE_CMD = '"%dp0%\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe"   %*\r\n'

describe('starting a program on Windows', () => {
  it('starts what the script npm put there starts, or the program itself', () => {
    const dir = mkdtempSync(join(tmpdir(), 'starting-'))
    const own = join(dir, 'own')
    mkdirSync(own)
    writeFileSync(join(dir, 'codex.cmd'), CODEX_CMD)
    writeFileSync(join(dir, 'claude.cmd'), CLAUDE_CMD)
    writeFileSync(join(own, 'claude.exe'), '')
    const on = (cmd: string, path: string): [string, string[]] => starting(cmd, ['-p'], path, 'win32')
    expect(on('codex', `${own};${dir}`)).toEqual(['node', [join(dir, 'node_modules/@openai/codex/bin/codex.js'), '-p']])
    expect(on('claude', dir)).toEqual([join(dir, 'node_modules/@anthropic-ai/claude-code/bin/claude.exe'), ['-p']])
    expect(on('claude', `${own};${dir}`)).toEqual([join(own, 'claude.exe'), ['-p']])
    expect(on('codex', own)).toEqual(['codex', ['-p']])
    rmSync(dir, { recursive: true })
  })
})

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
