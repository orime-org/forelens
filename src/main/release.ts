import { z } from 'zod'
import type { Release } from '../shared/release.js'

const LATEST = 'https://api.github.com/repos/orime-org/forelens/releases/latest'
const ReleaseSchema = z.object({ tag_name: z.string(), html_url: z.string(), body: z.string().nullish(), published_at: z.string() })

// The version published last, or null while none is.
export async function latestRelease(current: string): Promise<Release | null> {
  const response = await fetch(process.env['FORELENS_RELEASES'] ?? LATEST, {
    headers: { accept: 'application/vnd.github+json' },
    signal: AbortSignal.timeout(15_000),
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  const { tag_name, html_url, body, published_at } = ReleaseSchema.parse(await response.json())
  const version = tag_name.replace(/^v/, '')
  // A build of the code itself has no place among the published versions.
  const newer = !current.endsWith('-dev') && version.localeCompare(current, 'en', { numeric: true }) > 0
  return { version, url: html_url, notes: body ?? '', at: published_at, newer }
}
