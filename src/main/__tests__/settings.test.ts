import { mkdtempSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadSettings, saveSettings } from '../settings.js'

const dir = (): string => mkdtempSync(join(tmpdir(), 'forelens-settings-'))
const projectsDir = join(homedir(), 'ForeLens')

describe('app settings', () => {
  it('starts with the system language and the system theme', () => {
    expect(loadSettings(dir())).toEqual({ language: null, theme: 'system', lastProject: null, setupDone: false, worker: null, projectsDir })
  })

  it('keeps what the user picked', () => {
    const d = dir()
    saveSettings(d, { language: 'ja', theme: 'dark', lastProject: '/films/one', setupDone: true, worker: 'claude', projectsDir: '/films' })
    expect(loadSettings(d)).toEqual({ language: 'ja', theme: 'dark', lastProject: '/films/one', setupDone: true, worker: 'claude', projectsDir: '/films' })
  })

  it('falls back to defaults for a damaged settings file', () => {
    const d = dir()
    writeFileSync(join(d, 'settings.json'), '{"theme":"neon"')
    expect(loadSettings(d)).toEqual({ language: null, theme: 'system', lastProject: null, setupDone: false, worker: null, projectsDir })
  })

  it('refuses to save an unsupported value', () => {
    expect(() => saveSettings(dir(), { language: 'fr' as never, theme: 'dark', lastProject: null, setupDone: false, worker: null, projectsDir })).toThrow()
  })

  it('reads a settings file written before the last project was remembered', () => {
    const d = dir()
    writeFileSync(join(d, 'settings.json'), '{"language":"ko","theme":"light"}')
    expect(loadSettings(d)).toEqual({ language: 'ko', theme: 'light', lastProject: null, setupDone: false, worker: null, projectsDir })
  })
})
