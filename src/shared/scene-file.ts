import { z } from 'zod'
import { CameraSchema, FILE_SAFE_ID, type Camera } from './camera.js'
import { lookOf } from './look.js'
import { resolveCut, WrittenEditVersionSchema, type EditVersion, type Maker, type WrittenEditVersion } from './edit-version.js'
import {
  applyOperation,
  applyOperations,
  IntentOperationSchema,
  removeOperation,
  StartStateSchema,
  validateStartState,
  type Entity,
  type IntentOperation,
  type SceneData,
  type SceneIntent,
} from './operations.js'
import type { GroundMark, SoftGround } from './ground-marks.js'
import { SoftGroundSchema } from './ground-marks.js'
import { ShapeSchema, type Shapes } from './prefab.js'
import { withActs } from './acts.js'
import { RoomSchema, roomBounds, type RoomBounds } from './room.js'
import { WrittenSoundSchema, type Sound, type WrittenSound } from './sound.js'
import { frameOfStart, resolveScene, type Span } from './timing.js'
import { WaiverSchema, type Waiver } from './physics.js'
import type { World } from './world.js'

// world/prefabs/<id>.json (design 6.2).
export const PrefabSchema = ShapeSchema.extend({
  kind: z.enum(['character', 'prop']),
  states: z.array(z.string()),
  clips: z.array(z.string()),
}).superRefine((p, ctx) => {
  for (const s of Object.keys(p.stateSizes ?? {}))
    if (!p.states.includes(s)) ctx.addIssue({ code: 'custom', path: ['stateSizes', s], message: `${s} is not one of the states` })
  for (const key of ['clipHeights', 'clipSpeeds'] as const) {
    for (const c of Object.keys(p[key] ?? {}))
      if (!p.clips.includes(c)) ctx.addIssue({ code: 'custom', path: [key, c], message: `${c} is not one of the clips` })
  }
})
export type Prefab = z.infer<typeof PrefabSchema>

// Before changes of state had an actor and a duration they were stored as set_state on one frame: read as a change
// nobody is named for, made at once.
const LegacySetState = z.object({ op: z.literal('set_state'), entityId: z.string(), frame: z.number(), state: z.string() })
const StoredOperationSchema = z.preprocess((o) => {
  const old = LegacySetState.safeParse(o)
  return old.success ? { op: 'change_state', entityId: old.data.entityId, state: old.data.state, startFrame: old.data.frame, endFrame: old.data.frame } : o
}, IntentOperationSchema)

// scenes/<id>/scene.json (design 6.1).
// A 3D model the agents put in the scene: a glTF binary (.glb) in the project folder, made by an agent or brought in,
// placed by position, rotation (degrees about x, y and z) and scale. What a scene needs and how it looks is the agents'
// choice.
const Vec3 = z.tuple([z.number(), z.number(), z.number()])
const No = z.number().int().positive()
const NoSchema = z
  .union([No, z.array(No)])
  .optional()
  .describe(
    "Its number on the film's list of things, which check_scene gives. The parts of one thing, such as the four sides of a wall, all have its number; one model with several things in it, such as a house with its door and roof, has all of theirs.",
  )
const NotBuiltSchema = z
  .array(z.object({ no: No, shownBy: z.string().min(1) }))
  .default([])
  .describe(
    'Numbers of the list no entity and no model stands for, each with what shows it instead: the walls or the floor of the room, the marks ForeLens leaves in soft ground, or the words of the clip for the sky and for snow in the air. Nothing that has a shape of its own and can be built.',
  )
export const SceneModelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  // Relative to the project folder.
  file: z.string().min(1),
  position: Vec3,
  rotation: Vec3.default([0, 0, 0]),
  scale: Vec3.default([1, 1, 1]),
  no: NoSchema,
})
export type SceneModel = z.infer<typeof SceneModelSchema>

// How a scene is lit in the preview, set to the look agreed for the film. The white-model video is always lit evenly.
export const SceneLightSchema = z
  .object({
    id: z.string().min(1),
    kind: z
      .enum(['ambient', 'sun', 'lamp', 'spot'])
      .describe(
        'ambient: soft light from everywhere; sun: parallel light from far away, such as the sun or the moon; lamp: a bulb shining all round; spot: a cone from "position" towards "target".',
      ),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .default('#ffffff'),
    brightness: z
      .number()
      .nonnegative()
      .default(1)
      .describe('1 is ordinary: daylight for ambient and sun, a household bulb for lamp and spot. 0.1 is a dim night, 3 is glaring.'),
    position: Vec3.optional().describe('Where the light is; for a sun, the side it shines from. Left out for ambient.'),
    target: Vec3.optional().describe('What a sun or a spot shines at.'),
    changes: z
      .array(z.object({ frame: z.number().int().nonnegative(), brightness: z.number().nonnegative() }))
      .optional()
      .describe('For a light that goes out, comes on or is dimmed in the scene: the brightness it has from that frame on. 0 is out.'),
  })
  .superRefine((l, ctx) => {
    if (l.kind !== 'ambient' && !l.position) ctx.addIssue({ code: 'custom', path: ['position'], message: `${l.kind} light ${l.id} needs a position` })
    if ((l.kind === 'sun' || l.kind === 'spot') && !l.target)
      ctx.addIssue({ code: 'custom', path: ['target'], message: `${l.kind} light ${l.id} needs a target` })
  })
export type SceneLight = z.infer<typeof SceneLightSchema>

const ExtraSchema = z
  .literal(true)
  .optional()
  .describe(
    'For a person who only fills the room, one of a jury or a guest at another table, and stands on the list of things: no actor and no picture of their own',
  )
const EntitiesSchema = z.record(z.string(), z.object({ prefab: z.string().regex(FILE_SAFE_ID), name: z.string().min(1), no: NoSchema, extra: ExtraSchema }))

const SoftSchema = z
  .array(SoftGroundSchema)
  .default([])
  .describe(
    'Ground out of doors that takes marks. ForeLens leaves footprints and wheel lines in it by itself wherever somebody walks or rolls something, from the frame they pass, and keeps them for the later scenes of the place. Its rectangles end where hard floor begins, such as at a doorstep.',
  )

// world/places/<id>.json: a place, kept once for every scene that is played there.
export const PlaceFileSchema = z.object({
  name: z.string().min(1).describe('What the place is called in the film'),
  entities: EntitiesSchema.default({}).describe('What stands there in every scene: furniture, doors, lamps; no people and nothing one scene brings in'),
  startState: StartStateSchema.default({ transforms: {}, propStates: {}, attachments: {} }).describe('Where each of it stands when nobody has moved it'),
  room: RoomSchema.nullable().default(null),
  models: z.array(SceneModelSchema).default([]),
  lights: z.array(SceneLightSchema).default([]),
  soft: SoftSchema,
  notBuilt: NotBuiltSchema,
})
export type PlaceFile = z.infer<typeof PlaceFileSchema>

export const SceneFileSchema = z
  .object({
    id: z.string().min(1),
    // Left out, the scene ends with its last action.
    lengthFrames: z.number().int().positive().optional(),
    // A prefab id names its file in world/prefabs.
    entities: EntitiesSchema,
    place: z
      .string()
      .regex(FILE_SAFE_ID)
      .optional()
      .describe(
        'The place it is played in: world/places/<this>.json. All that stands there is in the scene without being written here; what is written here as well counts for this scene alone, such as a chair that stands pulled out from an earlier scene. "room" and "lights" left out are those of the place.',
      ),
    without: z
      .array(z.string())
      .default([])
      .describe('Ids of what stands in the place and is not there in this scene, because the list of things has it gone in a scene before'),
    notBuilt: NotBuiltSchema,
    soft: SoftSchema,
    marksBefore: z
      .boolean()
      .default(true)
      .describe('Whether the marks of the scenes before in this place are still there. false only when the story covers or clears them in between.'),
    startState: StartStateSchema,
    tracks: z.record(z.string(), z.array(StoredOperationSchema)),
    cameras: z.array(CameraSchema),
    editVersions: z.array(WrittenEditVersionSchema).min(1),
    finalCutId: z.string().min(1),
    sounds: z.array(WrittenSoundSchema),
    // Written by every ForeLens that stores rooms; a scene without one gets a room worked out from its positions.
    // null: open space with no room at all, as a new project starts.
    room: RoomSchema.nullable().optional(),
    models: z.array(SceneModelSchema).default([]),
    // Empty: the preview is lit by soft daylight.
    lights: z.array(SceneLightSchema).default([]),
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
      if (!sound.file && !(sound.text && (sound.track === 'dialogue' || sound.track === 'narration')))
        ctx.addIssue({ code: 'custom', path: ['sounds', i], message: `sound ${sound.id} needs a file, or for dialogue and narration its text` })
    })
    const cameraIds = new Set<string>()
    s.cameras.forEach((camera, i) => {
      if (cameraIds.has(camera.id)) ctx.addIssue({ code: 'custom', path: ['cameras', i, 'id'], message: `duplicate camera id ${camera.id}` })
      cameraIds.add(camera.id)
    })
    s.editVersions.forEach((v, i) => {
      for (const shot of v.shots) {
        if (!cameraIds.has(shot.cameraId))
          ctx.addIssue({ code: 'custom', path: ['editVersions', i], message: `shot ${shot.shotId} uses unknown camera ${shot.cameraId}` })
      }
    })
  })
export type SceneFile = z.infer<typeof SceneFileSchema>

// A scene with all that stands in its place, as if it were written in the scene itself. The scene has the last word.
export function inPlace({ place: _, ...file }: SceneFile, place: PlaceFile): SceneFile {
  const own = file.startState
  // Standing somewhere and being fixed to something are two answers to one question: the scene's takes the place's away.
  const without = <T>(all: Record<string, T>, said: Record<string, unknown> = {}): Record<string, T> =>
    Object.fromEntries(Object.entries(all).filter(([id]) => !(id in said) && !file.without.includes(id)))
  return {
    ...file,
    entities: { ...without(place.entities), ...file.entities },
    startState: {
      transforms: { ...without(place.startState.transforms, own.attachments), ...own.transforms },
      propStates: { ...without(place.startState.propStates), ...own.propStates },
      attachments: { ...without(place.startState.attachments, own.transforms), ...own.attachments },
    },
    room: file.room !== undefined ? file.room : place.room,
    models: [...place.models.filter((m) => !file.models.some((x) => x.id === m.id) && !file.without.includes(m.id)), ...file.models],
    notBuilt: [...place.notBuilt, ...file.notBuilt],
    soft: [...place.soft, ...file.soft],
    lights: file.lights.length > 0 ? file.lights : place.lights,
  }
}

// What the user or an agent wrote, before frames are worked out: what a scene file stores.
export interface WrittenScene {
  scene: SceneIntent
  cut: WrittenEditVersion
  sounds: WrittenSound[]
  waivers: Waiver[]
}

// Everything the renderer needs to show one scene. `scene`, `cut`, `sounds` and `waivers` are on their frames,
// worked out from `written` (design 6.10.2).
export interface SceneBundle {
  fps: number
  width: number
  height: number
  written: WrittenScene
  // Frames of every action with an id.
  spans: Record<string, Span>
  scene: SceneData
  cameras: Camera[]
  cut: EditVersion
  shapes: Shapes
  // Shown above each object in the preview so the user can tell who is who; never drawn into an export.
  names: Record<string, string>
  // The number each thing has on the film's list, by entity id, and the numbers nothing was built for.
  numbers?: Record<string, number[]>
  notBuilt?: { no: number; shownBy: string }[]
  // Ground that takes marks, and the marks scenes before have left in it.
  soft?: SoftGround[]
  before?: GroundMark[]
  sounds: Sound[]
  room: RoomBounds | null
  models: SceneModel[]
  lights: SceneLight[]
  world: World
  // A reason whose action is gone is `gone`: it keeps nothing and is listed as no longer needed.
  // `by` marks those the user gave in the window, whose word settles them.
  waivers: (Waiver & { gone?: true; by?: 'user' })[]
}

// One of a jury or of the guests at the other tables, who has no actor and no picture of their own.
export const isExtra = (b: Pick<SceneBundle, 'scene'>, id: string): boolean => b.scene.entities[id]?.extra === true

// What the physics check reads of a scene. Without a cut it is one shot from beginning to end.
export type PhysicsInput = Pick<SceneBundle, 'fps' | 'scene' | 'shapes' | 'room' | 'world' | 'waivers'> & Partial<Pick<SceneBundle, 'cut'>>
export type ProjectFormat = Pick<SceneBundle, 'fps' | 'width' | 'height' | 'world'>

export function toBundle(project: ProjectFormat, file: SceneFile, prefabs: Record<string, Prefab>): SceneBundle {
  const entities: Record<string, Entity> = {}
  const shapes: Shapes = {}
  const names: Record<string, string> = {}
  const numbers: Record<string, number[]> = {}
  for (const [id, { prefab, name, no, extra }] of Object.entries(file.entities)) {
    names[id] = name
    if (no !== undefined) numbers[id] = [no].flat()
    const p = prefabs[prefab]
    if (!p) throw new Error(`entity ${id} uses missing prefab ${prefab}`)
    entities[id] = {
      kind: p.kind,
      clips: p.clips,
      attachPoints: Object.keys(p.attachPoints),
      states: p.states,
      ...(extra && p.kind === 'character' ? { extra } : {}),
    }
    const { kind: _kind, states: _states, clips: _clips, ...own } = p
    const look = own.look ?? (p.kind === 'prop' ? lookOf(prefab) : undefined)
    const person = withActs(entities[id], look ? { ...own, look } : own)
    entities[id] = person.entity
    shapes[id] = person.shape
  }
  const empty: SceneIntent = { id: file.id, lengthFrames: file.lengthFrames ?? 0, entities, startState: file.startState, tracks: {} }
  validateStartState(empty as SceneData)
  for (const [id, ops] of Object.entries(file.tracks)) {
    const stray = ops.find((o) => o.entityId !== id)
    if (stray) throw new Error(`tracks.${id} holds an operation for ${stray.entityId}`)
  }
  // Every operation read from disk goes through the same rules as one applied through the action interface.
  const scene = applyOperations(empty, Object.values(file.tracks).flat())
  const cut = file.editVersions.find((v) => v.id === file.finalCutId)!
  const bundle = resolveBundle({
    fps: project.fps,
    width: project.width,
    height: project.height,
    written: { scene, cut, sounds: file.sounds, waivers: file.waivers },
    cameras: file.cameras,
    shapes,
    names,
    world: project.world,
    ...(Object.keys(numbers).length > 0 ? { numbers } : {}),
    ...(file.notBuilt.length > 0 ? { notBuilt: file.notBuilt } : {}),
    ...(file.soft.length > 0 ? { soft: file.soft } : {}),
    ...(file.room !== undefined ? { room: file.room } : {}),
    models: file.models,
    lights: file.lights,
  })
  // Every edit version, not only the one shown, keeps its cut points on the scene.
  for (const version of file.editVersions) if (version !== cut) resolveCut(version, bundle.spans, bundle.scene.lengthFrames)
  return bundle
}

// Works out the frames of a written scene: its actions, cut points, sound starts and the frames of story reasons
// that name an action. A scene without a stored room gets one worked out from its positions.
export function resolveBundle(
  input: Omit<SceneBundle, 'spans' | 'scene' | 'cut' | 'sounds' | 'waivers' | 'room' | 'models' | 'lights'> & {
    room?: RoomBounds | null
    models?: SceneModel[]
    lights?: SceneLight[]
  },
): SceneBundle {
  const { written } = input
  const { scene, spans } = resolveScene(written.scene, input.shapes, input.fps, input.world)
  const sounds: Sound[] = written.sounds.map(({ after, with: alongside, ...sound }) => ({
    ...sound,
    startFrame: frameOfStart(sound, after, alongside, spans, { sound: sound.id }),
  }))
  const waivers = written.waivers.map((w) => (!w.opId ? w : spans[w.opId] ? { ...w, ...spans[w.opId] } : { ...w, gone: true as const }))
  return {
    ...input,
    spans,
    scene,
    cut: resolveCut(written.cut, spans, scene.lengthFrames),
    sounds,
    waivers,
    room: input.room === undefined ? roomBounds(scene) : input.room,
    models: input.models ?? [],
    lights: input.lights ?? [],
  }
}

// A scene file with who makes one shot of a cut changed.
export function withShotMaker(file: SceneFile, cutId: string, shotId: string, maker: Maker): SceneFile {
  if (!file.editVersions.some((v) => v.id === cutId && v.shots.some((s) => s.shotId === shotId))) throw new Error(`edit version ${cutId} has no shot ${shotId}`)
  return {
    ...file,
    editVersions: file.editVersions.map((v) => (v.id === cutId ? { ...v, shots: v.shots.map((s) => (s.shotId === shotId ? { ...s, madeBy: maker } : s)) } : v)),
  }
}

// A scene file with an action written (one with the id of an action already there takes its place) or removed, as
// the reader would accept it: a change that leaves the scene unreadable is refused with the reason.
export function editTracks(
  project: ProjectFormat,
  file: SceneFile,
  prefabs: Record<string, Prefab>,
  edit: { set: IntentOperation } | { remove: string },
): SceneFile {
  const before = toBundle(project, file, prefabs)
  const written = before.written.scene
  const next = 'set' in edit ? applyOperation(written, edit.set) : removeOperation(written, edit.remove)
  // A scene file written before rooms were stored keeps the room it was opened with.
  const updated = {
    ...file,
    room: file.room !== undefined ? file.room : before.room,
    tracks: Object.fromEntries(Object.entries(next.tracks).filter(([, track]) => track.length > 0)),
  }
  toBundle(project, updated, prefabs)
  return updated
}

// One of the scene's edit versions on its frames.
export function cutOf(bundle: Pick<SceneBundle, 'spans' | 'scene'>, version: WrittenEditVersion): EditVersion {
  return resolveCut(version, bundle.spans, bundle.scene.lengthFrames)
}

export function fromSample(sample: SceneBundle): { file: SceneFile; prefabs: Record<string, Prefab>; before: GroundMark[] } {
  const prefabs: Record<string, Prefab> = {}
  for (const [id, e] of Object.entries(sample.scene.entities)) {
    const shape = sample.shapes[id]!
    const own = Object.entries(shape.clipHeights ?? {}).filter(([clip]) => e.clips.includes(clip))
    prefabs[id] = { ...shape, ...(shape.clipHeights ? { clipHeights: Object.fromEntries(own) } : {}), kind: e.kind, states: e.states, clips: e.clips }
  }
  const s = sample.written.scene
  return {
    file: {
      id: s.id,
      ...(s.lengthFrames > 0 ? { lengthFrames: s.lengthFrames } : {}),
      entities: Object.fromEntries(Object.keys(s.entities).map((id) => [id, { prefab: id, name: sample.names[id]! }])),
      startState: s.startState,
      tracks: s.tracks,
      cameras: sample.cameras,
      editVersions: [sample.written.cut],
      finalCutId: sample.written.cut.id,
      sounds: sample.written.sounds,
      room: sample.room,
      models: sample.models,
      lights: sample.lights,
      waivers: sample.written.waivers,
      without: [],
      notBuilt: [],
      soft: sample.soft ?? [],
      marksBefore: true,
    },
    prefabs,
    before: sample.before ?? [],
  }
}
