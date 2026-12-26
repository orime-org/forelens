import { createHash, randomUUID } from 'node:crypto'
import { constants, createReadStream, existsSync, readdirSync, statSync } from 'node:fs'
import { copyFile, cp, mkdir, rename, stat, writeFile } from 'node:fs/promises'
import { basename, join, parse, relative, sep } from 'node:path'
import { mediaOf, viewedAs, type MadeFile } from '../shared/made-files.js'
import { SAMPLE_SOUNDS } from '../shared/samples/reading.js'
import type { Attachment, ChatMessage } from '../shared/workspace/records.js'
import { loadChat, rewriteAttachments } from './chat-log.js'
import { madeFiles as records } from './made-by.js'
import { fileAddress } from '../shared/workspace/pictures.js'

const FOLDER = join('assets', 'originals')
export const addressOf = (root: string, path: string): string => fileAddress(relative(root, path).split(sep).join('/'))

// Every picture, video, sound, 3D model and page the agents made in the project, the newest first: what is in the folders
// they make things in, whichever way it was written, and what they put into the library from elsewhere. The sounds that
// came with the sample are not theirs.
const MADE_IN = ['generated', 'renders', 'audio', 'models', 'pages']
export function madeFiles(root: string): MadeFile[] {
  const by = new Map(records(root).map((m) => [m.file, m]))
  const inFolders = MADE_IN.filter((f) => existsSync(join(root, f))).flatMap((f) =>
    readdirSync(join(root, f), { recursive: true, encoding: 'utf8' }).map((name) => join(f, name).split(sep).join('/')),
  )
  return [...new Set([...inFolders, ...by.keys()])]
    .filter((path) => (mediaOf(path) || viewedAs(path) === 'page') && !SAMPLE_SOUNDS.some((s) => path === `audio/${s}`))
    .flatMap((path) => {
      const info = statSync(join(root, path), { throwIfNoEntry: false })
      const maker = by.get(path)
      return info?.isFile()
        ? [{ path, url: addressOf(root, join(root, path)), at: info.mtimeMs, ...(maker ? { by: maker.by, ...(maker.from ? { from: maker.from } : {}) } : {}) }]
        : []
    })
    .sort((a, b) => b.at - a.at)
}

// Keeps a file or folder the user gave in the project folder, named after its content so the same file is kept once,
// and says where it is and the address the window shows it from. On a disk that can, the copy shares the original's
// space. A folder is told apart by where it was and when it changed.
export async function takeFile(root: string, name: string, from: string | Uint8Array): Promise<{ path: string; url: string }> {
  if (typeof from === 'string' && from.startsWith(root + sep)) return { path: from, url: addressOf(root, from) }
  const hash = createHash('sha256')
  const info = typeof from === 'string' ? await stat(from) : null
  if (typeof from !== 'string') hash.update(from)
  else if (info?.isDirectory()) hash.update(`${from}\n${info.mtimeMs}`)
  else for await (const chunk of createReadStream(from)) hash.update(chunk as Buffer)
  const { name: stem, ext } = parse(name.replace(/[/\\]/g, '-'))
  const path = join(root, FOLDER, `${stem}-${hash.digest('hex').slice(0, 8)}${ext}`)
  if (!existsSync(path)) {
    await mkdir(join(root, FOLDER), { recursive: true })
    // Written under another name first, so a copy cut short is never taken for the file.
    const part = join(root, FOLDER, `.${randomUUID()}`)
    if (typeof from !== 'string') await writeFile(part, from)
    else if (info?.isDirectory()) await cp(from, part, { recursive: true, mode: constants.COPYFILE_FICLONE })
    else await copyFile(from, part, constants.COPYFILE_FICLONE)
    await rename(part, path)
  }
  return { path, url: addressOf(root, path) }
}

// The project's chat with every file the user gave kept in the project: one still pointing outside is copied in, and
// one kept before the project folder was moved is found again. What changed is written back to the log.
export async function chatWithFiles(root: string): Promise<ChatMessage[]> {
  const kept = new Map<string, Attachment>()
  for (const a of loadChat(root).flatMap((m) => m.attachments)) {
    if (!a.path || a.path.startsWith(root + sep)) continue
    const here = join(root, FOLDER, basename(a.path))
    if (a.original) {
      if (existsSync(here)) kept.set(a.id, { ...a, path: here })
      continue
    }
    const file = await takeFile(root, a.name, a.path).catch(() => null)
    if (file) kept.set(a.id, { ...a, path: file.path, original: a.path, url: ['image', 'video', 'audio'].includes(a.kind) ? file.url : a.url })
  }
  if (kept.size > 0) rewriteAttachments(root, kept)
  return loadChat(root)
}
