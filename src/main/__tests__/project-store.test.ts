import { mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { createProject, NewerProjectError, openProject, SCHEMA_VERSION } from '../project-store.js'

function freshDir(): string {
  return mkdtempSync(join(tmpdir(), 'forelens-store-'))
}

describe('project store', () => {
  it('creates the project folder with project.json and forelens.db', () => {
    const root = join(freshDir(), 'reading')
    createProject(root, { title: 'Reading the letter', fps: 24, width: 1920, height: 1080 })
    expect(existsSync(join(root, 'project.json'))).toBe(true)
    expect(existsSync(join(root, 'forelens.db'))).toBe(true)
    const db = new DatabaseSync(join(root, 'forelens.db'))
    const row = db.prepare('select value from meta where key = ?').get('schema_version') as { value: string }
    expect(Number(row.value)).toBe(SCHEMA_VERSION)
    const tables = db.prepare("select name from sqlite_master where type = 'table' order by name").all() as { name: string }[]
    expect(tables.map((t) => t.name)).toEqual(['assets', 'meta', 'task_changes', 'tasks'])
    db.close()
  })

  it('reopens the same data after closing', () => {
    const root = join(freshDir(), 'reading')
    const created = createProject(root, { title: 'Reading the letter', fps: 24, width: 1920, height: 1080 })
    created.close()
    const opened = openProject(root)
    expect(opened.project.title).toBe('Reading the letter')
    expect(opened.project.fps).toBe(24)
    expect(opened.project.id).toBe(created.project.id)
    opened.close()
  })

  it('refuses a project.json that breaks the schema', () => {
    const root = join(freshDir(), 'reading')
    createProject(root, { title: 'Reading the letter', fps: 24, width: 1920, height: 1080 }).close()
    const file = join(root, 'project.json')
    const bad = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    bad.fps = 23.976
    writeFileSync(file, JSON.stringify(bad))
    expect(() => openProject(root)).toThrow(/fps/)
  })

  it('refuses a project written by a newer ForeLens', () => {
    const root = join(freshDir(), 'reading')
    createProject(root, { title: 'Reading the letter', fps: 24, width: 1920, height: 1080 }).close()
    const db = new DatabaseSync(join(root, 'forelens.db'))
    db.prepare('update meta set value = ? where key = ?').run(String(SCHEMA_VERSION + 1), 'schema_version')
    db.close()
    expect(() => openProject(root)).toThrow(NewerProjectError)
  })

  it('writes JSON through a temporary file and leaves no temporary file behind', () => {
    const root = join(freshDir(), 'reading')
    const store = createProject(root, { title: 'Reading the letter', fps: 24, width: 1920, height: 1080 })
    store.saveProject({ ...store.project, title: 'Renamed' })
    store.close()
    expect(readdirSync(root).filter((n) => n.endsWith('.tmp'))).toEqual([])
    expect(openProject(root).project.title).toBe('Renamed')
  })

  it('refuses a project whose database is missing and writes nothing into the folder', () => {
    const root = join(freshDir(), 'reading')
    createProject(root, { title: 'Reading the letter', fps: 24, width: 1920, height: 1080 }).close()
    rmSync(join(root, 'forelens.db'))
    expect(() => openProject(root)).toThrow(/forelens\.db is missing/)
    expect(existsSync(join(root, 'forelens.db'))).toBe(false)
  })
})
