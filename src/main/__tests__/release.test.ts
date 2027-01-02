import { afterEach, describe, expect, it, vi } from 'vitest'
import { latestRelease } from '../release.js'

const answer = (status: number, body: unknown): void => void vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }))
const release = (tag_name: string): object => ({ tag_name, html_url: 'https://example.com/r', body: null, published_at: '2026-12-23T00:00:00Z' })

describe('the version published last', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('is newer by its numbers, not its letters', async () => {
    answer(200, release('v0.10.0'))
    expect(await latestRelease('0.9.0')).toMatchObject({ version: '0.10.0', notes: '', newer: true })
    expect((await latestRelease('0.10.0'))?.newer).toBe(false)
    expect((await latestRelease('0.11.0'))?.newer).toBe(false)
    // A build of the code, which carries no published version.
    expect((await latestRelease('0.0.0-dev'))?.newer).toBe(false)
  })
  it('is null while none is published, and an error says why it is not known', async () => {
    answer(404, {})
    expect(await latestRelease('0.1.0')).toBeNull()
    answer(503, {})
    await expect(latestRelease('0.1.0')).rejects.toThrow('503')
  })
})
