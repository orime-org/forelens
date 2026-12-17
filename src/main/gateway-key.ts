import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { safeStorage } from 'electron'
import { writeFileAtomic } from './project-store.js'

// The user's gateway key, encrypted with the system keychain (Electron safeStorage) and kept in the app's data folder.
const fileOf = (dir: string): string => join(dir, 'gateway-key.bin')

export const hasGatewayKey = (dir: string): boolean => existsSync(fileOf(dir))

export function saveGatewayKey(dir: string, key: string): void {
  if (key === '') {
    rmSync(fileOf(dir), { force: true })
    return
  }
  if (!safeStorage.isEncryptionAvailable()) throw new Error('the system keychain is not available to encrypt the gateway key')
  writeFileAtomic(fileOf(dir), safeStorage.encryptString(key))
}

export const loadGatewayKey = (dir: string): string | null => (hasGatewayKey(dir) ? safeStorage.decryptString(readFileSync(fileOf(dir))) : null)
