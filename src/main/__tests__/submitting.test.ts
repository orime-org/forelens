import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stoppable } from '../agent-tools.js'
import { handBackJobs, outlasting, stopAgent, stopAgents } from '../agent-work.js'
import type { AgentEvent } from '../agent-run.js'
import { submitTask } from '../gateway.js'
import { keptJobs } from '../kept-jobs.js'
import type { Task } from '../../shared/workspace/records.js'

// The alpha of the one dot in the picture that is read.
const alpha = vi.hoisted(() => ({ is: 255 }))
vi.mock('electron', () => ({
  nativeImage: {
    createFromPath: () => ({
      isEmpty: () => false,
      getSize: () => ({ width: 1, height: 1 }),
      toBitmap: () => Buffer.from([9, 9, 9, alpha.is]),
      toJPEG: () => Buffer.from('light'),
    }),
    createFromBitmap: () => ({ toJPEG: () => Buffer.from('on ground') }),
  },
}))

const text = (key: string, values?: Record<string, string | number>): string => `${key} ${values?.['reason'] ?? ''}`
const lost = (cause: object): TypeError => new TypeError('fetch failed', { cause })
const fetched = vi.fn()

beforeEach(() => {
  vi.stubGlobal('setTimeout', (go: () => void) => queueMicrotask(go))
  vi.stubGlobal('fetch', fetched.mockReset())
})
afterEach(() => void vi.unstubAllGlobals())

it('sends a submission again while no connection comes about', async () => {
  fetched
    .mockRejectedValueOnce(lost({ code: 'ENOTFOUND' }))
    .mockRejectedValueOnce(lost({ code: 'UND_ERR_CONNECT_TIMEOUT' }))
    .mockResolvedValueOnce(new Response('{"id":"task_1"}'))
  expect(await submitTask('/p', 'k', 'm', {}, text)).toBe('task_1')
  expect(fetched).toHaveBeenCalledTimes(3)
})

it('says that nothing was submitted when the gateway stays out of reach', async () => {
  fetched.mockRejectedValue(lost({ code: 'ENOTFOUND', message: 'getaddrinfo ENOTFOUND' }))
  await expect(submitTask('/p', 'k', 'm', {}, text)).rejects.toThrow('gen.notSent ENOTFOUND: getaddrinfo ENOTFOUND')
  expect(fetched).toHaveBeenCalledTimes(3)
})

it('never sends a paid submission twice when the first may have arrived', async () => {
  fetched.mockRejectedValue(lost({ code: 'ECONNRESET', syscall: 'read' }))
  await expect(submitTask('/p', 'k', 'm', {}, text)).rejects.toThrow('gen.maybeSent ECONNRESET')
  expect(fetched).toHaveBeenCalledTimes(1)
})

it('sends a heavy picture as a JPEG, a light one as it is, and a see-through one of any size on plain ground', async () => {
  const root = mkdtempSync(join(tmpdir(), 'send-'))
  writeFileSync(join(root, 'heavy.png'), Buffer.alloc(1_000_001))
  writeFileSync(join(root, 'light.png'), 'png')
  fetched.mockImplementation(() => Promise.resolve(new Response('{"id":"t","url":"u"}')))
  const sentAs = async (file: string): Promise<unknown> => {
    fetched.mockClear()
    await submitTask(root, 'k', 'm', { image: file }, text)
    const { headers, body } = fetched.mock.calls[0]![1]
    return `${headers['content-type']} ${Buffer.from(body).subarray(0, 9).toString()}`
  }
  expect(await sentAs('heavy.png')).toBe('image/jpeg light')
  expect(await sentAs('light.png')).toBe('image/png png')
  alpha.is = 0
  expect(await sentAs('light.png')).toBe('image/jpeg on ground')
})

it('lets the director stop any work, another agent its own, and nobody the turn that asks', () => {
  const task = (id: string, agentId: string, status: Task['status'], rest: Partial<Task> = {}): Task => ({
    id,
    agentId,
    status,
    source: 'delegation',
    assignedBy: 'director',
    content: id,
    undoable: false,
    seen: false,
    needsConfirm: false,
    createdAt: '',
    updatedAt: '',
    ...rest,
  })
  const tasks = [
    task('ask', 'director', 'in_progress'),
    task('a', 'tony', 'in_progress'),
    task('b', 'tony', 'queued'),
    task('result', 'tony', 'queued', { assignedBy: 'background' }),
    task('c', 'ann', 'queued'),
    task('d', 'ann', 'done'),
  ]
  expect(stoppable(tasks, { agentId: 'director', director: true, runId: 'run-ask' }).map((k) => k.id)).toEqual(['a', 'b', 'c'])
  expect(stoppable(tasks, { agentId: 'ann', director: false, runId: 'run-x' }).map((k) => k.id)).toEqual(['c'])
})

describe('a call in which somebody judges', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'forelens-jobs-'))
  // The agent's program lets go of the call when `left` is aborted; `judged` is what the judging comes to.
  const called = (name = 'generate') => {
    const [events, left] = [[] as AgentEvent[], new AbortController()]
    let resolve!: (answer: { text: string; error?: boolean }) => void
    const judged = new Promise<{ text: string; error?: boolean }>((done) => (resolve = done))
    const reportTo = { agentId: 'director', brief: 'Film it' }
    const stopped = vi.fn()
    const tool = outlasting(
      { runId: `run-${name}`, cwd, projectId: '/p', agentId: 'filming.job-1', reportTo, text },
      { name, description: '', inputSchema: {}, run: (_raw, signal) => (signal.addEventListener('abort', stopped), judged) },
      (e) => events.push(e),
    )
    return { events, left, judged: { resolve }, stopped, reportTo, answer: tool.run({ title: 'Paper', scenes: ['s1'] }, left.signal) }
  }

  it('answers the agent that waits for it, and nothing else', async () => {
    const { events, left, judged, answer } = called()
    judged.resolve({ text: 'being made' })
    expect(await answer).toEqual({ text: 'being made' })
    left.abort()
    expect(events).toEqual([])
  })

  it('goes on when the agent has left, and its answer comes as a report to who handed the work out', async () => {
    const { events, left, judged, stopped, reportTo } = called()
    left.abort()
    expect(events).toMatchObject([{ kind: 'background', state: 'started', title: 'Paper', agentId: 'filming', reportTo, for: { scenes: ['s1'] } }])
    judged.resolve({ text: 'Not generated: the hand is open', error: true })
    await vi.waitFor(() => expect(events[1]).toMatchObject({ state: 'failed', report: 'Not generated: the hand is open', reportTo }))
    expect(stopped).not.toHaveBeenCalled()
  })

  it('ends when the user stops the turn, or later the job it became', async () => {
    const inTurn = called()
    stopAgent('run-generate')
    inTurn.left.abort()
    expect(inTurn.stopped).toHaveBeenCalled()
    expect(inTurn.events).toEqual([])
    const after = called('review_scene')
    after.left.abort()
    stopAgent(after.events[0]!.runId)
    expect(after.stopped).toHaveBeenCalled()
    after.judged.resolve({ text: 'aborted', error: true })
    await vi.waitFor(() => expect(after.events[1]).toMatchObject({ kind: 'background', state: 'stopped' }))
  })

  it('leaves other calls as they are', () => {
    const { events, left, stopped } = called('ask_user')
    left.abort()
    expect(events).toEqual([])
    expect(stopped).toHaveBeenCalled()
  })
  it('goes back to its agent when ForeLens was closed before it was over', async () => {
    const quiet = called('write_plan')
    quiet.left.abort()
    quiet.judged.resolve({ text: 'Accepted' })
    await vi.waitFor(() => expect(quiet.events).toHaveLength(2))
    expect(keptJobs(cwd).filter((j) => j.id === quiet.events[0]!.runId)).toEqual([])

    const cut = called()
    cut.left.abort()
    const { runId } = cut.events[0]!
    const back: AgentEvent[] = []
    const reopened = (): void =>
      handBackJobs(
        { cwd, projectId: '/p' },
        (key, values) => `${key} ${values?.['title']}`,
        (e) => back.push(e),
      )
    // It still goes on while ForeLens is open.
    reopened()
    expect(back).toEqual([])
    stopAgents()
    cut.judged.resolve({ text: 'stopped', error: true })
    await new Promise((done) => setImmediate(done))
    expect(cut.events).toHaveLength(1)

    // The next start of ForeLens knows only what the project keeps.
    vi.resetModules()
    const next = await import('../agent-work.js')
    next.handBackJobs(
      { cwd, projectId: '/p' },
      (key, values) => `${key} ${values?.['title']}`,
      (e) => back.push(e),
    )
    expect(back.filter((e) => e.runId === runId)).toMatchObject([
      { state: 'started' },
      { state: 'cut', title: 'Paper', agentId: 'filming', reportTo: cut.reportTo, report: 'agent.cutReport Paper' },
    ])
    expect(keptJobs(cwd)).toEqual([])
  })
})
