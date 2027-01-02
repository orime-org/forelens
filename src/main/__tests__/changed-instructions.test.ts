import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { runCodex } from '../agent-drivers.js'
import { saveSession, skillsAnew, type AgentRun } from '../agent-run.js'

// The PATH of the login shell, read while the tests run, would take the place of the one with the stand-in.
vi.hoisted(() => (process.env['SHELL'] = '/usr/bin/false'))

// Stands in for Codex: notes down what it is asked, and answers every turn at once. `old`: it cannot have anything put
// into a thread.
const CODEX = (log: string, old: boolean): string => `#!/usr/bin/env node
const { appendFileSync } = require('node:fs')
const say = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined) return
  appendFileSync(${JSON.stringify(log)}, JSON.stringify({ method, params }) + '\\n')
  if (${old} && method === 'thread/inject_items') return say({ id, error: { code: -32601, message: 'unknown method' } })
  say({ id, result: method.startsWith('thread/') ? { thread: { id: 'thread-1' } } : {} })
  if (method === 'turn/start') say({ method: 'turn/completed', params: { turn: { status: 'completed' } } })
})
`
const path = process.env['PATH']
afterEach(() => void (process.env['PATH'] = path))

describe.skipIf(process.platform === 'win32')('instructions that changed since a conversation began', () => {
  const film = (old: boolean): ((instructions: string) => Promise<{ put: number; turn: string }>) => {
    const cwd = mkdtempSync(join(tmpdir(), 'told-'))
    const log = join(cwd, 'asked.jsonl')
    writeFileSync(join(cwd, 'codex'), CODEX(log, old))
    chmodSync(join(cwd, 'codex'), 0o755)
    process.env['PATH'] = `${cwd}${delimiter}${path}`
    return async (instructions) => {
      writeFileSync(log, '')
      const run = { runId: 'r', program: 'codex', cwd, agentId: 'director', instructions, message: 'Go on.', tools: 'http://127.0.0.1/' }
      await new Promise<void>((resolve, reject) =>
        runCodex(run as unknown as AgentRun, null, (e) => {
          if (e.kind === 'done') resolve()
          if (e.kind === 'error') reject(new Error(e.message))
        }),
      )
      const asked = readFileSync(log, 'utf8')
        .trim()
        .split('\n')
        .map((l) => JSON.parse(l) as { method: string; params: { input: { text: string }[] } })
      const put = asked.filter((a) => a.method === 'thread/inject_items' && JSON.stringify(a.params).includes(instructions)).length
      return { put, turn: asked.find((a) => a.method === 'turn/start')!.params.input[0]!.text }
    }
  }

  it('are put into it once, before its next turn', async () => {
    const turn = film(false)
    expect((await turn('The first scene goes alone.')).put).toBe(0)
    expect((await turn('The first scene goes alone.')).put).toBe(0)
    expect(await turn('Every scene goes when it is ready.')).toEqual({ put: 1, turn: 'Go on.' })
    expect((await turn('Every scene goes when it is ready.')).put).toBe(0)
  }, 20_000)

  it('come with the turn where nothing can be put into it', async () => {
    const turn = film(true)
    await turn('The first scene goes alone.')
    expect((await turn('Every scene goes when it is ready.')).turn).toContain('Every scene goes when it is ready.')
    expect((await turn('Every scene goes when it is ready.')).turn).toBe('Go on.')
  }, 20_000)
})

describe('skills that changed since a conversation began', () => {
  it('are named to the agent once', () => {
    const run = { cwd: mkdtempSync(join(tmpdir(), 'skills-')), agentId: 'director', program: 'claude' as const }
    // As a project from before the skills were marked has it.
    saveSession(run.cwd, run.agentId, run.program, 's')
    writeFileSync(join(run.cwd, '.forelens', 'agents', 'director.json'), JSON.stringify({ program: 'claude', sessionId: 's' }))
    expect(skillsAnew(run)).toContain('open its file again')
    saveSession(run.cwd, run.agentId, run.program, 's')
    expect(skillsAnew(run)).toBe('')
  })
})
