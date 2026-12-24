import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// Who made which file, a line each time one is written: the files themselves do not say.
const makersFile = (root: string): string => join(root, '.forelens', 'made-by.jsonl')
export function noteMaker(root: string, file: string, agentId: string): void {
  mkdirSync(join(root, '.forelens'), { recursive: true })
  // A background job works for the agent that started it.
  appendFileSync(makersFile(root), JSON.stringify({ file, by: agentId.replace(/\.job-.*$/, '') }) + '\n')
}
export function makers(root: string): Map<string, string> {
  if (!existsSync(makersFile(root))) return new Map()
  return new Map(
    readFileSync(makersFile(root), 'utf8').split('\n').flatMap((line): [string, string][] => {
      try {
        const { file, by } = JSON.parse(line) as { file: string; by: string }
        return [[file, by]]
      } catch {
        return [] // the last line, cut short
      }
    }),
  )
}
