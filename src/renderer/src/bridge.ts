import type { Locale } from '../../shared/locales.js'
import type { ExportTarget } from '../../shared/export-plan.js'
import type { SceneBundle } from '../../shared/scene-file.js'

export interface AppSettings {
  language: Locale | null
  theme: 'system' | 'light' | 'dark'
}

interface ForeLensBridge {
  version: number
  getSettings(): Promise<AppSettings>
  setSettings(settings: AppSettings): Promise<AppSettings>
  getScene(): Promise<SceneBundle>
  getAudio(file: string): Promise<Uint8Array>
  saveExport(target: ExportTarget, bytes: Uint8Array): Promise<string>
}

export const bridge = (window as unknown as { forelens: ForeLensBridge }).forelens
