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

export const OperationSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('play_clip'), entityId: id, clip: id, startFrame: frame, frames: frame.positive(), loop: z.boolean().optional() }),
  z.object({
    op: z.literal('move'),
    entityId: id,
    keys: z
      .array(
        z.object({
          frame,
          position: vec3,
          yawDeg: z
            .number()
            .describe(
              'Facing in degrees about the vertical axis: 0 faces +Z, 90 faces +X (counter-clockwise seen from above); a person\'s right hand is on their -X side at 0. Not wrapped: the turn passes through every angle between two keys, so a 15 degree turn from 350 is written as 365, not 5.',
            ),
        }),
      )
      .min(1),
  }),
  z.object({ op: z.literal('attach'), entityId: id, to: attachTarget, startFrame: frame, endFrame: frame.optional() }),
  z.object({
    op: z.literal('reach'),
    entityId: id,
    limb: LimbSchema,
    target: z.union([z.object({ entityId: id, point: id.optional() }), z.object({ position: vec3 })]),
    startFrame: frame,
    frames: frame.positive(),
  }),
  z.object({ op: z.literal('set_state'), entityId: id, frame, state: id }),
])

export type Operation = z.infer<typeof OperationSchema>

export interface Entity {
  kind: 'character' | 'prop'
  clips: string[]
  attachPoints: string[]
  states: string[]
}

export type Vec3 = z.infer<typeof vec3>


export const StartStateSchema = z.object({
  transforms: z.record(z.string(), transform),
  propStates: z.record(z.string(), z.string()),
  attachments: z.record(z.string(), attachTarget),
})
export type StartState = z.infer<typeof StartStateSchema>

export interface SceneData {
  id: string
  lengthFrames: number
  entities: Record<string, Entity>
  startState: StartState
  tracks: Record<string, Operation[]>
}

function startOf(o: Operation): number {
  if (o.op === 'move') return o.keys[0]?.frame ?? 0
  if (o.op === 'set_state') return o.frame
  return o.startFrame
}

function endOf(o: Operation): number {
  switch (o.op) {
    case 'play_clip':
    case 'reach':
      return o.startFrame + o.frames
    case 'move':
      return o.keys.at(-1)?.frame ?? 0
    case 'attach':
      return o.endFrame ?? o.startFrame
    case 'set_state':
      return o.frame
  }
}

function entityOf(scene: SceneData, entityId: string): Entity {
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

function validate(scene: SceneData, o: Operation): void {
  const e = entityOf(scene, o.entityId)
  if ((o.op === 'play_clip' || o.op === 'reach') && e.kind !== 'character') {
    throw new Error(`${o.op} works on a character; ${o.entityId} is a ${e.kind}`)
  }
  if (o.op === 'play_clip' && !e.clips.includes(o.clip)) {
    throw new Error(`${o.entityId} has no clip ${o.clip}; its clips are ${e.clips.join(', ')}`)
  }
  if (o.op === 'move' && o.keys.some((k, i) => i > 0 && k.frame <= (o.keys[i - 1]?.frame ?? -1))) {
    throw new Error('move keys must have increasing frames')
  }
  if (o.op === 'attach') {
    if (o.to.entityId === o.entityId) throw new Error(`cannot attach ${o.entityId} to itself`)
    if (!entityOf(scene, o.to.entityId).attachPoints.includes(o.to.point)) throw new Error(`${o.to.entityId} has no attach point ${o.to.point}`)
    if (o.endFrame !== undefined && o.endFrame <= o.startFrame) throw new Error('endFrame must be after startFrame')
  }
  if (o.op === 'reach' && 'entityId' in o.target) {
    const t = entityOf(scene, o.target.entityId)
    if (o.target.point !== undefined && !t.attachPoints.includes(o.target.point)) throw new Error(`${o.target.entityId} has no attach point ${o.target.point}`)
  }
  if (o.op === 'set_state' && !e.states.includes(o.state)) {
    throw new Error(`${o.entityId} has no state ${o.state}; its states are ${e.states.join(', ')}`)
  }
  const end = endOf(o)
  if (end > scene.lengthFrames) throw new Error(`the operation ends at frame ${end}, past the scene end (${scene.lengthFrames})`)
}

function place(scene: SceneData, input: Operation): SceneData {
  const o = OperationSchema.parse(input)
  validate(scene, o)
  const existing = scene.tracks[o.entityId] ?? []
  const track = o.op === 'set_state' ? existing.filter((x) => !(x.op === 'set_state' && x.frame === o.frame)) : [...existing]
  track.push(o)
  track.sort((a, b) => startOf(a) - startOf(b))
  return { ...scene, tracks: { ...scene.tracks, [o.entityId]: track } }
}

function refuseCycle(scene: SceneData): SceneData {
  const cycle = findAttachmentCycle(scene)
  if (cycle) throw new Error(`attachment cycle: ${cycle.join(' -> ')}`)
  return scene
}

export function applyOperation(scene: SceneData, input: Operation): SceneData {
  const next = place(scene, input)
  return input.op === 'attach' ? refuseCycle(next) : next
}

// Builds a whole scene from stored operations: each one meets the action rules, and cycles are judged on the
// finished scene, the same scene applyOperation judged when each attach was written.
export function applyOperations(scene: SceneData, ops: Operation[]): SceneData {
  return refuseCycle(ops.reduce(place, scene))
}
