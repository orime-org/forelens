import { findAttachmentCycle } from './evaluate.js'
import { Refusal } from './refusal.js'
import type { IntentOperation, Operation, SceneData, SceneIntent, StartRef, Vec3 } from './operations.js'
import type { Shape, Shapes } from './prefab.js'

// Working out the frames of a scene written as intent (design 6.10): actions that start after or with others,
// durations left out, and `go` along a path at a pace become frame-based operations.

export type Mover = NonNullable<Shape['mover']>
export interface Span {
  startFrame: number
  endFrame: number
}
export interface ResolvedScene {
  scene: SceneData
  // Frames of every action that has an id.
  spans: Record<string, Span>
}

// Cruise speeds by pace in metres per second, the first being the default (design 5.4).
export const PACES: Record<Mover, Record<string, number>> = {
  person: { normal: 1.35, slow: 1.0, brisk: 1.8, jog: 2.5, run: 4.5, sprint: 7 },
  quadruped: { walk: 1.3, trot: 2.0, gallop: 8 },
  bird: { cruise: 12.5, hop: 2 },
  vehicle: { normal: 8.3 },
  object: { normal: 0.35 },
}
// Seconds from rest to cruise and from cruise to rest. A vehicle brakes at 3.4 m/s² (design 5.4); it is taken to
// pull away at the same rate, which is an inference.
const START_STOP: Record<Mover, [number, number]> = { person: [0.5, 1.1], quadruped: [0.5, 1.1], bird: [0.5, 1.1], vehicle: [8.3 / 3.4, 8.3 / 3.4], object: [0.5, 1.1] }
// Degrees per second when turning on the spot: a person turns at 67 at most, a door swings at 36 on average (design 5.4).
const TURN_SPEED: Record<Mover, number> = { person: 67, quadruped: 67, bird: 67, vehicle: 67, object: 36 }
// Limits of movers that are not people, where a prefab sets none; people take the project's. Inferences: a greyhound
// runs at about 19 m/s, the fastest birds in level flight at about 20 (Alerstam 2007), a car accelerates at about 3.
export const MOVER_LIMITS: Partial<Record<Mover, { maxSpeed: number; maxAcceleration: number }>> = { quadruped: { maxSpeed: 20, maxAcceleration: 10 }, bird: { maxSpeed: 25, maxAcceleration: 10 }, vehicle: { maxSpeed: 40, maxAcceleration: 5 } }
// No action is worked out to last longer than this.
const MAX_SECONDS = 3600
const REACH_SECONDS = 0.9
const USUAL_CLIP_SECONDS: Record<string, number> = { sit: 1.6, stand: 1.1 }
// Sideways acceleration a path's bends allow, half the person limit of 6 m/s²; an inference, as no study was found.
const BEND_ACCELERATION = 3
// Slopes from this angle up are stairs, taken more slowly (Fujiyama and Tyler 2010); gentler ones are walked as flat.
const STAIRS_DEG = 15
const STEP = 0.02
const BEND_SPAN = 0.15

export function moverOf(scene: Pick<SceneData, 'entities'>, shapes: Shapes, id: string): Mover {
  const shape = shapes[id]
  if (shape?.mover) return shape.mover
  if (scene.entities[id]?.kind !== 'character') return 'object'
  return shape?.body === 'box' ? 'quadruped' : 'person'
}

// Whether an action's length can be worked out when none is written: from a pace or a turning speed, a usual length,
// or its prefab's.
export function canWorkOut(o: IntentOperation, shapes: Shapes): boolean {
  if (o.op === 'play_clip') return shapes[o.entityId]?.clipSeconds?.[o.clip] !== undefined || USUAL_CLIP_SECONDS[o.clip] !== undefined
  if (o.op === 'change_state') return shapes[o.entityId]?.stateSeconds !== undefined
  return o.op === 'go' || o.op === 'reach'
}

export function paceSpeed(mover: Mover, shape: Shape | undefined, pace: string | undefined): number {
  const paces = { ...PACES[mover], ...shape?.paces }
  const name = pace ?? Object.keys(PACES[mover])[0]!
  const speed = paces[name]
  if (speed === undefined) throw new Refusal('noPace', { pace: name }, `no pace ${name}; the paces are ${Object.keys(paces).join(', ')}`)
  return speed
}

const round = (v: number): number => Math.round(v * 10000) / 10000 || 0
const wrap = (deg: number): number => ((((deg + 180) % 360) + 360) % 360) - 180
const framesFor = (seconds: number, fps: number): number => Math.max(1, Math.ceil(seconds * fps - 1e-9))

// Corners cut by Chaikin's method, the ends kept, so a bend is a curve rather than a point.
function smooth(path: Vec3[]): Vec3[] {
  let points = path
  for (let n = 0; n < 3 && points.length > 2; n++) {
    const next: Vec3[] = [points[0]!]
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]!
      const b = points[i + 1]!
      const at = (u: number): Vec3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
      if (i > 0) next.push(at(0.25))
      if (i < points.length - 2) next.push(at(0.75))
    }
    next.push(points.at(-1)!)
    points = next
  }
  return points
}

interface Walk {
  seconds: number
  // Position and travel direction at a time in seconds.
  at(t: number): { position: Vec3; heading: number | null }
}

// A path walked at a cruise speed: speed up from rest, slow for bends and stairs, come to rest at the end. Speeds
// come from a forward and a backward pass over points a few centimetres apart.
// The time a turn on the spot takes. A person's or an animal's turn eases in and out with its fastest moment at the
// turning speed, half again its average; a door's speed is its average.
function turnSeconds(degrees: number, speed: number, mover: Mover): number {
  return mover === 'object' ? degrees / speed : (1.5 * degrees) / speed
}

function walkAlong(written: Vec3[], cruise: number, mover: Mover, shape?: Shape): Walk {
  const points: Vec3[] = []
  const caps: number[] = []
  // A point written twice in a row is one point.
  const path = written.filter((p, i) => i === 0 || Math.hypot(p[0] - written[i - 1]![0], p[1] - written[i - 1]![1], p[2] - written[i - 1]![2]) > 1e-6)
  const curve = smooth(path)
  for (let i = 0; i < curve.length - 1; i++) {
    const a = curve[i]!
    const b = curve[i + 1]!
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const length = Math.hypot(d[0]!, d[1]!, d[2]!)
    const flat = Math.hypot(d[0]!, d[2]!)
    const slope = (Math.atan2(Math.abs(d[1]!), flat) * 180) / Math.PI
    let cap = cruise
    if (mover !== 'bird' && slope >= STAIRS_DEG && flat > 0) {
      const factor = d[1]! > 0 ? 0.87 - 0.0136 * slope : 0.96 - 0.0142 * slope
      cap = (cruise * Math.max(0.2, factor) * length) / flat
    }
    const n = Math.max(1, Math.ceil(length / STEP))
    for (let k = i === 0 ? 0 : 1; k <= n; k++) {
      points.push([a[0] + (d[0]! * k) / n, a[1] + (d[1]! * k) / n, a[2] + (d[2]! * k) / n])
      caps.push(cap)
    }
  }
  const gap = (i: number): number => Math.hypot(points[i + 1]![0] - points[i]![0], points[i + 1]![1] - points[i]![1], points[i + 1]![2] - points[i]![2])
  // A bend is measured over BEND_SPAN of path on each side, so the corners left between the short straight pieces
  // of the smoothed curve read as the curve they stand for.
  const reach = Math.max(1, Math.round(BEND_SPAN / STEP))
  for (let i = 1; i < points.length - 1; i++) {
    const back = points[Math.max(0, i - reach)]!
    const ahead = points[Math.min(points.length - 1, i + reach)]!
    const u = [points[i]![0] - back[0], points[i]![2] - back[2]]
    const v = [ahead[0] - points[i]![0], ahead[2] - points[i]![2]]
    const bend = Math.abs(Math.atan2(u[0]! * v[1]! - u[1]! * v[0]!, u[0]! * v[0]! + u[1]! * v[1]!))
    const curvature = bend / Math.max(1e-9, (Math.hypot(u[0]!, u[1]!) + Math.hypot(v[0]!, v[1]!)) / 2)
    if (curvature > 1e-6) caps[i] = Math.min(caps[i]!, Math.sqrt(BEND_ACCELERATION / curvature))
  }
  // A mover speeds up and slows down at one rate whatever its pace: reaching its default pace in the start time and
  // stopping from it in the stop time (design 5.4), within its own limit.
  const [startSeconds, stopSeconds] = START_STOP[mover]
  const usual = Object.values(PACES[mover])[0]!
  const limit = 0.8 * (shape?.limits?.maxAcceleration ?? MOVER_LIMITS[mover]?.maxAcceleration ?? 6)
  const speedUp = Math.min(usual / startSeconds, limit)
  const slowDown = Math.min(usual / stopSeconds, limit)
  const speeds = caps.slice()
  speeds[0] = 0
  speeds[speeds.length - 1] = 0
  for (let i = 1; i < speeds.length; i++) speeds[i] = Math.min(speeds[i]!, Math.sqrt(speeds[i - 1]! ** 2 + 2 * speedUp * gap(i - 1)))
  for (let i = speeds.length - 2; i >= 0; i--) speeds[i] = Math.min(speeds[i]!, Math.sqrt(speeds[i + 1]! ** 2 + 2 * slowDown * gap(i)))
  const times = [0]
  for (let i = 0; i < points.length - 1; i++) {
    const v = speeds[i]! + speeds[i + 1]!
    times.push(times[i]! + (v > 0 ? (2 * gap(i)) / v : 0))
  }
  const seconds = times.at(-1)!
  return {
    seconds,
    at(t) {
      let lo = 0
      let hi = times.length - 1
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1
        if (times[mid]! <= t) lo = mid
        else hi = mid
      }
      const span = times[hi]! - times[lo]!
      const u = span > 0 ? Math.min(1, Math.max(0, (t - times[lo]!) / span)) : 1
      const a = points[lo]!
      const b = points[hi]!
      const dx = b[0] - a[0]
      const dz = b[2] - a[2]
      return { position: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], heading: Math.hypot(dx, dz) > 1e-9 ? (Math.atan2(dx, dz) * 180) / Math.PI : null }
    },
  }
}

// The frame something written with a start of its own begins on: its frame, or the start or end of an action.
export function frameOfStart(written: { startFrame?: number | undefined }, after: StartRef | undefined, alongside: StartRef | undefined, spans: Record<string, Span>, subject: { shot: string } | { sound: string }): number {
  const what = 'shot' in subject ? `shot ${subject.shot}` : `sound ${subject.sound}`
  const starts = [written.startFrame !== undefined, after !== undefined, alongside !== undefined].filter(Boolean).length
  if (starts !== 1) throw new Refusal('oneStart', subject, `${what} needs exactly one start: startFrame, after or with`)
  if (written.startFrame !== undefined) return written.startFrame
  const ref = (after ?? alongside)!
  const span = spans[ref.id]
  if (!span) throw new Refusal('startsOnMissing', { ...subject, on: ref.id }, `${what} starts on ${ref.id}, which is not in the scene`)
  return (after ? span.endFrame : span.startFrame) + (ref.delayFrames ?? 0)
}

const startRefOf = (o: IntentOperation): { id: string; delayFrames?: number | undefined; kind: 'after' | 'with' } | undefined =>
  o.op === 'move' ? undefined : o.after ? { ...o.after, kind: 'after' } : o.with ? { ...o.with, kind: 'with' } : undefined

export function resolveScene(intent: SceneIntent, shapes: Shapes, fps: number): ResolvedScene {
  const ops = Object.values(intent.tracks).flat()
  const byId = new Map(ops.flatMap((o) => (o.id === undefined ? [] : [[o.id, o] as const])))
  const byEntity = new Map<string, IntentOperation[]>()
  for (const o of ops) byEntity.set(o.entityId, [...(byEntity.get(o.entityId) ?? []), o])
  const starts = new Map<IntentOperation, number>()
  const lengths = new Map<IntentOperation, number>()
  const compiled = new Map<IntentOperation, Operation[]>()
  const walks = new Map<IntentOperation, Walk>()
  const what = (o: IntentOperation): string => o.id ?? `${o.op} of ${o.entityId}`
  // The actions `o` starts on, through the ones it follows.
  const order = new Map(ops.map((o, i) => [o, i]))
  const above = new Map<IntentOperation, Set<IntentOperation>>()
  const ancestors = (o: IntentOperation, seen = new Set<IntentOperation>()): Set<IntentOperation> => {
    const known = above.get(o)
    if (known) return known
    const ref = startRefOf(o)
    const on = ref ? byId.get(ref.id) : undefined
    const all = new Set<IntentOperation>()
    if (on && !seen.has(on)) {
      seen.add(o)
      all.add(on)
      for (const x of ancestors(on, seen)) all.add(x)
    }
    above.set(o, all)
    return all
  }
  const follows = (o: IntentOperation, on: IntentOperation): boolean => ancestors(o).has(on)
  // Where the mover is as `o` starts: where the last thing it did before left it. Only what started earlier, and does
  // not follow `o`, counts, so each action is worked out once from what came before it.
  const poseOf = (o: IntentOperation): { position: Vec3; yawDeg: number } => {
    const at = startOf(o)
    let pose = { ...intent.startState.transforms[o.entityId]! }
    let latest = -1
    for (const x of byEntity.get(o.entityId) ?? []) {
      if (x === o || follows(x, o) || startOf(x) > at || (startOf(x) === at && order.get(x)! > order.get(o)!)) continue
      for (const op of compileOf(x)) {
        if (op.op !== 'move') continue
        const key = [...op.keys].reverse().find((k) => k.frame <= at)
        if (key && key.frame >= latest) {
          latest = key.frame
          pose = { position: key.position, yawDeg: key.yawDeg }
        }
      }
    }
    return pose
  }
  // A walk starts where the mover is; its first written point stands for that place.
  const pathOf = (o: Extract<IntentOperation, { op: 'go' }>): Vec3[] => [poseOf(o).position, ...o.path!.slice(1)]
  const lengthOf = (o: IntentOperation): number => {
    const known = lengths.get(o)
    if (known !== undefined) return known
    const shape = shapes[o.entityId]
    let frames: number
    switch (o.op) {
      case 'move':
        frames = (o.keys.at(-1)?.frame ?? 0) - (o.keys[0]?.frame ?? 0)
        break
      case 'attach':
        frames = o.endFrame !== undefined && o.startFrame !== undefined ? o.endFrame - o.startFrame : 0
        break
      case 'reach':
        frames = o.frames ?? framesFor(REACH_SECONDS, fps)
        break
      case 'play_clip': {
        const seconds = shape?.clipSeconds?.[o.clip] ?? USUAL_CLIP_SECONDS[o.clip]
        if (o.frames === undefined && seconds === undefined) throw new Refusal('noUsualLength', { action: what(o) }, `${what(o)}: write frames for clip ${o.clip}, or give its prefab clipSeconds`)
        frames = o.frames ?? framesFor(seconds!, fps)
        break
      }
      case 'change_state':
        if (o.frames !== undefined) frames = o.frames
        else if (o.endFrame !== undefined) frames = o.endFrame - startOf(o)
        else if (shape?.stateSeconds !== undefined) frames = framesFor(shape.stateSeconds, fps)
        else throw new Refusal('noUsualLength', { action: what(o) }, `${what(o)}: write endFrame for the change to ${o.state}, or give its prefab stateSeconds`)
        break
      case 'go': {
        const mover = moverOf(intent, shapes, o.entityId)
        if (o.frames !== undefined) frames = o.frames
        else if (o.path) {
          const walk = walkAlong(pathOf(o), o.speed ?? paceSpeed(mover, shape, o.pace), mover, shape)
          walks.set(o, walk)
          frames = framesFor(walk.seconds, fps)
        } else frames = framesFor(turnSeconds(Math.abs(wrap(o.yawDeg! - poseOf(o).yawDeg)), o.speed ?? shape?.turnSpeed ?? TURN_SPEED[mover], mover), fps)
        break
      }
    }
    if (frames > MAX_SECONDS * fps) throw new Refusal('tooLong', { action: what(o) }, `${what(o)} would last ${(frames / fps).toFixed(0)} s, more than an hour`)
    lengths.set(o, frames)
    return frames
  }
  const chain = new Set<IntentOperation>()
  const startOf = (o: IntentOperation): number => {
    const known = starts.get(o)
    if (known !== undefined) return known
    if (chain.has(o)) throw new Refusal('startLoop', { action: what(o) }, `actions start on each other in a loop at ${what(o)}`)
    chain.add(o)
    const ref = startRefOf(o)
    let start: number
    if (o.op === 'move') start = o.keys[0]?.frame ?? 0
    else if (o.startFrame !== undefined) start = o.startFrame
    else {
      const on = byId.get(ref!.id)
      if (!on) throw new Refusal('startsOnMissing', { action: what(o), on: ref!.id }, `${what(o)} starts on ${ref!.id}, which is not in the scene`)
      start = startOf(on) + (ref!.kind === 'after' ? lengthOf(on) : 0) + (ref!.delayFrames ?? 0)
    }
    chain.delete(o)
    starts.set(o, start)
    return start
  }
  function compileOf(o: IntentOperation): Operation[] {
    const known = compiled.get(o)
    if (known) return known
    const start = startOf(o)
    const frames = lengthOf(o)
    let worked: Operation[]
    switch (o.op) {
      case 'move':
        worked = [{ op: 'move', entityId: o.entityId, keys: o.keys }]
        break
      case 'attach':
        worked = [{ op: 'attach', entityId: o.entityId, to: o.to, startFrame: start, ...(o.endFrame !== undefined ? { endFrame: o.endFrame } : {}) }]
        break
      case 'reach':
        worked = [{ op: 'reach', entityId: o.entityId, limb: o.limb, target: o.target, startFrame: start, frames }]
        break
      case 'play_clip':
        worked = [{ op: 'play_clip', entityId: o.entityId, clip: o.clip, startFrame: start, frames, ...(o.loop !== undefined ? { loop: o.loop } : {}), ...(o.on ? { on: o.on } : {}) }]
        break
      case 'change_state':
        worked = [{ op: 'change_state', entityId: o.entityId, state: o.state, startFrame: start, endFrame: start + frames, ...(o.actor !== undefined ? { actor: o.actor } : {}), ...(o.hands ? { hands: o.hands } : {}) }]
        break
      case 'go': {
        const path = o.path ? pathOf(o) : undefined
        worked = goFrames(o, path, start, frames, walks.get(o), poseOf(o), shapes, intent, fps)
        break
      }
    }
    const tagged = o.id === undefined ? worked : worked.map((op) => ({ ...op, id: o.id }))
    compiled.set(o, tagged)
    return tagged
  }
  const tracks: Record<string, Operation[]> = {}
  const spans: Record<string, Span> = {}
  for (const o of ops) {
    for (const op of compileOf(o)) (tracks[op.entityId] ??= []).push(op)
    if (o.id !== undefined) spans[o.id] = { startFrame: startOf(o), endFrame: startOf(o) + lengthOf(o) }
  }
  const end = Math.max(1, ...Object.values(tracks).flat().map(lastFrame))
  if (intent.lengthFrames > 0 && end > intent.lengthFrames) throw new Refusal('pastSceneEnd', { frame: end, end: intent.lengthFrames }, `the actions end at frame ${end}, past the scene end (${intent.lengthFrames})`)
  for (const track of Object.values(tracks)) track.sort((a, b) => firstFrame(a) - firstFrame(b))
  const scene: SceneData = { id: intent.id, lengthFrames: intent.lengthFrames > 0 ? intent.lengthFrames : end, entities: intent.entities, startState: intent.startState, tracks }
  const cycle = findAttachmentCycle(scene)
  if (cycle) throw new Error(`attachment cycle: ${cycle.join(' -> ')}`)
  return { scene, spans }
}

const firstFrame = (o: Operation): number => (o.op === 'move' ? (o.keys[0]?.frame ?? 0) : o.startFrame)
function lastFrame(o: Operation): number {
  switch (o.op) {
    case 'move':
      return o.keys.at(-1)?.frame ?? 0
    case 'attach':
      return o.endFrame ?? o.startFrame
    case 'change_state':
      return o.endFrame
    default:
      return o.startFrame + o.frames
  }
}

// A `go` as a key on every frame; a walk also plays the clip whose speed range holds its cruise speed.
function goFrames(o: Extract<IntentOperation, { op: 'go' }>, written: Vec3[] | undefined, start: number, frames: number, walk: Walk | undefined, pose: { position: Vec3; yawDeg: number }, shapes: Shapes, scene: Pick<SceneData, 'entities'>, fps: number): Operation[] {
  const shape = shapes[o.entityId]
  const mover = moverOf(scene, shapes, o.entityId)
  const keys: { frame: number; position: Vec3; yawDeg: number }[] = []
  if (written) {
    const path = walk ?? walkAlong(written, o.speed ?? paceSpeed(mover, shape, o.pace), mover, shape)
    const maxTurn = (shape?.turnSpeed ?? TURN_SPEED[mover]) / fps
    let yaw = pose.yawDeg
    for (let k = 0; k <= frames; k++) {
      const { position, heading: travel } = path.at((k / frames) * path.seconds)
      // A path with a facing written is walked facing that way, a step to the side or back.
      const heading = o.yawDeg ?? travel
      if (heading !== null) yaw += Math.max(-maxTurn, Math.min(maxTurn, wrap(heading - yaw)))
      keys.push({ frame: start + k, position: position.map(round) as Vec3, yawDeg: round(yaw) })
    }
    const ops: Operation[] = [{ op: 'move', entityId: o.entityId, keys }]
    // A side step plays no clip. A walk plays, frame by frame, the clip whose speeds hold how fast it goes: a walk
    // while speeding up and slowing down, a run in between.
    if (o.yawDeg !== undefined) return ops
    const clips = Object.entries(shape?.clipSpeeds ?? {}).filter(([name]) => scene.entities[o.entityId]?.clips.includes(name)).sort((a, b) => a[1][0] - b[1][0])
    const clipAt = (k: number): string | undefined => {
      const v = Math.hypot(...([0, 1, 2] as const).map((i) => keys[k + 1]!.position[i] - keys[k]!.position[i]) as [number, number, number]) * fps
      // Slower than every clip is the slowest one starting off or stopping; faster than every clip is the fastest one,
      // which the check then finds too slow a clip for the pace.
      return clips.find(([, [low, high]]) => low <= v + 1e-6 && v <= high + 1e-6)?.[0] ?? (v < (clips[0]?.[1][0] ?? 0) ? clips[0]?.[0] : clips.at(-1)?.[0])
    }
    let from = 0
    for (let k = 1; k <= frames; k++) {
      if (k < frames && clipAt(k) === clipAt(from)) continue
      const clip = clipAt(from)
      if (clip) ops.push({ op: 'play_clip', entityId: o.entityId, clip, startFrame: start + from, frames: k - from, loop: true })
      from = k
    }
    return ops
  }
  // Turning to a facing eases in and out; something with a hinge swings about it.
  const turn = wrap(o.yawDeg! - pose.yawDeg)
  const hinge = shape?.attachPoints.hinge?.position
  const rotate = (v: Vec3, deg: number): Vec3 => {
    const r = (deg * Math.PI) / 180
    return [v[0] * Math.cos(r) + v[2] * Math.sin(r), v[1], -v[0] * Math.sin(r) + v[2] * Math.cos(r)]
  }
  const pivot = hinge ? rotate(hinge, pose.yawDeg).map((v, i) => v + pose.position[i]!) : pose.position
  for (let k = 0; k <= frames; k++) {
    const u = k / frames
    const yaw = pose.yawDeg + turn * u * u * (3 - 2 * u)
    const position = hinge ? (rotate(hinge, yaw).map((v, i) => pivot[i]! - v) as Vec3) : pose.position
    keys.push({ frame: start + k, position: position.map(round) as Vec3, yawDeg: round(yaw) })
  }
  return [{ op: 'move', entityId: o.entityId, keys }]
}
