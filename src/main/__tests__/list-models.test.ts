import { afterEach, expect, it, vi } from 'vitest'
import { listModels } from '../gateway.js'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const down = (): Promise<never> => Promise.reject(new TypeError('fetch failed', { cause: { code: 'ECONNRESET', message: 'read ECONNRESET' } }))

it('asks for the list of models again when the network fails it', async () => {
  vi.useFakeTimers()
  const fetch = vi.fn<() => Promise<Response>>(down)
  vi.stubGlobal('fetch', fetch)
  const lost = listModels().catch((error: unknown) => String(error))
  await vi.runAllTimersAsync()
  expect(await lost).toContain('nothing was sent or paid for: ECONNRESET')
  expect(fetch).toHaveBeenCalledTimes(3)

  fetch.mockImplementationOnce(down).mockImplementationOnce(() => Promise.resolve(Response.json({ data: [{ id: 'a', name: 'A', modality: 'video' }] })))
  const read = listModels()
  await vi.runAllTimersAsync()
  expect((await read).map((m) => m.id)).toEqual(['a'])
})
