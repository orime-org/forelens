import { mkdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { SettingsSchema, type Settings } from '../shared/settings.js'
import { writeJsonAtomic } from './project-store.js'

export { SettingsSchema, type Settings }

const DEFAULTS: Settings = { language: null, theme: 'system', lastProject: null, setupDone: false, worker: null, projectsDir: null }
const withProjectsDir = (s: Settings): Settings => ({ ...s, projectsDir: s.projectsDir ?? join(homedir(), 'ForeLens') })

// App preferences are not creative work: a damaged file falls back to defaults.
export function loadSettings(dir: string): Settings {
  try {
    return withProjectsDir(SettingsSchema.parse(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))))
  } catch {
    return withProjectsDir(DEFAULTS)
  }
}

export function saveSettings(dir: string, settings: Settings): void {
  writeJsonAtomic(join(dir, 'settings.json'), SettingsSchema.parse(settings))
}

// The folder new projects go in, created so the folder picker opens in it (the picker opens a missing folder's parent);
// none when it cannot be made, and the picker opens where the system chooses.
export function projectsBase(dir: string): string | undefined {
  const base = loadSettings(dir).projectsDir!
  try {
    mkdirSync(base, { recursive: true })
    return base
  } catch {
    return undefined
  }
}
