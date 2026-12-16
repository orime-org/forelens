import { evaluateFrame, findAttachmentCycle } from './evaluate.js'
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
// Degrees per second when turning on the spot: a person turns at 67, a door swings at 36 (design 5.4).
const TURN_SPEED: Record<Mover, number> = { person: 67, quadruped: 67, bird: 67, vehicle: 67, object: 36 }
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

export function paceSpeed(mover: Mover, shape: Shape | undefined, pace: string | undefined): number {
  const paces = { ...PACES[mover], ...shape?.paces }
  const name = pace ?? Object.keys(PACES[mover])[0]!
  const speed = paces[name]
  if (speed === undefined) throw new Error(`no pace ${name}; the paces are ${Object.keys(paces).join(', ')}`)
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
function walkAlong(path: Vec3[], cruise: number, mover: Mover): Walk {
  const points: Vec3[] = []
  const caps: number[] = []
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
  const [startSeconds, stopSeconds] = START_STOP[mover]
  const speeds = caps.slice()
  speeds[0] = 0
  speeds[speeds.length - 1] = 0
  for (let i = 1; i < speeds.length; i++) speeds[i] = Math.min(speeds[i]!, Math.sqrt(speeds[i - 1]! ** 2 + (2 * cruise * gap(i - 1)) / startSeconds))
  for (let i = speeds.length - 2; i >= 0; i--) speeds[i] = Math.min(speeds[i]!, Math.sqrt(speeds[i + 1]! ** 2 + (2 * cruise * gap(i)) / stopSeconds))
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
export function frameOfStart(written: { startFrame?: number | undefined }, after: StartRef | undefined, alongside: StartRef | undefined, spans: Record<string, Span>, what: string): number {
  const starts = [written.startFrame !== undefined, after !== undefined, alongside !== undefined].filter(Boolean).length
  if (starts !== 1) throw new Error(`${what} needs exactly one start: startFrame, after or with`)
  if (written.startFrame !== undefined) return written.startFrame
  const ref = (after ?? alongside)!
  const span = spans[ref.id]
  if (!span) throw new Error(`${what} starts on ${ref.id}, which is not in the scene`)
  return (after ? span.endFrame : span.startFrame) + (ref.delayFrames ?? 0)
}

const startRefOf = (o: IntentOperation): { id: string; delayFrames?: number | undefined; kind: 'after' | 'with' } | undefined =>
  o.op === 'move' ? undefined : o.after ? { ...o.after, kind: 'after' } : o.with ? { ...o.with, kind: 'with' } : undefined

export function resolveScene(intent: SceneIntent, shapes: Shapes, fps: number): ResolvedScene {
  const ops = Object.values(intent.tracks).flat()
  const byId = new Map(ops.flatMap((o) => (o.id === undefined ? [] : [[o.id, o] as const])))
  // Turns and walks start from where the mover is, which depends on what it did before; repeat until nothing moves.
  let poses = new Map<IntentOperation, { position: Vec3; yawDeg: number }>()
  let result: ResolvedScene | undefined
  for (let pass = 0; pass <= ops.length + 1; pass++) {
    const next = compile(intent, ops, byId, shapes, fps, poses)
    const nextPoses = new Map<IntentOperation, { position: Vec3; yawDeg: number }>()
    for (const o of ops) {
      if (o.op !== 'go') continue
      const others = { ...next.scene, tracks: Object.fromEntries(Object.entries(next.scene.tracks).map(([e, track]) => [e, track.filter((c) => next.from.get(c) !== o)])) }
      const pose = evaluateFrame(others, next.starts.get(o)!)[o.entityId]!
      nextPoses.set(o, { position: pose.position, yawDeg: pose.yawDeg })
    }
    const same = result !== undefined && JSON.stringify([...nextPoses.values()]) === JSON.stringify([...poses.values()])
    result = { scene: next.scene, spans: next.spans }
    if (same) break
    poses = nextPoses
  }
  const cycle = findAttachmentCycle(result!.scene)
  if (cycle) throw new Error(`attachment cycle: ${cycle.join(' -> ')}`)
  return result!
}

function compile(
  intent: SceneIntent,
  ops: IntentOperation[],
  byId: Map<string, IntentOperation>,
  shapes: Shapes,
  fps: number,
  poses: Map<IntentOperation, { position: Vec3; yawDeg: number }>,
): { scene: SceneData; spans: Record<string, Span>; starts: Map<IntentOperation, number>; from: Map<Operation, IntentOperation> } {
  const starts = new Map<IntentOperation, number>()
  const lengths = new Map<IntentOperation, number>()
  const walks = new Map<IntentOperation, Walk>()
  const poseOf = (o: IntentOperation): { position: Vec3; yawDeg: number } => poses.get(o) ?? { ...intent.startState.transforms[o.entityId]! }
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
        if (o.frames === undefined && seconds === undefined) throw new Error(`${o.id ?? o.entityId}: write frames for clip ${o.clip}, or give its prefab clipSeconds`)
        frames = o.frames ?? framesFor(seconds!, fps)
        break
      }
      case 'change_state':
        if (o.frames !== undefined) frames = o.frames
        else if (o.endFrame !== undefined) frames = o.endFrame - startOf(o)
        else if (shape?.stateSeconds !== undefined) frames = framesFor(shape.stateSeconds, fps)
        else throw new Error(`${o.id ?? o.entityId}: write endFrame for the change to ${o.state}, or give its prefab stateSeconds`)
        break
      case 'go': {
        const mover = moverOf(intent, shapes, o.entityId)
        if (o.frames !== undefined) frames = o.frames
        else if (o.path) {
          const walk = walkAlong(o.path, o.speed ?? paceSpeed(mover, shape, o.pace), mover)
          walks.set(o, walk)
          frames = framesFor(walk.seconds, fps)
        } else frames = framesFor(Math.abs(wrap(o.yawDeg! - poseOf(o).yawDeg)) / (o.speed ?? shape?.turnSpeed ?? TURN_SPEED[mover]), fps)
        break
      }
    }
    lengths.set(o, frames)
    return frames
  }
  const chain = new Set<IntentOperation>()
  const startOf = (o: IntentOperation): number => {
    const known = starts.get(o)
    if (known !== undefined) return known
    if (chain.has(o)) throw new Error(`actions start on each other in a loop at ${o.id ?? o.op}`)
    chain.add(o)
    const ref = startRefOf(o)
    let start: number
    if (o.op === 'move') start = o.keys[0]?.frame ?? 0
    else if (o.startFrame !== undefined) start = o.startFrame
    else {
      const on = byId.get(ref!.id)
      if (!on) throw new Error(`${o.id ?? o.op} starts on ${ref!.id}, which is not in the scene`)
      start = startOf(on) + (ref!.kind === 'after' ? lengthOf(on) : 0) + (ref!.delayFrames ?? 0)
    }
    chain.delete(o)
    starts.set(o, start)
    return start
  }
  const tracks: Record<string, Operation[]> = {}
  const from = new Map<Operation, IntentOperation>()
  const spans: Record<string, Span> = {}
  const emit = (source: IntentOperation, worked: Operation): void => {
    const op = source.id === undefined ? worked : { ...worked, id: source.id }
    ;(tracks[op.entityId] ??= []).push(op)
    from.set(op, source)
  }
  for (const o of ops) {
    const start = startOf(o)
    const frames = lengthOf(o)
    if (o.id !== undefined) spans[o.id] = { startFrame: start, endFrame: start + frames }
    switch (o.op) {
      case 'move':
        emit(o, { op: 'move', entityId: o.entityId, keys: o.keys })
        break
      case 'attach':
        emit(o, { op: 'attach', entityId: o.entityId, to: o.to, startFrame: start, ...(o.endFrame !== undefined ? { endFrame: o.endFrame } : {}) })
        break
      case 'reach':
        emit(o, { op: 'reach', entityId: o.entityId, limb: o.limb, target: o.target, startFrame: start, frames })
        break
      case 'play_clip':
        emit(o, { op: 'play_clip', entityId: o.entityId, clip: o.clip, startFrame: start, frames, ...(o.loop !== undefined ? { loop: o.loop } : {}), ...(o.on ? { on: o.on } : {}) })
        break
      case 'change_state':
        emit(o, { op: 'change_state', entityId: o.entityId, state: o.state, startFrame: start, endFrame: start + frames, ...(o.actor !== undefined ? { actor: o.actor } : {}), ...(o.hands ? { hands: o.hands } : {}) })
        break
      case 'go':
        for (const op of goFrames(o, start, frames, walks.get(o), poseOf(o), shapes, intent, fps)) emit(o, op)
        break
    }
  }
  const end = Math.max(1, ...Object.values(tracks).flat().map(lastFrame))
  if (intent.lengthFrames > 0 && end > intent.lengthFrames) throw new Error(`the actions end at frame ${end}, past the scene end (${intent.lengthFrames})`)
  for (const track of Object.values(tracks)) track.sort((a, b) => firstFrame(a) - firstFrame(b))
  const scene: SceneData = { id: intent.id, lengthFrames: intent.lengthFrames > 0 ? intent.lengthFrames : end, entities: intent.entities, startState: intent.startState, tracks }
  return { scene, spans, starts, from }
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
function goFrames(o: Extract<IntentOperation, { op: 'go' }>, start: number, frames: number, walk: Walk | undefined, pose: { position: Vec3; yawDeg: number }, shapes: Shapes, scene: Pick<SceneData, 'entities'>, fps: number): Operation[] {
  const shape = shapes[o.entityId]
  const mover = moverOf(scene, shapes, o.entityId)
  const keys: { frame: number; position: Vec3; yawDeg: number }[] = []
  if (o.path) {
    const path = walk ?? walkAlong(o.path, o.speed ?? paceSpeed(mover, shape, o.pace), mover)
    const maxTurn = (shape?.turnSpeed ?? TURN_SPEED[mover]) / fps
    let yaw = pose.yawDeg
    for (let k = 0; k <= frames; k++) {
      const { position, heading: travel } = path.at((k / frames) * path.seconds)
      // A path with a facing written is walked facing that way, a step to the side or back.
      const heading = o.yawDeg ?? travel
      if (heading !== null) yaw += Math.max(-maxTurn, Math.min(maxTurn, wrap(heading - yaw)))
      keys.push({ frame: start + k, position: position.map(round) as Vec3, yawDeg: round(yaw) })
    }
    const cruise = o.speed ?? paceSpeed(mover, shape, o.pace)
    const clip = o.yawDeg !== undefined ? undefined : Object.entries(shape?.clipSpeeds ?? {}).find(([name, [low, high]]) => scene.entities[o.entityId]?.clips.includes(name) && low <= cruise && cruise <= high)?.[0]
    const ops: Operation[] = [{ op: 'move', entityId: o.entityId, keys }]
    if (clip) ops.push({ op: 'play_clip', entityId: o.entityId, clip, startFrame: start, frames, loop: true })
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
