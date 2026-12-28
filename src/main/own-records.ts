import { existsSync, readFileSync } from 'node:fs'
import { join, sep, resolve } from 'node:path'
import type { OwnRecord } from '../shared/made-files.js'

// What a link to one of ForeLens's own records opens in the window: the record of what was spent, the file a line on who
// made what is about (by its path in the project folder), or an agent's chat. null for any other file.
export function ownRecord(root: string, file: string, line: number): OwnRecord | string | null {
  const [folder, name, chat] = file.split(sep)
  if (folder !== '.forelens') return null
  const read = (): { id?: string; file?: string } => {
    try {
      return JSON.parse(readFileSync(join(root, file), 'utf8').split('\n')[line - 1] ?? '')
    } catch {
      return {} // no line named, or one that is not there
    }
  }
  if (name === 'spending.jsonl') {
    const { id } = read()
    return { record: 'spending', ...(id ? { id } : {}) }
  }
  if (name === 'made-by.jsonl') {
    const made = read().file
    return made && existsSync(join(root, made)) ? made : { record: 'made' }
  }
  return name === 'agents' && chat?.endsWith('.jsonl') ? { record: 'chat', agentId: chat.slice(0, -'.jsonl'.length) } : null
}

// Agents name a file by its whole address, which is that of another folder once the project is renamed, moved or copied.
// The same file in the project as it is now, by the longest end of the address that is there; a bare name is not enough.
export function sameHere(root: string, path: string): string | null {
  // Resolved first: no `..` in it may lead out of the project.
  const parts = resolve(path).split(sep)
  for (let i = 1; i < parts.length - 1; i++) {
    const here = join(root, ...parts.slice(i))
    if (existsSync(here)) return here
  }
  return null
}
