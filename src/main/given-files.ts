import { createHash } from 'node:crypto'
import { constants, createReadStream, existsSync } from 'node:fs'
import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { join, parse } from 'node:path'
import type { ChatMessage } from '../shared/workspace/records.js'
import { MEDIA_SCHEME } from './project-media.js'

const FOLDER = 'assets/originals'

// Keeps a file the user gave in the project folder, named after its content so the same file is kept once, and says
// where it is and the address the window shows it from. On a disk that can, the copy shares the original's space.
export async function takeFile(root: string, name: string, from: string | Uint8Array): Promise<{ path: string; url: string }> {
  const hash = createHash('sha256')
  if (typeof from === 'string') for await (const chunk of createReadStream(from)) hash.update(chunk as Buffer)
  else hash.update(from)
  const { name: stem, ext } = parse(name.replace(/[/\\]/g, '-'))
  const file = `${stem}-${hash.digest('hex').slice(0, 8)}${ext}`
  const path = join(root, FOLDER, file)
  if (!existsSync(path)) {
    await mkdir(join(root, FOLDER), { recursive: true })
    await (typeof from === 'string' ? copyFile(from, path, constants.COPYFILE_FICLONE) : writeFile(path, from))
  }
  return { path, url: `${MEDIA_SCHEME}://project/${FOLDER}/${encodeURIComponent(file)}` }
}

// Pictures, videos and sounds written into the chat log without an address are taken in from where they were.
export const withGivenFiles = (root: string, messages: ChatMessage[]): Promise<ChatMessage[]> =>
  Promise.all(
    messages.map(async (m) => ({
      ...m,
      attachments: await Promise.all(m.attachments.map(async (a) => (!a.url && a.path && ['image', 'video', 'audio'].includes(a.kind) ? { ...a, url: await takeFile(root, a.name, a.path).then((f) => f.url, () => '') } : a))),
    })),
  )
