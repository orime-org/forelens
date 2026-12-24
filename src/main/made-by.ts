import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Made } from '../shared/workspace/pictures.js'

// Who made which file, and for a generated one from which files of the project, a line each time one is written: the
// files themselves do not say.
const makersFile = (root: string): string => join(root, '.forelens', 'made-by.jsonl')
export function noteMaker(root: string, file: string, agentId: string, from?: string[], sample?: string): void {
  mkdirSync(join(root, '.forelens'), { recursive: true })
  // A background job works for the agent that started it.
  appendFileSync(makersFile(root), JSON.stringify({ file, by: agentId.replace(/\.job-.*$/, ''), ...(from ? { from } : {}), ...(sample ? { sample } : {}) }) + '\n')
}
export function madeFiles(root: string): (Made & { by: string })[] {
  if (!existsSync(makersFile(root))) return []
  return readFileSync(makersFile(root), 'utf8').split('\n').flatMap((line) => {
    try {
      return [JSON.parse(line) as Made & { by: string }]
    } catch {
      return [] // the last line, cut short
    }
  })
}
// The files of the project a generated file is made from, by its last record.
export const madeFrom = (root: string, file: string): string[] => madeFiles(root).findLast((m) => m.file.normalize() === file.normalize())?.from ?? []
// What the gateway calls the sample a clip is; undefined for any other file.
export const sampleOf = (root: string, file: string): string | undefined => madeFiles(root).findLast((m) => m.file.normalize() === file.normalize())?.sample
export const makers = (root: string): Map<string, string> => new Map(madeFiles(root).map(({ file, by }) => [file, by]))
