import { existsSync, readFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { safeStorage } from 'electron'
import { KeptToolsSchema, type KeptTool } from './outside-tools.js'
import { writeFileAtomic } from './project-store.js'

// The outside tools the user added, with the keys and sign-ins in them, encrypted as the gateway key is and kept in the
// app's data folder: a project's too, so that a project folder can be handed on.
const fileOf = (dir: string): string => join(dir, 'outside-tools.bin')
function read(dir: string): KeptTool[] | null {
  if (!existsSync(fileOf(dir))) return []
  try {
    return KeptToolsSchema.parse(JSON.parse(safeStorage.decryptString(readFileSync(fileOf(dir)))))
  } catch {
    return null
  }
}
export const loadOutsideTools = (dir: string): KeptTool[] => read(dir) ?? []
export function saveOutsideTools(dir: string, tools: KeptTool[]): void {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('the system keychain is not available to encrypt the outside tools')
  // One the system cannot read now is put aside, not written over.
  if (read(dir) === null) renameSync(fileOf(dir), join(dir, `outside-tools-unread-${Date.now()}.bin`))
  writeFileAtomic(fileOf(dir), safeStorage.encryptString(JSON.stringify(tools)))
}
