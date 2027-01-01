import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { Joined } from '../shared/edit-plan.js'
import { readLibrary, type Made } from '../shared/workspace/pictures.js'
import { AnnotationSchema } from '../shared/workspace/records.js'
import { madeOutOf, replacedIn } from '../shared/workspace/roots.js'
import { loadChat, loadRecords } from './chat-log.js'

// Who made which file, and for a generated one from which files of the project, a line each time one is written: the
// files themselves do not say.
const makersFile = (root: string): string => join(root, '.forelens', 'made-by.jsonl')
export function noteMaker(
  root: string,
  file: string,
  agentId: string,
  from?: string[],
  more: Pick<Made, 'sample' | 'asIs' | 'stands' | 'own' | 'joined'> = {},
): void {
  mkdirSync(join(root, '.forelens'), { recursive: true })
  // A background job works for the agent that started it.
  appendFileSync(makersFile(root), JSON.stringify({ file, by: agentId.replace(/\.job-.*$/, ''), ...(from ? { from } : {}), ...more }) + '\n')
}
// Each file once, in the order they were made; what a later line says of a file is added to what is known of it.
export function madeFiles(root: string): (Made & { by: string })[] {
  if (!existsSync(makersFile(root))) return []
  const files = new Map<string, Made & { by: string }>()
  for (const line of readFileSync(makersFile(root), 'utf8').split('\n'))
    try {
      const made = JSON.parse(line) as Made & { by: string }
      files.set(made.file, { ...files.get(made.file), ...made })
    } catch {
      // the last line, cut short
    }
  return [...files.values()]
}
// The files of the project a generated file is made from, by its last record.
export const madeFrom = (root: string, file: string): string[] => madeFiles(root).findLast((m) => m.file.normalize() === file.normalize())?.from ?? []
// What the gateway calls the sample a clip is; undefined for any other file.
export const sampleOf = (root: string, file: string): string | undefined => madeFiles(root).findLast((m) => m.file.normalize() === file.normalize())?.sample
// How the finished videos were put together, as far as it was noted.
export const joinedFiles = (root: string): Record<string, Joined> => Object.fromEntries(madeFiles(root).flatMap((m) => (m.joined ? [[m.file, m.joined]] : [])))
export const makers = (root: string): Map<string, string> => new Map(madeFiles(root).map(({ file, by }) => [file, by]))

export const spokenSince = (root: string, at: string): boolean => loadChat(root).some((m) => m.from === 'user' && m.at > at)
// Whether anything has been heard of these files since they were looked at: from the user, by a source of theirs having been
// replaced, or by a clip that was made from them.
export function heardSince(root: string, files: string[], at: string): boolean {
  const made = madeFiles(root)
  const library = readLibrary(loadRecords(root))
  return spokenSince(root, at) || madeOutOf(made, files).some((f) => f.endsWith('.mp4')) || files.some((f) => replacedIn(library, made, f).length > 0)
}

const NotesSchema = z
  .object({ annotations: z.array(AnnotationSchema).catch([]), scenes: z.array(z.object({ id: z.string(), title: z.string() })).catch([]) })
  .catch({ annotations: [], scenes: [] })
// What the user has pinned on the pictures and clips of the film, the newest last, each with where it was pinned.
// ponytail: the last 40; a film with more needs them settled one by one and left out.
export function notesOnFilm(root: string): { taskId: string; said: string }[] {
  const { annotations, scenes } = NotesSchema.parse(loadRecords(root))
  return annotations
    .flatMap(({ on, text, taskId }) => {
      if (on.kind === 'file') return /\.(mp4|mov|webm)$/i.test(on.path) ? [{ taskId, said: `${on.path}: ${text}` }] : []
      if (on.kind !== 'picture' && on.kind !== 'timeline' && on.kind !== 'scene') return []
      const scene = scenes.find((s) => s.id === on.sceneId)?.title ?? on.sceneId
      return [{ taskId, said: `"${scene}"${on.kind === 'timeline' && on.label ? `, ${on.label}` : ''}: ${text}` }]
    })
    .slice(-40)
}
