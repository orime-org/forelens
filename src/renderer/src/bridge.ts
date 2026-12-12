import type { Locale } from '../../shared/locales.js'

export interface AppSettings {
  language: Locale | null
  theme: 'system' | 'light' | 'dark'
}

interface ForeLensBridge {
  version: number
  getSettings(): Promise<AppSettings>
  setSettings(settings: AppSettings): Promise<AppSettings>
}

export const bridge = (window as unknown as { forelens: ForeLensBridge }).forelens
