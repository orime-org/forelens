import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { FILE_SAFE_ID } from '../shared/camera.js'
import type { IntentOperation } from '../shared/operations.js'
import type { PhysicsProblem, Waiver } from '../shared/physics.js'
import { problemText } from '../shared/physics-text.js'
import type { World } from '../shared/world.js'
import { createHash, randomUUID } from 'node:crypto'
import { decodeWav, SoundSchema } from '../shared/sound.js'
import type { Maker } from '../shared/edit-version.js'
import {
  editTracks,
  fromSample,
  inPlace,
  PlaceFileSchema,
  PrefabSchema,
  SceneFileSchema,
  toBundle,
  withShotMaker,
  type Prefab,
  type SceneBundle,
  type SceneFile,
} from '../shared/scene-file.js'
import { emptySample } from '../shared/samples/empty.js'
import { groundMarks } from '../shared/ground-marks.js'
import { agentText } from './agent-text.js'
import { loadRecords } from './chat-log.js'
import { checkPhysics } from './physics-check.js'
import { createProject, openProject, readValid, writeJsonAtomic, type ProjectStore } from './project-store.js'

export interface TaskInput {
  id: string
  source: string
  assignedBy: string
  agentId: string
  content: string
}

// A problem as an agent reads it: what is wrong and how to put it right, in words.
export type ExplainedProblem = PhysicsProblem & { message: string; fix: string }

// The scene after a change, with everything in it that breaks the rules of the project's world.
export interface CheckedScene {
  bundle: SceneBundle
  problems: ExplainedProblem[]
  staleWaivers: Waiver[]
}

export interface SceneProject {
  format(): Pick<SceneBundle, 'fps' | 'width' | 'height' | 'world'>
  has(sceneId: string): boolean
  bundle(sceneId: string): SceneBundle
  createTask(task: TaskInput): void
  // An action with the id of one already in the scene takes its place.
  applyOperation(sceneId: string, task: string | TaskInput, op: IntentOperation): CheckedScene
  // Refused while other actions, shots or sounds start on it.
  removeOperation(sceneId: string, task: string | TaskInput, opId: string): CheckedScene
  setShotMaker(sceneId: string, task: string | TaskInput, cutId: string, shotId: string, maker: Maker): CheckedScene
  // A story reason keeps what the physics check would report.
  // `task` is the task it is done for, or a new one that is done with this change and is recorded only if it is.
  addWaiver(sceneId: string, task: string | TaskInput, waiver: Waiver): CheckedScene
  removeWaiver(sceneId: string, task: string | TaskInput, waiverId: string): CheckedScene
  check(sceneId: string): Omit<CheckedScene, 'bundle'>
  saveWorld(world: World): void
  savePictureSize(width: number, height: number): void
  // Bytes of a file in the project's audio/ folder.
  audio(name: string): Uint8Array
  close(): void
}

const safeAudioName = (name: string): string => {
  if (!SoundSchema.shape.file.safeParse(name).success) throw new Error(`unsafe audio file name ${name}`)
  return name
}

const sceneFile = (root: string, sceneId: string): string => join(root, 'scenes', sceneId, 'scene.json')
const placeFile = (root: string, place: string): string => join(root, 'world', 'places', `${place}.json`)

// An empty 3D space for a new scene, in the place it shares with every other scene played there. What is there is kept.
export function addScene(root: string, id: string, place: { id: string; name: string } | null): void {
  if (place && !existsSync(placeFile(root, place.id))) {
    mkdirSync(join(root, 'world', 'places'), { recursive: true })
    writeJsonAtomic(placeFile(root, place.id), PlaceFileSchema.parse({ name: place.name }))
  }
  if (existsSync(sceneFile(root, id))) return
  mkdirSync(join(root, 'scenes', id), { recursive: true })
  const { room, ...empty } = fromSample(emptySample()).file
  writeJsonAtomic(sceneFile(root, id), { ...empty, id, ...(place ? { place: place.id } : { room }) })
}

// How a scene shares its place, for the agent that builds it; empty when it has a place to itself. `scenes`: those of
// the film, with the name of the place each is played in.
export function placeNotes(root: string, sceneId: string, scenes: { id: string; title: string; place: string | null }[]): string {
  const read = (id: string): SceneFile | null => {
    try {
      return SceneFileSchema.parse(JSON.parse(readFileSync(sceneFile(root, id), 'utf8')))
    } catch {
      return null // not built yet, or being written
    }
  }
  const [own, name] = [read(sceneId), scenes.find((s) => s.id === sceneId)?.place]
  if (!own) return ''
  const others = scenes
    .filter((s) => s.id !== sceneId)
    .flatMap((s) => {
      const file = read(s.id)
      return file ? [{ ...s, file }] : []
    })
  const titles = (all: { id: string; title: string }[]): string => all.map((s) => `"${s.title}" (${s.id})`).join(', ')
  const sharing = others.filter((s) => own.place && s.file.place === own.place)
  const apart = others.filter((s) => name && s.place === name && !(own.place && s.file.place === own.place))
  const place = own.place ? PlaceFileSchema.parse(JSON.parse(readFileSync(placeFile(root, own.place), 'utf8'))) : null
  const moved = place
    ? Object.keys(place.entities).filter(
        (id) => id in own.entities || id in own.startState.transforms || id in own.startState.attachments || id in own.startState.propStates,
      )
    : []
  return [
    ...(sharing.length > 0
      ? [`Place: world/places/${own.place}.json, shared with ${titles(sharing)}. A change made there is made in them too: run check_scene on each.`]
      : []),
    ...(moved.length > 0
      ? [
          `Not as the place has it, in this scene alone: ${moved.join(', ')}. Right only where the story moved it before; otherwise take it out of the scene file.`,
        ]
      : []),
    ...(apart.length > 0
      ? [
          `"${name}" is built more than once: ${titles(apart)} ${apart.length > 1 ? 'are' : 'is'} played there too, with what stands there in a file of its own, so the two can drift apart and a table or door changes from scene to scene. Before you go on, put what stands there once into world/places/${own.place ?? apart.find((s) => s.file.place)?.file.place ?? '<short name>'}.json (scene_format shows its fields), name it as "place" in each of these scenes, and take out of them what the place now has.`,
        ]
      : []),
  ].join('\n')
}

// `bare`: the picture format and the world's rules of the sample, without its scene.
export function seedProject(root: string, sample: SceneBundle & { audioFiles?: Record<string, Uint8Array> }, bare = false): void {
  const init = { title: bare ? basename(root) : sample.scene.id, fps: sample.fps, width: sample.width, height: sample.height, world: sample.world }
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
    if (!bare) {
      mkdirSync(join(root, 'scenes', file.id), { recursive: true })
      writeJsonAtomic(sceneFile(root, file.id), file)
    }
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
  const prefabsOf = (file: SceneFile): Record<string, Prefab> => {
    const prefabs: Record<string, Prefab> = {}
    for (const { prefab } of Object.values(file.entities)) {
      prefabs[prefab] ??= readValid(join(root, 'world', 'prefabs', `${prefab}.json`), PrefabSchema, `world/prefabs/${prefab}.json`)
    }
    return prefabs
  }
  const whole = (file: SceneFile): SceneFile =>
    file.place ? inPlace(file, readValid(placeFile(root, file.place), PlaceFileSchema, `world/places/${file.place}.json`)) : file
  const bundleOf = (written: SceneFile, project = store.project): SceneBundle => {
    const file = whole(written)
    const bundle = toBundle(project, file, prefabsOf(file))
    if (!bundle.soft || !written.place || !written.marksBefore) return bundle
    const before = scenesBefore(written).flatMap((s) => {
      const earlier = whole(s)
      const b = toBundle(project, earlier, prefabsOf(earlier))
      return groundMarks(b, earlier.soft).map((m) => ({ ...m, frame: 0, by: b.names[m.by] ?? m.by }))
    })
    return before.length > 0 ? { ...bundle, before } : bundle
  }
  // The scenes played earlier in the film in the same place, back to the last one that found its ground untouched.
  const scenesBefore = ({ id, place }: SceneFile): SceneFile[] => {
    const film = (loadRecords(root) as { scenes?: { id: string }[] } | null)?.scenes?.map((s) => s.id) ?? []
    const there = film.slice(0, Math.max(0, film.indexOf(id))).flatMap((x) => {
      try {
        const s = readScene(x)
        return s.place === place ? [s] : []
      } catch {
        // Not built yet, or broken, which its own check tells.
        return []
      }
    })
    return there.slice(
      Math.max(
        0,
        there.findLastIndex((s) => !s.marksBefore),
      ),
    )
  }
  const checked = (bundle: SceneBundle): CheckedScene => {
    const { problems, staleWaivers } = checkPhysics(bundle)
    const explain = (p: PhysicsProblem): ExplainedProblem => {
      const { rule, found, limit, fix } = problemText(p, bundle.names, agentText)
      return { ...p, message: `${bundle.names[p.entityId] ?? p.entityId}: ${rule}. ${found}. ${limit}.`, fix }
    }
    return { bundle, problems: problems.map(explain), staleWaivers }
  }
  const insertTask = (task: TaskInput, status: 'running' | 'done'): void => {
    const now = new Date().toISOString()
    store.db
      .prepare('insert into tasks (id, source, assigned_by, agent_id, content, status, created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(task.id, task.source, task.assignedBy, task.agentId, task.content, status, now, now)
  }
  // Writes a changed scene file and its change record together: the record is rolled back if the file cannot be
  // written. `bundle` is the changed scene as the reader's rules accept it, so a file they would refuse is never written.
  const write = (
    sceneId: string,
    task: string | TaskInput,
    updated: SceneFile,
    bundle: SceneBundle,
    change: { path: string; before: unknown; after: unknown },
  ): CheckedScene => {
    store.db.exec('begin')
    try {
      if (typeof task !== 'string') insertTask(task, 'done')
      store.db
        .prepare('insert into task_changes (task_id, target, field_path, before_value, after_value) values (?, ?, ?, ?, ?)')
        .run(
          typeof task === 'string' ? task : task.id,
          `scenes/${sceneId}/scene.json`,
          change.path,
          JSON.stringify(change.before),
          JSON.stringify(change.after),
        )
      writeJsonAtomic(sceneFile(root, sceneId), updated)
      store.db.exec('commit')
    } catch (error) {
      store.db.exec('rollback')
      throw error
    }
    return checked(bundle)
  }
  // Agents write the scene file themselves, so what is the user's own is told by the record of changes, word for word.
  const sameWaiver = ({ id, rule, entityId, reason }: Waiver): string => JSON.stringify([id, rule, entityId, reason])
  const givenByUser = (sceneId: string): Set<string> => {
    const rows = store.db
      .prepare(
        "select c.before_value, c.after_value from task_changes c join tasks t on t.id = c.task_id where t.source = 'user' and c.field_path = 'waivers' and c.target = ?",
      )
      .all(`scenes/${sceneId}/scene.json`) as { before_value: string; after_value: string }[]
    return new Set(
      rows.flatMap((r) => {
        const before = new Set((JSON.parse(r.before_value) as Waiver[]).map(sameWaiver))
        return (JSON.parse(r.after_value) as Waiver[]).map(sameWaiver).filter((w) => !before.has(w))
      }),
    )
  }
  const writeWaivers = (sceneId: string, task: string | TaskInput, change: (file: SceneFile) => Waiver[]): CheckedScene => {
    const file = readScene(sceneId)
    const updated = SceneFileSchema.parse({ ...file, waivers: change(file) })
    return write(sceneId, task, updated, bundleOf(updated), { path: 'waivers', before: file.waivers, after: updated.waivers })
  }
  // Changes an action the way the window does (editTracks), so both are refused and agree alike.
  const editAction = (sceneId: string, task: string | TaskInput, edit: Parameters<typeof editTracks>[3]): CheckedScene => {
    const written = readScene(sceneId)
    const file = whole(written)
    return writeTracks(sceneId, task, written, editTracks(store.project, file, prefabsOf(file), edit))
  }
  // Writes the tracks as written; the record names the one track that changed, or all of them when an action moved
  // from one track to another. A change that changes nothing is neither written nor recorded.
  const writeTracks = (sceneId: string, task: string | TaskInput, file: SceneFile, edited: SceneFile): CheckedScene => {
    const bundle = bundleOf(edited)
    // A track holding the same actions as before is kept as stored, in its own order.
    const same = (x: unknown[] = [], y: unknown[] = []): boolean =>
      JSON.stringify(x.map((o) => JSON.stringify(o)).sort()) === JSON.stringify(y.map((o) => JSON.stringify(o)).sort())
    const written = bundle.written.scene.tracks
    const tracks = Object.fromEntries(
      Object.entries(written).flatMap(([id, track]) => (track.length === 0 ? [] : [[id, same(file.tracks[id], track) ? file.tracks[id]! : track]])),
    )
    const changed = [...new Set([...Object.keys(file.tracks), ...Object.keys(tracks)])].filter((id) => !same(file.tracks[id], tracks[id]))
    if (changed.length === 0) return checked(bundleOf(file))
    const change =
      changed.length === 1
        ? { path: `tracks.${changed[0]}`, before: file.tracks[changed[0]!] ?? [], after: tracks[changed[0]!] ?? [] }
        : { path: 'tracks', before: file.tracks, after: tracks }
    // What stands in the place stays in the place's own file.
    return write(sceneId, task, { ...file, ...(file.place ? {} : { room: edited.room }), tracks }, bundle, change)
  }
  return {
    format: () => ({ fps: store.project.fps, width: store.project.width, height: store.project.height, world: store.project.world }),
    has: (sceneId) => FILE_SAFE_ID.test(sceneId) && existsSync(sceneFile(root, sceneId)),
    bundle: (sceneId) => {
      const bundle = bundleOf(readScene(sceneId))
      const theirs = givenByUser(sceneId)
      return { ...bundle, waivers: bundle.waivers.map((w) => (theirs.has(sameWaiver(w)) ? { ...w, by: 'user' as const } : w)) }
    },
    audio: (name) => new Uint8Array(readFileSync(join(root, 'audio', safeAudioName(name)))),
    createTask: (task) => insertTask(task, 'running'),
    applyOperation: (sceneId, task, op) => editAction(sceneId, task, { set: op }),
    removeOperation: (sceneId, task, opId) => editAction(sceneId, task, { remove: opId }),
    setShotMaker: (sceneId, task, cutId, shotId, maker) => {
      const file = readScene(sceneId)
      const updated = withShotMaker(file, cutId, shotId, maker)
      return write(sceneId, task, updated, bundleOf(updated), { path: 'editVersions', before: file.editVersions, after: updated.editVersions })
    },
    addWaiver: (sceneId, task, waiver) =>
      writeWaivers(sceneId, task, (file) => {
        if (!(waiver.entityId in whole(file).entities)) throw new Error(`${waiver.entityId} is not in this scene`)
        if (file.waivers.some((w) => w.id === waiver.id)) throw new Error(`the story reason id ${waiver.id} is already used`)
        return [...file.waivers, waiver]
      }),
    removeWaiver: (sceneId, task, waiverId) =>
      writeWaivers(sceneId, task, (file) => {
        if (!file.waivers.some((w) => w.id === waiverId)) throw new Error(`there is no story reason ${waiverId}`)
        return file.waivers.filter((w) => w.id !== waiverId)
      }),
    check(sceneId) {
      const { problems, staleWaivers } = checked(bundleOf(readScene(sceneId)))
      return { problems, staleWaivers }
    },
    // Default speeds change how long actions take: every scene is worked out with the new world first, and a world a
    // scene cannot be worked out with is refused with the reason.
    savePictureSize: (width, height) => {
      if (store.project.width !== width || store.project.height !== height) store.saveProject({ ...store.project, width, height })
    },
    saveWorld: (world) => {
      const project = { ...store.project, world }
      const scenes = join(root, 'scenes')
      for (const id of existsSync(scenes) ? readdirSync(scenes) : []) {
        if (!existsSync(sceneFile(root, id))) continue
        bundleOf(readScene(id), project)
      }
      store.saveProject(project)
    },
    close: () => store.close(),
  }
}
