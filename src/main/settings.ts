import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { LOCALES } from '../shared/locales.js'

export const SettingsSchema = z.object({
  language: z.enum(LOCALES).nullable(),
  theme: z.enum(['system', 'light', 'dark']),
})
export type Settings = z.infer<typeof SettingsSchema>

const DEFAULTS: Settings = { language: null, theme: 'system' }

// App preferences are not creative work: a damaged file falls back to defaults.
export function loadSettings(dir: string): Settings {
  try {
    return SettingsSchema.parse(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8')))
  } catch {
    return { ...DEFAULTS }
  }
}

export function saveSettings(dir: string, settings: Settings): void {
  const valid = SettingsSchema.parse(settings)
  const file = join(dir, 'settings.json')
  writeFileSync(`${file}.tmp`, JSON.stringify(valid, null, 2))
  renameSync(`${file}.tmp`, file)
}
