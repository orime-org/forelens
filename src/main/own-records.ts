import { existsSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'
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
