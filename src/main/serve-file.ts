import { createReadStream, statSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import { net } from 'electron'

// The path a page asked for, inside the folder its scheme serves.
export const pathOf = (request: Request): string => decodeURIComponent(new URL(request.url).pathname).replace(/^\/+/, '')

// A file of a folder as the answer to a request of a page, for the part of it asked for: a video can only be moved to
// another time when its parts can be asked for.
export async function serveFile(folder: string, path: string, request: Request): Promise<Response> {
  const root = resolve(folder)
  const file = resolve(root, path)
  if (!file.startsWith(root + sep)) return new Response(null, { status: 403 })
  const size = statSync(file, { throwIfNoEntry: false })?.size
  if (size === undefined) return new Response(null, { status: 404 })
  const whole = await net.fetch(pathToFileURL(file).toString()).catch(() => null)
  if (!whole) return new Response(null, { status: 404 })
  const part = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') ?? '')
  if (!part) return whole
  void whole.body?.cancel()
  const start = Number(part[1])
  const end = Math.min(part[2] ? Number(part[2]) : size - 1, size - 1)
  if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
  const headers = {
    'content-type': whole.headers.get('content-type') ?? 'application/octet-stream',
    'content-range': `bytes ${start}-${end}/${size}`,
    'content-length': String(end - start + 1),
    'accept-ranges': 'bytes',
  }
  return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, { status: 206, headers })
}
