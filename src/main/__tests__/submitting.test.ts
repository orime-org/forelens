import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { stoppable } from '../agent-tools.js'
import { submitTask } from '../gateway.js'
import type { Task } from '../../shared/workspace/records.js'

const text = (key: string, values?: Record<string, string | number>): string => `${key} ${values?.['reason'] ?? ''}`
const lost = (cause: object): TypeError => new TypeError('fetch failed', { cause })
const fetched = vi.fn()

beforeEach(() => {
  vi.stubGlobal('setTimeout', (go: () => void) => queueMicrotask(go))
  vi.stubGlobal('fetch', fetched.mockReset())
})
afterEach(() => void vi.unstubAllGlobals())

it('sends a submission again while no connection comes about', async () => {
  fetched.mockRejectedValueOnce(lost({ code: 'ENOTFOUND' })).mockRejectedValueOnce(lost({ code: 'UND_ERR_CONNECT_TIMEOUT' })).mockResolvedValueOnce(new Response('{"id":"task_1"}'))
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

it('lets the director stop any work, another agent its own, and nobody the turn that asks', () => {
  const task = (id: string, agentId: string, status: Task['status'], rest: Partial<Task> = {}): Task => ({ id, agentId, status, source: 'delegation', assignedBy: 'director', content: id, undoable: false, seen: false, needsConfirm: false, createdAt: '', updatedAt: '', ...rest })
  const tasks = [task('ask', 'director', 'in_progress'), task('a', 'tony', 'in_progress'), task('b', 'tony', 'queued'), task('result', 'tony', 'queued', { assignedBy: 'background' }), task('c', 'ann', 'queued'), task('d', 'ann', 'done')]
  expect(stoppable(tasks, { agentId: 'director', director: true, runId: 'run-ask' }).map((k) => k.id)).toEqual(['a', 'b', 'c'])
  expect(stoppable(tasks, { agentId: 'ann', director: false, runId: 'run-x' }).map((k) => k.id)).toEqual(['c'])
})
