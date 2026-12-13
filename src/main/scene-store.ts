import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import type { Operation } from '../shared/operations.js'
import { createHash, randomUUID } from 'node:crypto'
import { decodeWav, SoundSchema } from '../shared/sound.js'
import { fromSample, PrefabSchema, SceneFileSchema, toBundle, type Prefab, type SceneBundle, type SceneFile } from '../shared/scene-file.js'
import { createProject, openProject, readValid, writeJsonAtomic, type ProjectStore } from './project-store.js'

export interface TaskInput {
  id: string
  source: string
  assignedBy: string
  agentId: string
  content: string
}

export interface SceneProject {
  bundle(sceneId: string): SceneBundle
  createTask(task: TaskInput): void
  applyOperation(sceneId: string, taskId: string, op: Operation): SceneBundle
  // Bytes of a file in the project's audio/ folder.
  audio(name: string): Uint8Array
  close(): void
}

const safeAudioName = (name: string): string => {
  if (!SoundSchema.shape.file.safeParse(name).success) throw new Error(`unsafe audio file name ${name}`)
  return name
}

const sceneFile = (root: string, sceneId: string): string => join(root, 'scenes', sceneId, 'scene.json')

export function seedProject(root: string, sample: SceneBundle & { audioFiles?: Record<string, Uint8Array> }): void {
  const init = { title: sample.scene.id, fps: sample.fps, width: sample.width, height: sample.height }
  const built = fromSample(sample)
  // The new film meets every rule the reader applies before anything is written.
  const file = SceneFileSchema.parse(built.file)
  const prefabs = Object.fromEntries(Object.entries(built.prefabs).map(([id, p]) => [id, PrefabSchema.parse(p)]))
  toBundle(init, file, prefabs)
  const sounds = Object.entries(sample.audioFiles ?? {}).map(([name, bytes]) => {
    const { sampleRate, channel } = decodeWav(bytes)
    return { name: safeAudioName(name), bytes, durationMs: Math.round((channel.length / sampleRate) * 1000) }
  })
  // A film is created whole or not at all: whatever this call wrote is removed when a write fails.
  const rootExisted = existsSync(root)
  const existing = new Set(rootExisted ? readdirSync(root) : [])
  let store: ProjectStore | null = null
  try {
    store = createProject(root, init)
    mkdirSync(join(root, 'world', 'prefabs'), { recursive: true })
    for (const [id, prefab] of Object.entries(prefabs)) writeJsonAtomic(join(root, 'world', 'prefabs', `${id}.json`), prefab)
    mkdirSync(join(root, 'scenes', file.id), { recursive: true })
    writeJsonAtomic(sceneFile(root, file.id), file)
    mkdirSync(join(root, 'audio'), { recursive: true })
    const index = store.db.prepare('insert into assets (id, path, hash, size, duration_ms, source) values (?, ?, ?, ?, ?, ?)')
    for (const { name, bytes, durationMs } of sounds) {
      writeFileSync(join(root, 'audio', name), bytes)
      index.run(randomUUID(), `audio/${name}`, createHash('sha256').update(bytes).digest('hex'), bytes.length, durationMs, 'sample')
    }
    store.close()
  } catch (error) {
    // The database is closed before its file is removed.
    store?.close()
    try {
      if (!rootExisted) rmSync(root, { recursive: true, force: true })
      else for (const name of readdirSync(root)) if (!existing.has(name)) rmSync(join(root, name), { recursive: true, force: true })
    } catch (cleanupError) {
      // The write failure stays the reason given; the leftover is named so the user can remove it.
      throw new Error(`${String(error)}; the partly written project in ${root} could not be removed: ${String(cleanupError)}`)
    }
    throw error
  }
}

export function openSceneProject(root: string): SceneProject {
  const store = openProject(root)
  const readScene = (sceneId: string): SceneFile => readValid(sceneFile(root, sceneId), SceneFileSchema, `scenes/${sceneId}/scene.json`)
  const bundleOf = (file: SceneFile): SceneBundle => {
    const prefabs: Record<string, Prefab> = {}
    for (const { prefab } of Object.values(file.entities)) {
      prefabs[prefab] ??= readValid(join(root, 'world', 'prefabs', `${prefab}.json`), PrefabSchema, `world/prefabs/${prefab}.json`)
    }
    return toBundle(store.project, file, prefabs)
  }
  return {
    bundle: (sceneId) => bundleOf(readScene(sceneId)),
    audio: (name) => new Uint8Array(readFileSync(join(root, 'audio', safeAudioName(name)))),
    createTask(task) {
      const now = new Date().toISOString()
      store.db
        .prepare('insert into tasks (id, source, assigned_by, agent_id, content, status, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(task.id, task.source, task.assignedBy, task.agentId, task.content, 'running', now, now)
    },
    applyOperation(sceneId, taskId, op) {
      const file = readScene(sceneId)
      const entityId = op.entityId
      // The reader's rules decide the change, the file's format first and then the operation rules: a file they would
      // refuse is never written.
      const checked = SceneFileSchema.safeParse({ ...file, tracks: { ...file.tracks, [entityId]: [...(file.tracks[entityId] ?? []), op] } })
      if (!checked.success) throw new Error(`scenes/${sceneId}/scene.json would be invalid:\n${z.prettifyError(checked.error)}`)
      const bundle = bundleOf(checked.data)
      const track = bundle.scene.tracks[entityId]!
      const updated: SceneFile = { ...checked.data, tracks: { ...checked.data.tracks, [entityId]: track } }
      // The change record and the file move together: the record is rolled back if the file cannot be written.
      store.db.exec('begin')
      try {
        store.db
          .prepare('insert into task_changes (task_id, target, field_path, before_value, after_value) values (?, ?, ?, ?, ?)')
          .run(taskId, `scenes/${sceneId}/scene.json`, `tracks.${entityId}`, JSON.stringify(file.tracks[entityId] ?? []), JSON.stringify(track))
        writeJsonAtomic(sceneFile(root, sceneId), updated)
        store.db.exec('commit')
      } catch (error) {
        store.db.exec('rollback')
        throw error
      }
      return bundle
    },
    close: () => store.close(),
  }
}
