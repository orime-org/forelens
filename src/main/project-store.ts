import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { z } from 'zod'
import { ProjectSchema, type Project } from '../shared/project-schema.js'

// Each entry upgrades the database from version (index) to version (index + 1).
const MIGRATIONS: ((db: DatabaseSync) => void)[] = [
  (db) => {
    db.exec(`
      create table assets (id text primary key, path text not null, hash text not null, size integer not null, duration_ms integer, source text not null);
      create table tasks (id text primary key, source text not null, assigned_by text not null, agent_id text not null, content text not null, status text not null, created_at text not null, updated_at text not null);
      create table task_changes (id integer primary key, task_id text not null references tasks(id), target text not null, field_path text not null, before_value text, after_value text);
    `)
  },
]

// The database version is the number of migrations; adding one raises it.
export const SCHEMA_VERSION = MIGRATIONS.length

export interface ProjectStore {
  readonly project: Project
  readonly db: DatabaseSync
  saveProject(project: Project): void
  close(): void
}

export function createProject(root: string, init: Omit<z.input<typeof ProjectSchema>, 'id'>): ProjectStore {
  mkdirSync(root, { recursive: true })
  const project = ProjectSchema.parse({ id: randomUUID(), ...init })
  writeJsonAtomic(join(root, 'project.json'), project)
  const db = openDatabase(join(root, 'forelens.db'), (d) => {
    d.exec('create table meta (key text primary key, value text not null)')
    d.prepare('insert into meta (key, value) values (?, ?)').run('schema_version', '0')
    migrate(d)
  })
  return storeFor(root, project, db)
}

// Reads a JSON file and checks it against its schema; every failure names the file.
export function readValid<T>(file: string, schema: z.ZodType<T>, label: string): T {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw new Error(`${label} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`)
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) throw new Error(`${label} is invalid:\n${z.prettifyError(parsed.error)}`)
  return parsed.data
}

// Opens a database and runs `setup` on it; the database is closed again when setup fails.
export function openDatabase(file: string, setup: (db: DatabaseSync) => void): DatabaseSync {
  const db = new DatabaseSync(file)
  try {
    setup(db)
  } catch (error) {
    db.close()
    throw error
  }
  return db
}

export function openProject(root: string): ProjectStore {
  // Opening a missing database would create an empty one in the user's folder.
  const dbFile = join(root, 'forelens.db')
  if (!existsSync(dbFile)) throw new Error(`${dbFile} is missing`)
  // The schema version is checked first: a newer ForeLens may also have changed project.json.
  let project: Project | null = null
  const db = openDatabase(dbFile, (d) => {
    migrate(d)
    project = readValid(join(root, 'project.json'), ProjectSchema, 'project.json')
  })
  return storeFor(root, project!, db)
}

// A project saved by a newer ForeLens; the window asks the user to update.
export class NewerProjectError extends Error {}

export function migrate(db: DatabaseSync, migrations: readonly ((db: DatabaseSync) => void)[] = MIGRATIONS): void {
  const row = db.prepare('select value from meta where key = ?').get('schema_version') as { value: string } | undefined
  const current = Number(row?.value ?? 0)
  if (current > migrations.length) {
    throw new NewerProjectError(`schema ${current} is newer than ${migrations.length}`)
  }
  for (let v = current; v < migrations.length; v++) {
    db.exec('begin')
    try {
      migrations[v]!(db)
      db.prepare('update meta set value = ? where key = ?').run(String(v + 1), 'schema_version')
      db.exec('commit')
    } catch (error) {
      db.exec('rollback')
      throw error
    }
  }
}

function storeFor(root: string, initial: Project, db: DatabaseSync): ProjectStore {
  let project = initial
  return {
    get project() {
      return project
    },
    db,
    saveProject(next) {
      const valid = ProjectSchema.parse(next)
      writeJsonAtomic(join(root, 'project.json'), valid)
      project = valid
    },
    close() {
      db.close()
    },
  }
}

// Writes through a temporary file, so the file is either the old one or the whole new one; a failed write removes
// the temporary file.
export function writeFileAtomic(file: string, data: string | Uint8Array): void {
  const tmp = `${file}.${process.pid}.tmp`
  try {
    writeFileSync(tmp, data)
    renameSync(tmp, file)
  } catch (error) {
    rmSync(tmp, { force: true })
    throw error
  }
}

// A film with its subtitles beside it under the same name. A subtitle file that is already there is somebody's: it stays.
export function saveFilm(file: string, bytes: Uint8Array, srt: string | null): void {
  writeFileAtomic(file, bytes)
  if (srt === null) return
  const stem = file.replace(/\.[^./\\]+$/, '')
  let beside = `${stem}.srt`
  for (let n = 2; existsSync(beside); n++) beside = `${stem}-${n}.srt`
  writeFileAtomic(beside, srt)
}

export function writeJsonAtomic(file: string, value: unknown): void {
  writeFileAtomic(file, `${JSON.stringify(value, null, 2)}\n`)
}
