import { existsSync, mkdtempSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadSettings, projectsBase, saveSettings } from '../settings.js'

const dir = (): string => mkdtempSync(join(tmpdir(), 'forelens-settings-'))
const projectsDir = join(homedir(), 'ForeLens')

describe('app settings', () => {
  it('starts with the system language and the system theme', () => {
    expect(loadSettings(dir())).toEqual({
      language: null,
      theme: 'system',
      lastProject: null,
      setupDone: false,
      worker: null,
      projectsDir,
      recentProjects: [],
      software: [],
      files: [],
    })
  })

  it('keeps what the user picked', () => {
    const d = dir()
    saveSettings(d, {
      language: 'ja',
      theme: 'dark',
      lastProject: '/films/one',
      setupDone: true,
      worker: 'claude',
      projectsDir: '/films',
      recentProjects: ['/films/one'],
      software: [{ id: 'org.example.editor', name: 'Editor' }],
      files: ['/Users/mei/Desktop'],
    })
    expect(loadSettings(d)).toEqual({
      language: 'ja',
      theme: 'dark',
      lastProject: '/films/one',
      setupDone: true,
      worker: 'claude',
      projectsDir: '/films',
      recentProjects: ['/films/one'],
      software: [{ id: 'org.example.editor', name: 'Editor' }],
      files: ['/Users/mei/Desktop'],
    })
  })

  it('falls back to defaults for a damaged settings file', () => {
    const d = dir()
    writeFileSync(join(d, 'settings.json'), '{"theme":"neon"')
    expect(loadSettings(d)).toEqual({
      language: null,
      theme: 'system',
      lastProject: null,
      setupDone: false,
      worker: null,
      projectsDir,
      recentProjects: [],
      software: [],
      files: [],
    })
  })

  it('refuses to save an unsupported value', () => {
    expect(() =>
      saveSettings(dir(), {
        language: 'fr' as never,
        theme: 'dark',
        lastProject: null,
        setupDone: false,
        worker: null,
        projectsDir,
        recentProjects: [],
        software: [],
        files: [],
      }),
    ).toThrow()
  })

  it('reads a settings file written before the last project was remembered', () => {
    const d = dir()
    writeFileSync(join(d, 'settings.json'), '{"language":"ko","theme":"light"}')
    expect(loadSettings(d)).toEqual({
      language: 'ko',
      theme: 'light',
      lastProject: null,
      setupDone: false,
      worker: null,
      projectsDir,
      recentProjects: [],
      software: [],
      files: [],
    })
  })

  it('creates the projects folder before it is offered to the new-project picker', () => {
    const d = dir()
    const base = join(d, 'films', 'ForeLens')
    saveSettings(d, { ...loadSettings(d), projectsDir: base })
    expect(projectsBase(d)).toBe(base)
    expect(existsSync(base)).toBe(true)
  })

  it('offers no folder when the projects folder cannot be made', () => {
    const d = dir()
    writeFileSync(join(d, 'taken'), '')
    saveSettings(d, { ...loadSettings(d), projectsDir: join(d, 'taken', 'ForeLens') })
    expect(projectsBase(d)).toBeUndefined()
  })
})
