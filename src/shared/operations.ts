import { Refusal } from './refusal.js'
import { z } from 'zod'
import { findAttachmentCycle } from './evaluate.js'

const frame = z.number().int().nonnegative()
const id = z.string().min(1)
export const vec3 = z.tuple([z.number(), z.number(), z.number()])
export const LimbSchema = z.enum(['hand_l', 'hand_r', 'head'])
export type Limb = z.infer<typeof LimbSchema>
const transform = z.object({ position: vec3, yawDeg: z.number() })

const attachTarget = z.object({ entityId: id, point: id })
export type AttachTarget = z.infer<typeof attachTarget>
const HandSchema = LimbSchema.exclude(['head'])
export type Hand = z.infer<typeof HandSchema>

export const OperationSchema = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('play_clip'),
    // Kept from the written action it was worked out from (timing.ts).
    id: id.optional(),
    entityId: id,
    clip: id,
    startFrame: frame,
    frames: frame.positive(),
    loop: z.boolean().optional(),
    on: attachTarget.optional().describe('The object the clip is done on, such as the chair a person sits on: the two may overlap while the clip lasts.'),
  }),
  z.object({
    op: z.literal('move'),
    id: id.optional(),
    entityId: id,
    keys: z
      .array(
        z.object({
          frame,
          position: vec3,
          yawDeg: z
            .number()
            .describe(
              "Facing in degrees about the vertical axis: 0 faces +Z, 90 faces +X (counter-clockwise seen from above); a person's right hand is on their -X side at 0. Not wrapped: the turn passes through every angle between two keys, so a 15 degree turn from 350 is written as 365, not 5.",
            ),
        }),
      )
      .min(1),
  }),
  z.object({ op: z.literal('attach'), id: id.optional(), entityId: id, to: attachTarget, startFrame: frame, endFrame: frame.optional() }),
  z.object({
    op: z.literal('reach'),
    id: id.optional(),
    entityId: id,
    limb: LimbSchema,
    target: z.union([z.object({ entityId: id, point: id.optional() }), z.object({ position: vec3 })]),
    startFrame: frame,
    frames: frame.positive(),
    // Set where the hand moves a thing (timing.ts): the frame it is on it, which is the first one the thing moves on.
    onFrame: frame.optional(),
  }),
  z.object({
    op: z.literal('change_state'),
    id: id.optional(),
    entityId: id,
    state: id,
    startFrame: frame,
    endFrame: frame.describe('The new state holds from this frame on; the object is shown between its two states until then.'),
    actor: id.optional().describe('The person who makes the change.'),
    hands: z.array(HandSchema).min(1).max(2).optional(),
  }),
])

export type Operation = z.infer<typeof OperationSchema>

// The most frames a hand takes to get to what it reaches for.
export const HAND_FRAMES = 12
// The frame a reaching hand is on its target; until then it is only on its way there.
export const contactOf = (o: { startFrame: number; frames: number; onFrame?: number | undefined }): number =>
  o.onFrame ?? o.startFrame + Math.min(o.frames, HAND_FRAMES)

// An action as it is written: it may start after or with another one, named by its `id`, and leave out how long it
// lasts; `go` follows a path, or turns to a facing, at a pace. Working out the frames (timing.ts) turns these into
// operations.
export const StartRefSchema = z.object({ id, delayFrames: frame.optional() })
export type StartRef = z.infer<typeof StartRefSchema>
// Where something starts: a frame, or when an action named by its id ends (`after`) or starts (`with`).
export const timedStart = {
  after: StartRefSchema.optional().describe('Starts when this action ends.'),
  with: StartRefSchema.optional().describe('Starts when this action starts.'),
}
const timed = { id: id.optional(), ...timedStart }
const [playClip, move, attach, reach, changeState] = OperationSchema.options
// A thing has no way of its own: whoever moves it is written into its movement, and the hand is worked out from it, so
// the two cannot part.
const by = z
  .object({
    entityId: id,
    hands: z.array(HandSchema).min(1).max(2).optional().describe('Left out, the right hand.'),
    point: id.optional().describe('The attach point of the thing the hand is on, such as a handle or a backrest.'),
  })
  .optional()
  .describe('For a thing: the person who moves it. The hand is on it from the first frame it moves to the last, by itself: write no reach for it.')
export const GoSchema = z.object({
  op: z.literal('go'),
  ...timed,
  entityId: id,
  startFrame: frame.optional(),
  path: z.array(vec3).min(2).optional().describe('Points the path goes through, the first where it starts; written by an agent and adjusted by the user.'),
  yawDeg: z
    .number()
    .optional()
    .describe('A facing to turn to, for a door or a person turning on the spot; with a path, the facing kept while stepping along it.'),
  pace: z.string().optional().describe('A pace of this kind of mover, such as slow, normal, brisk, jog, run or sprint for a person.'),
  speed: z.number().positive().optional().describe('Metres per second along a path, or degrees per second when turning.'),
  frames: frame.positive().optional().describe('A duration written as it is, in place of one worked out from the speed.'),
  by,
})
export const IntentOperationSchema = z.discriminatedUnion('op', [
  playClip.extend({ ...timed, startFrame: frame.optional(), frames: frame.positive().optional() }),
  move.extend({ id: id.optional(), by }),
  attach.extend({ ...timed, startFrame: frame.optional() }),
  reach.omit({ onFrame: true }).extend({ ...timed, startFrame: frame.optional(), frames: frame.positive().optional() }),
  changeState.extend({
    ...timed,
    startFrame: frame.optional(),
    endFrame: frame.optional(),
    frames: frame.positive().optional().describe('A duration written as it is, for a change that starts after or with another action.'),
  }),
  GoSchema,
])
export type IntentOperation = z.infer<typeof IntentOperationSchema>

export interface Entity {
  kind: 'character' | 'prop'
  clips: string[]
  // What every person can do beside them (acts.ts).
  acts?: string[]
  attachPoints: string[]
  states: string[]
  // Only fills the room: on the list of things, with no actor and no picture of their own.
  extra?: true
}

export type Vec3 = z.infer<typeof vec3>

export const StartStateSchema = z.object({
  transforms: z.record(z.string(), transform),
  propStates: z.record(z.string(), z.string()),
  attachments: z.record(z.string(), attachTarget),
})
export type StartState = z.infer<typeof StartStateSchema>

// A scene with its actions; `lengthFrames` 0 is a scene whose length follows its last action.
export interface SceneData<O = Operation> {
  id: string
  lengthFrames: number
  entities: Record<string, Entity>
  startState: StartState
  tracks: Record<string, O[]>
}
export type SceneIntent = SceneData<IntentOperation>

function startOf(o: IntentOperation): number {
  if (o.op === 'move') return o.keys[0]?.frame ?? 0
  return o.startFrame ?? Number.POSITIVE_INFINITY
}

// The last frame of an action written at frames; undefined while it waits on another or on a worked-out duration.
function endOf(o: IntentOperation): number | undefined {
  switch (o.op) {
    case 'play_clip':
    case 'reach':
      return o.startFrame !== undefined && o.frames !== undefined ? o.startFrame + o.frames : undefined
    case 'move':
      return o.keys.at(-1)?.frame ?? 0
    case 'attach':
      return o.endFrame ?? o.startFrame
    case 'change_state':
      return o.startFrame !== undefined ? o.endFrame : undefined
    case 'go':
      return o.startFrame !== undefined && o.frames !== undefined ? o.startFrame + o.frames : undefined
  }
}

function entityOf(scene: Pick<SceneData, 'entities'>, entityId: string): Entity {
  const e = scene.entities[entityId]
  if (!e) throw new Error(`${entityId} is not in this scene`)
  return e
}

// The same rules the action interface applies, for where the scene starts.
export function validateStartState(scene: SceneData): void {
  const { transforms, attachments, propStates } = scene.startState
  for (const id of Object.keys(scene.entities)) if (!transforms[id]) throw new Error(`startState: ${id} has no start position`)
  for (const id of [...Object.keys(transforms), ...Object.keys(attachments), ...Object.keys(propStates)]) entityOf(scene, id)
  for (const to of Object.values(attachments)) {
    if (!entityOf(scene, to.entityId).attachPoints.includes(to.point)) throw new Error(`startState: ${to.entityId} has no attach point ${to.point}`)
  }
  for (const [id, state] of Object.entries(propStates)) {
    if (!entityOf(scene, id).states.includes(state)) throw new Error(`startState: ${id} has no state ${state}`)
  }
  const cycle = findAttachmentCycle(scene)
  if (cycle) throw new Error(`startState has an attachment cycle: ${cycle.join(' -> ')}`)
}

function validate(scene: SceneIntent, o: IntentOperation): void {
  const e = entityOf(scene, o.entityId)
  if ((o.op === 'play_clip' || o.op === 'reach') && e.kind !== 'character') {
    throw new Error(`${o.op} works on a character; ${o.entityId} is a ${e.kind}`)
  }
  if (o.op === 'play_clip' && !e.clips.includes(o.clip) && !e.acts?.includes(o.clip)) {
    throw new Error(`${o.entityId} has no clip ${o.clip}; its clips are ${[...e.clips, ...(e.acts ?? [])].join(', ')}`)
  }
  if (o.op === 'play_clip' && o.on && !entityOf(scene, o.on.entityId).attachPoints.includes(o.on.point))
    throw new Error(`${o.on.entityId} has no attach point ${o.on.point}`)
  if (o.op === 'move' && o.keys.some((k, i) => i > 0 && k.frame <= (o.keys[i - 1]?.frame ?? -1))) {
    throw new Error('move keys must have increasing frames')
  }
  if (o.op === 'attach') {
    if (o.to.entityId === o.entityId) throw new Error(`cannot attach ${o.entityId} to itself`)
    if (!entityOf(scene, o.to.entityId).attachPoints.includes(o.to.point)) throw new Error(`${o.to.entityId} has no attach point ${o.to.point}`)
    if (o.endFrame !== undefined && o.startFrame !== undefined && o.endFrame <= o.startFrame) throw new Error('endFrame must be after startFrame')
  }
  if (o.op === 'reach' && 'entityId' in o.target) {
    const t = entityOf(scene, o.target.entityId)
    if (o.target.point !== undefined && !t.attachPoints.includes(o.target.point)) throw new Error(`${o.target.entityId} has no attach point ${o.target.point}`)
  }
  if ((o.op === 'go' || o.op === 'move') && o.by) {
    const mover = entityOf(scene, o.by.entityId)
    if (mover.kind !== 'character') throw new Error(`a thing is moved by a character; ${o.by.entityId} is a ${mover.kind}`)
    if (e.kind === 'character') throw new Error(`${o.entityId} is a character and moves by itself; leave out by`)
    if (o.by.point !== undefined && !e.attachPoints.includes(o.by.point)) throw new Error(`${o.entityId} has no attach point ${o.by.point}`)
  }
  if (o.op === 'change_state') {
    if (!e.states.includes(o.state)) throw new Error(`${o.entityId} has no state ${o.state}; its states are ${e.states.join(', ')}`)
    if (o.endFrame !== undefined && o.startFrame !== undefined && o.endFrame < o.startFrame) throw new Error('endFrame must not be before startFrame')
    if (o.endFrame !== undefined && o.startFrame === undefined)
      throw new Error('a change of state that starts after or with another action leaves out endFrame; its length is worked out')
    if (o.actor !== undefined) {
      const actor = entityOf(scene, o.actor)
      if (actor.kind !== 'character') throw new Error(`a change of state is made by a character; ${o.actor} is a ${actor.kind}`)
    }
  }
  if (o.op === 'go' && !o.path && o.yawDeg === undefined) throw new Error('go needs a path to follow or a facing to turn to')
  if (o.op !== 'move') {
    const starts = [o.startFrame !== undefined, o.after !== undefined, o.with !== undefined].filter(Boolean).length
    if (starts !== 1) throw new Refusal('oneStart', { action: o.id ?? o.op }, `${o.id ?? o.op} needs exactly one start: startFrame, after or with`)
  }
  const end = endOf(o)
  if (scene.lengthFrames > 0 && end !== undefined && end > scene.lengthFrames)
    throw new Error(`the operation ends at frame ${end}, past the scene end (${scene.lengthFrames})`)
}

function place(written: SceneIntent, input: IntentOperation): SceneIntent {
  const o = IntentOperationSchema.parse(input)
  // An action written again under its id takes the place of the one written before.
  const scene = o.id === undefined ? written : withoutOperation(written, o.id)
  validate(scene, o)
  const existing = scene.tracks[o.entityId] ?? []
  // A change takes the place of every one it meets, so what is wrong with one is put right by writing it again. One
  // made at once is met by a change that starts or ends on its frame.
  const meets = (x: IntentOperation): boolean =>
    o.op === 'change_state' &&
    x.op === 'change_state' &&
    x.startFrame !== undefined &&
    o.startFrame !== undefined &&
    x.endFrame !== undefined &&
    o.endFrame !== undefined &&
    (x.startFrame === o.startFrame || (x.startFrame < o.endFrame && o.startFrame < x.endFrame) || (x.startFrame === x.endFrame && x.startFrame === o.endFrame))
  const track = existing.filter((x) => !meets(x))
  track.push(o)
  track.sort((a, b) => startOf(a) - startOf(b))
  return { ...scene, tracks: { ...scene.tracks, [o.entityId]: track } }
}

// Attachments whose frames wait on other actions are judged once the frames are worked out (timing.ts).
function refuseCycle<S extends SceneIntent>(scene: S): S {
  const known = Object.fromEntries(
    Object.entries(scene.tracks).map(([entity, track]) => [
      entity,
      track.filter((o): o is Operation => o.op !== 'go' && (o.op === 'move' || o.startFrame !== undefined)),
    ]),
  )
  const cycle = findAttachmentCycle({ ...scene, tracks: known } as SceneData)
  if (cycle) throw new Error(`attachment cycle: ${cycle.join(' -> ')}`)
  return scene
}

const allOf = (scene: SceneIntent): IntentOperation[] => Object.values(scene.tracks).flat()
const startsOn = (o: IntentOperation): string | undefined => (o.op === 'move' ? undefined : (o.after ?? o.with)?.id)

function withoutOperation(scene: SceneIntent, opId: string): SceneIntent {
  return { ...scene, tracks: Object.fromEntries(Object.entries(scene.tracks).map(([entity, track]) => [entity, track.filter((o) => o.id !== opId)])) }
}

// Every action started after or with another names one that is in the scene, and no chain of them comes back to
// where it began.
function refuseBrokenStarts<S extends SceneIntent>(scene: S): S {
  const byId = new Map(allOf(scene).flatMap((o) => (o.id === undefined ? [] : [[o.id, o] as const])))
  for (const o of allOf(scene)) {
    const on = startsOn(o)
    if (on !== undefined && !byId.has(on))
      throw new Refusal('startsOnMissing', { action: o.id ?? o.op, on }, `${o.id ?? o.op} starts on ${on}, which is not in the scene`)
  }
  for (const first of byId.keys()) {
    const chain = [first]
    for (let at = startsOn(byId.get(first)!); at !== undefined; at = startsOn(byId.get(at)!)) {
      chain.push(at)
      if (at === first) throw new Refusal('startLoop', { action: first }, `actions start on each other in a loop: ${chain.join(' -> ')}`)
      if (chain.length > byId.size + 1) break
    }
  }
  return scene
}

// Frame-based actions give a frame-based scene; this signature is last, so `ops.reduce(applyOperation, scene)` keeps it.
export function applyOperation(scene: SceneIntent, input: IntentOperation): SceneIntent
export function applyOperation(scene: SceneData, input: Operation): SceneData
export function applyOperation(scene: SceneIntent, input: IntentOperation): SceneIntent {
  const next = refuseBrokenStarts(place(scene, input))
  return input.op === 'attach' ? refuseCycle(next) : next
}

// Takes out the action with this id; one that others start after or with stays, so that none of them loses its start.
export function removeOperation(scene: SceneIntent, opId: string): SceneIntent {
  const followers = allOf(scene).filter((o) => startsOn(o) === opId)
  if (followers.length > 0)
    throw new Refusal(
      'followed',
      { action: opId, actions: followers.map((o) => o.id ?? o.op).join(',') },
      `${opId} cannot be removed: ${followers.map((o) => o.id ?? o.op).join(', ')} start on it`,
    )
  if (!allOf(scene).some((o) => o.id === opId)) throw new Refusal('noAction', { action: opId }, `there is no action ${opId}`)
  return withoutOperation(scene, opId)
}

// Builds a whole scene from stored operations: each one meets the action rules, and cycles are judged on the
// finished scene, the same scene applyOperation judged when each attach was written.
export function applyOperations(scene: SceneIntent, ops: IntentOperation[]): SceneIntent
export function applyOperations(scene: SceneData, ops: Operation[]): SceneData
export function applyOperations(scene: SceneIntent, ops: IntentOperation[]): SceneIntent {
  return refuseCycle(refuseBrokenStarts(ops.reduce(place, scene)))
}
