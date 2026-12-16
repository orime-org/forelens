import { z } from 'zod'
import { CameraSchema, FILE_SAFE_ID, type Camera } from './camera.js'
import { EditVersionSchema, validateEditVersion, type EditVersion } from './edit-version.js'
import { applyOperations, OperationSchema, StartStateSchema, validateStartState, type Entity, type SceneData } from './operations.js'
import { ShapeSchema, type Shapes } from './prefab.js'
import { RoomSchema, roomBounds, type RoomBounds } from './room.js'
import { SoundSchema, type Sound } from './sound.js'
import { WaiverSchema, type Waiver } from './physics.js'
import type { World } from './world.js'

// world/prefabs/<id>.json (design 6.2).
export const PrefabSchema = ShapeSchema.extend({
  kind: z.enum(['character', 'prop']),
  states: z.array(z.string()),
  clips: z.array(z.string()),
}).superRefine((p, ctx) => {
  for (const s of Object.keys(p.stateSizes ?? {})) if (!p.states.includes(s)) ctx.addIssue({ code: 'custom', path: ['stateSizes', s], message: `${s} is not one of the states` })
  for (const key of ['clipHeights', 'clipSpeeds'] as const) {
    for (const c of Object.keys(p[key] ?? {})) if (!p.clips.includes(c)) ctx.addIssue({ code: 'custom', path: [key, c], message: `${c} is not one of the clips` })
  }
})
export type Prefab = z.infer<typeof PrefabSchema>

// Before changes of state had an actor and a duration they were stored as set_state on one frame: read as a change
// nobody is named for, made at once.
const LegacySetState = z.object({ op: z.literal('set_state'), entityId: z.string(), frame: z.number(), state: z.string() })
const StoredOperationSchema = z.preprocess((o) => {
  const old = LegacySetState.safeParse(o)
  return old.success ? { op: 'change_state', entityId: old.data.entityId, state: old.data.state, startFrame: old.data.frame, endFrame: old.data.frame } : o
}, OperationSchema)

// scenes/<id>/scene.json (design 6.1).
export const SceneFileSchema = z
  .object({
    id: z.string().min(1),
    lengthFrames: z.number().int().positive(),
    // A prefab id names its file in world/prefabs.
    entities: z.record(z.string(), z.object({ prefab: z.string().regex(FILE_SAFE_ID), name: z.string().min(1) })),
    startState: StartStateSchema,
    tracks: z.record(z.string(), z.array(StoredOperationSchema)),
    cameras: z.array(CameraSchema),
    editVersions: z.array(EditVersionSchema).min(1),
    finalCutId: z.string().min(1),
    sounds: z.array(SoundSchema),
    // Written by every ForeLens that stores rooms; a scene without one gets a room worked out from its positions.
    room: RoomSchema.optional(),
    // Story reasons for what the physics check would report.
    waivers: z.array(WaiverSchema).default([]),
  })
  .superRefine((s, ctx) => {
    if (!s.editVersions.some((v) => v.id === s.finalCutId)) {
      ctx.addIssue({ code: 'custom', path: ['finalCutId'], message: `finalCutId ${s.finalCutId} is not one of the edit versions` })
    }
    const soundIds = new Set<string>()
    s.sounds.forEach((sound, i) => {
      if (soundIds.has(sound.id)) ctx.addIssue({ code: 'custom', path: ['sounds', i, 'id'], message: `duplicate sound id ${sound.id}` })
      soundIds.add(sound.id)
    })
    const cameraIds = new Set<string>()
    s.cameras.forEach((camera, i) => {
      if (cameraIds.has(camera.id)) ctx.addIssue({ code: 'custom', path: ['cameras', i, 'id'], message: `duplicate camera id ${camera.id}` })
      cameraIds.add(camera.id)
    })
    s.editVersions.forEach((v, i) => {
      for (const problem of validateEditVersion(v, s.lengthFrames)) ctx.addIssue({ code: 'custom', path: ['editVersions', i], message: problem })
      for (const shot of v.shots) {
        if (!cameraIds.has(shot.cameraId)) ctx.addIssue({ code: 'custom', path: ['editVersions', i], message: `shot ${shot.shotId} uses unknown camera ${shot.cameraId}` })
      }
    })
  })
export type SceneFile = z.infer<typeof SceneFileSchema>

// Everything the renderer needs to show one scene.
export interface SceneBundle {
  fps: number
  width: number
  height: number
  scene: SceneData
  cameras: Camera[]
  cut: EditVersion
  shapes: Shapes
  // Shown above each object in the preview so the user can tell who is who; never drawn into an export.
  names: Record<string, string>
  sounds: Sound[]
  room: RoomBounds
  world: World
  waivers: Waiver[]
}

// What the physics check reads of a scene.
export type PhysicsInput = Pick<SceneBundle, 'fps' | 'scene' | 'shapes' | 'room' | 'world' | 'waivers'>
export type ProjectFormat = Pick<SceneBundle, 'fps' | 'width' | 'height' | 'world'>

export function toBundle(project: ProjectFormat, file: SceneFile, prefabs: Record<string, Prefab>): SceneBundle {
  const entities: Record<string, Entity> = {}
  const shapes: Shapes = {}
  const names: Record<string, string> = {}
  for (const [id, { prefab, name }] of Object.entries(file.entities)) {
    names[id] = name
    const p = prefabs[prefab]
    if (!p) throw new Error(`entity ${id} uses missing prefab ${prefab}`)
    entities[id] = { kind: p.kind, clips: p.clips, attachPoints: Object.keys(p.attachPoints), states: p.states }
    const { kind: _kind, states: _states, clips: _clips, ...shape } = p
    shapes[id] = shape
  }
  const empty: SceneData = { id: file.id, lengthFrames: file.lengthFrames, entities, startState: file.startState, tracks: {} }
  validateStartState(empty)
  for (const [id, ops] of Object.entries(file.tracks)) {
    const stray = ops.find((o) => o.entityId !== id)
    if (stray) throw new Error(`tracks.${id} holds an operation for ${stray.entityId}`)
  }
  // Every operation read from disk goes through the same rules as one applied through the action interface.
  const scene = applyOperations(empty, Object.values(file.tracks).flat())
  const room = file.room ?? roomBounds(scene)
  const cut = file.editVersions.find((v) => v.id === file.finalCutId)!
  return { fps: project.fps, width: project.width, height: project.height, scene, cameras: file.cameras, cut, shapes, names, sounds: file.sounds, room, world: project.world, waivers: file.waivers }
}

export function fromSample(sample: SceneBundle): { file: SceneFile; prefabs: Record<string, Prefab> } {
  const prefabs: Record<string, Prefab> = {}
  for (const [id, e] of Object.entries(sample.scene.entities)) {
    const shape = sample.shapes[id]!
    prefabs[id] = { ...shape, kind: e.kind, states: e.states, clips: e.clips }
  }
  const s = sample.scene
  return {
    file: {
      id: s.id,
      lengthFrames: s.lengthFrames,
      entities: Object.fromEntries(Object.keys(s.entities).map((id) => [id, { prefab: id, name: sample.names[id]! }])),
      startState: s.startState,
      tracks: s.tracks,
      cameras: sample.cameras,
      editVersions: [sample.cut],
      finalCutId: sample.cut.id,
      sounds: sample.sounds,
      room: sample.room,
      waivers: sample.waivers,
    },
    prefabs,
  }
}
