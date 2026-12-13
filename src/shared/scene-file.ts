import { z } from 'zod'
import { CameraSchema, FILE_SAFE_ID, type Camera } from './camera.js'
import { EditVersionSchema, validateEditVersion, type EditVersion } from './edit-version.js'
import { applyOperations, OperationSchema, StartStateSchema, validateStartState, type Entity, type SceneData, type Vec3 } from './operations.js'
import { ShapeSchema, type Shapes } from './prefab.js'
import { evaluateFrame } from './evaluate.js'
import { crossesThroughOpenings, isInRoom, RoomSchema, roomBounds, scenePositions, type RoomBounds } from './room.js'
import { SoundSchema, type Sound } from './sound.js'

// world/prefabs/<id>.json (design 6.2).
export const PrefabSchema = ShapeSchema.extend({
  kind: z.enum(['character', 'prop']),
  states: z.array(z.string()),
  clips: z.array(z.string()),
}).superRefine((p, ctx) => {
  for (const s of Object.keys(p.stateSizes ?? {})) if (!p.states.includes(s)) ctx.addIssue({ code: 'custom', path: ['stateSizes', s], message: `${s} is not one of the states` })
  for (const c of Object.keys(p.clipHeights ?? {})) if (!p.clips.includes(c)) ctx.addIssue({ code: 'custom', path: ['clipHeights', c], message: `${c} is not one of the clips` })
})
export type Prefab = z.infer<typeof PrefabSchema>

// scenes/<id>/scene.json (design 6.1).
export const SceneFileSchema = z
  .object({
    id: z.string().min(1),
    lengthFrames: z.number().int().positive(),
    // A prefab id names its file in world/prefabs.
    entities: z.record(z.string(), z.object({ prefab: z.string().regex(FILE_SAFE_ID), name: z.string().min(1) })),
    startState: StartStateSchema,
    tracks: z.record(z.string(), z.array(OperationSchema)),
    cameras: z.array(CameraSchema),
    editVersions: z.array(EditVersionSchema).min(1),
    finalCutId: z.string().min(1),
    sounds: z.array(SoundSchema),
    // Written by every ForeLens that stores rooms; a scene without one gets a room worked out from its positions.
    room: RoomSchema.optional(),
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
    const { room } = s
    if (room) {
      for (const { entityId, position } of scenePositions(s)) {
        if (!isInRoom(room, position)) ctx.addIssue({ code: 'custom', path: ['room'], message: `${entityId} at ${position.join(', ')} is outside the room and not in front of a doorway` })
      }
    }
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
}

export function toBundle(project: { fps: number; width: number; height: number }, file: SceneFile, prefabs: Record<string, Prefab>): SceneBundle {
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
  const crossing = wallCrossing(scene, room)
  if (crossing) throw new Error(crossing)
  const cut = file.editVersions.find((v) => v.id === file.finalCutId)!
  return { fps: project.fps, width: project.width, height: project.height, scene, cameras: file.cameras, cut, shapes, names, sounds: file.sounds, room }
}

// The first step the played scene takes through a solid wall, if any. Each entity is followed frame by frame exactly
// as evaluateFrame places it; while it is held, it goes where whoever holds it goes.
function wallCrossing(scene: SceneData, room: RoomBounds): string | null {
  let previous: Record<string, Vec3> | null = null
  for (let frame = 0; frame < scene.lengthFrames; frame++) {
    const frames = evaluateFrame(scene, frame)
    const at = (id: string, depth = 0): Vec3 => {
      const f = frames[id]!
      return f.attachedTo && depth < Object.keys(frames).length ? at(f.attachedTo.entityId, depth + 1) : f.position
    }
    const current = Object.fromEntries(Object.keys(frames).map((id) => [id, at(id)]))
    if (previous) {
      for (const [id, position] of Object.entries(current)) {
        if (!crossesThroughOpenings(room, previous[id]!, position)) return `${id} goes through a wall between frames ${frame - 1} and ${frame}`
      }
    }
    previous = current
  }
  return null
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
    },
    prefabs,
  }
}
