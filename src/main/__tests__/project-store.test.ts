import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { createProject, migrate, NewerProjectError, openDatabase, openProject, SCHEMA_VERSION, writeFileAtomic } from '../project-store.js'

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

  it('asks for a newer ForeLens even when the newer version changed project.json', () => {
    const root = join(freshDir(), 'reading')
    createProject(root, { title: 'Reading the letter', fps: 24, width: 1920, height: 1080 }).close()
    const db = new DatabaseSync(join(root, 'forelens.db'))
    db.prepare('update meta set value = ? where key = ?').run(String(SCHEMA_VERSION + 1), 'schema_version')
    db.close()
    const file = join(root, 'project.json')
    const project = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    delete project.fps
    writeFileSync(file, JSON.stringify({ ...project, frameRate: { num: 24000, den: 1001 } }))
    expect(() => openProject(root)).toThrow(NewerProjectError)
  })

  it('closes the database when setting it up fails', () => {
    const file = join(freshDir(), 'x.db')
    let opened: DatabaseSync | null = null
    expect(() =>
      openDatabase(file, (db) => {
        opened = db
        throw new Error('setup failed')
      }),
    ).toThrow('setup failed')
    expect(opened!.isOpen).toBe(false)
  })

  it('leaves no temporary file behind when a write cannot be completed', () => {
    const dir = freshDir()
    const target = join(dir, 'taken')
    mkdirSync(target)
    writeFileSync(join(target, 'inside'), 'x')
    expect(() => writeFileAtomic(target, new Uint8Array([1, 2, 3]))).toThrow()
    expect(readdirSync(dir)).toEqual(['taken'])
  })

  it('runs migrations in order and keeps the version of the last one that finished', () => {
    const db = new DatabaseSync(':memory:')
    db.exec('create table meta (key text primary key, value text not null)')
    db.prepare('insert into meta (key, value) values (?, ?)').run('schema_version', '0')
    const ran: number[] = []
    const version = (): string => (db.prepare('select value from meta where key = ?').get('schema_version') as { value: string }).value
    migrate(db, [() => ran.push(0), () => ran.push(1)])
    expect(ran).toEqual([0, 1])
    expect(version()).toBe('2')
    const failing = [
      () => ran.push(0),
      () => ran.push(1),
      (d: DatabaseSync) => d.exec('create table half (x)'),
      (d: DatabaseSync) => {
        d.exec('create table partial (x)')
        throw new Error('migration 3 failed')
      },
    ]
    db.exec("update meta set value = '2' where key = 'schema_version'")
    expect(() => migrate(db, failing)).toThrow('migration 3 failed')
    expect(db.prepare("select name from sqlite_master where name = 'partial'").get()).toBeUndefined()
    expect(db.prepare("select name from sqlite_master where name = 'half'").get()).toBeDefined()
    expect(version()).toBe('3')
  })

  it('upgrades a database written at an older version when it opens', () => {
    const root = join(freshDir(), 'reading')
    createProject(root, { title: 'Reading the letter', fps: 24, width: 1920, height: 1080 }).close()
    const db = new DatabaseSync(join(root, 'forelens.db'))
    db.exec('drop table task_changes; drop table tasks; drop table assets')
    db.prepare('update meta set value = ? where key = ?').run('0', 'schema_version')
    db.close()
    openProject(root).close()
    const again = new DatabaseSync(join(root, 'forelens.db'))
    const tables = again.prepare("select name from sqlite_master where type = 'table' order by name").all() as { name: string }[]
    expect(tables.map((t) => t.name)).toEqual(['assets', 'meta', 'task_changes', 'tasks'])
    again.close()
  })
})

