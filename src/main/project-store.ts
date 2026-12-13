import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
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

export function createProject(root: string, init: Omit<Project, 'id'>): ProjectStore {
  mkdirSync(root, { recursive: true })
  const project = ProjectSchema.parse({ id: randomUUID(), ...init })
  writeJsonAtomic(join(root, 'project.json'), project)
  const db = new DatabaseSync(join(root, 'forelens.db'))
  db.exec('create table meta (key text primary key, value text not null)')
  db.prepare('insert into meta (key, value) values (?, ?)').run('schema_version', '0')
  migrate(db)
  return storeFor(root, project, db)
}

export function openProject(root: string): ProjectStore {
  const project = ProjectSchema.parse(JSON.parse(readFileSync(join(root, 'project.json'), 'utf8')))
  // Opening a missing database would create an empty one in the user's folder.
  const dbFile = join(root, 'forelens.db')
  if (!existsSync(dbFile)) throw new Error(`${dbFile} is missing`)
  const db = new DatabaseSync(dbFile)
  try {
    migrate(db)
  } catch (error) {
    db.close()
    throw error
  }
  return storeFor(root, project, db)
}

// A project saved by a newer ForeLens; the window asks the user to update.
export class NewerProjectError extends Error {}

function migrate(db: DatabaseSync): void {
  const row = db.prepare('select value from meta where key = ?').get('schema_version') as { value: string } | undefined
  const current = Number(row?.value ?? 0)
  if (current > SCHEMA_VERSION) {
    throw new NewerProjectError(`schema ${current} is newer than ${SCHEMA_VERSION}`)
  }
  for (let v = current; v < SCHEMA_VERSION; v++) {
    db.exec('begin')
    try {
      MIGRATIONS[v]!(db)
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
      project = ProjectSchema.parse(next)
      writeJsonAtomic(join(root, 'project.json'), project)
    },
    close() {
      db.close()
    },
  }
}

export function writeJsonAtomic(file: string, value: unknown): void {
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`)
  renameSync(tmp, file)
}
