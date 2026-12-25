import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { z } from 'zod'
import { ChatMessageSchema, type Attachment, type ChatMessage } from '../shared/workspace/records.js'

// The chat with each agent of a project, kept in the project folder as one JSONL file per agent: one message per
// line, appended as messages are finished, so the file only grows and a broken last line loses one message.
const folderOf = (root: string): string => join(root, '.forelens', 'agents')
const written = new Map<string, Set<string>>()

function idsIn(file: string): Set<string> {
  let ids = written.get(file)
  if (!ids) {
    ids = new Set(readLines(file).map((m) => m.id))
    written.set(file, ids)
  }
  return ids
}

function readLines(file: string): ChatMessage[] {
  if (!existsSync(file)) return []
  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap((line) => {
      if (!line.trim()) return []
      try {
        const parsed = ChatMessageSchema.safeParse(JSON.parse(line))
        return parsed.success ? [parsed.data] : []
      } catch {
        return []
      }
    })
}

// Adds a finished message to its agent's file once; a message already there is left as it is.
export function appendChat(root: string, message: ChatMessage): void {
  const file = join(folderOf(root), `${message.agentId}.jsonl`)
  const ids = idsIn(file)
  if (ids.has(message.id)) return
  mkdirSync(folderOf(root), { recursive: true })
  appendFileSync(file, JSON.stringify(message) + '\n')
  ids.add(message.id)
}

// Puts changed files, by id, into the messages that carry them; every other line stays as it is.
export const rewriteAttachments = (root: string, changed: ReadonlyMap<string, Attachment>): void =>
  rewrite(root, (m) => (m.attachments.some((a) => changed.has(a.id)) ? { ...m, attachments: m.attachments.map((a) => changed.get(a.id) ?? a) } : m))

// Keeps the answer to a card whose message is in the file already.
export const rewriteAnswer = (root: string, message: ChatMessage): void => rewrite(root, (m) => (m.id === message.id && m.ask ? { ...m, ask: message.ask } : m))

function rewrite(root: string, change: (m: ChatMessage) => ChatMessage): void {
  if (!existsSync(folderOf(root))) return
  for (const name of readdirSync(folderOf(root)).filter((n) => n.endsWith('.jsonl'))) {
    const file = join(folderOf(root), name)
    const lines = readFileSync(file, 'utf8').split('\n')
    const next = lines.map((line) => {
      try {
        const m = ChatMessageSchema.parse(JSON.parse(line))
        const now = change(m)
        return now === m ? line : JSON.stringify(now)
      } catch {
        return line
      }
    })
    if (next.every((line, i) => line === lines[i])) continue
    writeFileSync(`${file}.part`, next.join('\n'))
    renameSync(`${file}.part`, file)
  }
}

// Every agent's chat in the project, oldest first.
// Who does the project's work and what the user calls it, kept beside the chat in .forelens/project.json. A project
// without a name of its own goes by its folder's.
const projectFile = (root: string): string => join(root, '.forelens', 'project.json')
// `askEvery`: the user is asked each time the generations have cost this much more, in US dollars; null when they never
// want to be. `askedAt`: what had been spent when they last said yes.
export const ASK_EVERY_USD = 20
const OwnSchema = z.object({ worker: z.string().optional().catch(undefined), name: z.string().optional().catch(undefined), askEvery: z.number().nonnegative().nullable().optional().catch(undefined), askedAt: z.number().nonnegative().optional().catch(undefined) })
function loadOwn(root: string): z.infer<typeof OwnSchema> {
  try {
    return OwnSchema.parse(JSON.parse(readFileSync(projectFile(root), 'utf8')))
  } catch {
    return {}
  }
}
function saveOwn(root: string, own: z.infer<typeof OwnSchema>): void {
  mkdirSync(join(root, '.forelens'), { recursive: true })
  writeFileSync(projectFile(root), JSON.stringify(own))
}
export const loadProjectWorker = (root: string): string | null => loadOwn(root).worker ?? null
export const saveProjectWorker = (root: string, worker: string): void => saveOwn(root, { ...loadOwn(root), worker })
export function loadAskEvery(root: string): number | null {
  const { askEvery } = loadOwn(root)
  return askEvery === undefined ? ASK_EVERY_USD : askEvery
}
export const saveAskEvery = (root: string, askEvery: number | null): void => saveOwn(root, { ...loadOwn(root), askEvery })
export const loadAskedAt = (root: string): number => loadOwn(root).askedAt ?? 0
export const saveAskedAt = (root: string, askedAt: number): void => saveOwn(root, { ...loadOwn(root), askedAt })
export const loadProjectName = (root: string): string => loadOwn(root).name ?? basename(root)
export function saveProjectName(root: string, typed: string): string {
  const name = typed.trim()
  const { name: _before, ...own } = loadOwn(root)
  saveOwn(root, name === '' || name === basename(root) ? own : { ...own, name })
  return name || basename(root)
}

// The project's records the window keeps (scenes, script, asset list, crew, tasks), as one JSON file it rewrites whole.
const recordsFile = (root: string): string => join(root, '.forelens', 'records.json')
// Nothing is kept of a project whose folder the user removed: writing would bring the folder back.
export function saveRecords(root: string, records: unknown): void {
  if (!existsSync(root)) return
  mkdirSync(join(root, '.forelens'), { recursive: true })
  writeFileSync(recordsFile(root), JSON.stringify(records))
}
export function loadRecords(root: string): unknown {
  try {
    return JSON.parse(readFileSync(recordsFile(root), 'utf8'))
  } catch {
    return null
  }
}

export function loadChat(root: string): ChatMessage[] {
  const folder = folderOf(root)
  if (!existsSync(folder)) return []
  return readdirSync(folder)
    .filter((name) => name.endsWith('.jsonl'))
    .flatMap((name) => readLines(join(folder, name)))
    // What a background job was doing is not kept; older versions wrote it as the job's text.
    .map((m) => (m.id.startsWith('job-') ? { ...m, text: '' } : m))
    .sort((a, b) => a.at.localeCompare(b.at))
}

// The picture of the project's first shot on its home page card, drawn by the window; null before one was drawn.
const coverFile = (root: string): string => join(root, '.forelens', 'cover.jpg')
export function saveCover(root: string, bytes: Uint8Array): void {
  if (!existsSync(root)) return
  mkdirSync(join(root, '.forelens'), { recursive: true })
  writeFileSync(coverFile(root), bytes)
}
export const loadCover = (root: string): Uint8Array | null => (existsSync(coverFile(root)) ? new Uint8Array(readFileSync(coverFile(root))) : null)
