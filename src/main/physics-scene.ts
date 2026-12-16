import { Vector3 } from 'three'
import { evaluateFrame, type EntityFrame } from '../shared/evaluate.js'
import type { Operation, Vec3 } from '../shared/operations.js'
import { poses, sizeAt, type Pose } from '../shared/pose.js'
import type { PhysicsInput } from '../shared/scene-file.js'
import { depthIn, distance, dropTo, middleOf, solidOf, type Solid } from './physics-geometry.js'

// How high a step people take without climbing: stairs are up to 0.2 m, and character controllers allow more (PhysX
// 0.5 m, Jolt 0.4 m by default).
const STEP_UP = 0.25
// How far ahead or behind the next step of a stair is.
const STRIDE = 0.35

interface Moment {
  frames: Record<string, EntityFrame>
  poses: Record<string, Pose>
  sizes: Record<string, Vec3>
  solids: Record<string, Solid>
}

export type PhysicsScene = ReturnType<typeof physicsScene>

// Every frame of a scene as solids, and what the rules ask about them: who carries what, who can touch what, and what
// is under whom.
export function physicsScene({ scene, shapes, room, world }: PhysicsInput) {
  const ids = Object.keys(scene.entities)
  const { gravity, tolerance } = world
  const up = gravity < 0 ? -1 : 1
  const people = ids.filter((id) => scene.entities[id]!.kind === 'character')
  const everyFrame = Array.from({ length: scene.lengthFrames }, (_, f) => f)
  const isPerson = (id: string): boolean => scene.entities[id]!.kind === 'character'
  const isPillar = (id: string): boolean => isPerson(id) && shapes[id]!.body !== 'box'
  const limitsOf = (id: string): Record<'maxSpeed' | 'maxAcceleration' | 'reach', number> => {
    const own = shapes[id]!.limits
    return { maxSpeed: own?.maxSpeed ?? world.maxSpeed, maxAcceleration: own?.maxAcceleration ?? world.maxAcceleration, reach: own?.reach ?? world.reach }
  }

  // Most things stand still most of the time: a solid that has not moved is the same object as the frame before, and
  // what was measured between two of them is not measured again.
  const moments: Moment[] = []
  for (const f of everyFrame) {
    const frames = evaluateFrame(scene, f)
    const placed = poses(frames, shapes, gravity)
    const sizes = Object.fromEntries(ids.map((id) => [id, sizeAt(shapes[id]!, frames[id]!)]))
    const before = moments.at(-1)
    const still = (id: string): boolean => !!before && before.poses[id]!.position.equals(placed[id]!.position) && before.poses[id]!.quaternion.equals(placed[id]!.quaternion) && before.sizes[id]!.every((n, i) => n === sizes[id]![i])
    moments.push({ frames, poses: placed, sizes, solids: Object.fromEntries(ids.map((id) => [id, still(id) ? before!.solids[id]! : solidOf(placed[id]!, sizes[id]!, isPillar(id))])) })
  }
  const measured = new Map<Solid, Map<Solid, number>>()
  const depthBetween = (a: Solid, b: Solid): number => {
    if (!a.bounds.intersectsBox(b.bounds)) return 0
    const known = measured.get(a) ?? new Map<Solid, number>()
    measured.set(a, known)
    const depth = known.get(b) ?? depthIn(a, b)
    known.set(b, depth)
    return depth
  }

  const at = (id: string, f: number): Vector3 => moments[f]!.poses[id]!.position
  const solid = (id: string, f: number): Solid => moments[f]!.solids[id]!
  const heldBy = (id: string, f: number): EntityFrame['attachedTo'] => moments[f]!.frames[id]!.attachedTo
  // What carries everything above it: the end of a chain of attachments.
  const root = (id: string, f: number): string => {
    const holder = heldBy(id, f)
    return holder ? root(holder.entityId, f) : id
  }
  // People reach from the line up their middle; a creature with a body of its own reaches from that body.
  const gapTo = (person: string, id: string, f: number): number => distance(isPillar(person) ? middleOf(moments[f]!.poses[person]!, moments[f]!.sizes[person]![1]) : solid(person, f), solid(id, f))
  const withinReach = (person: string, id: string, f: number): boolean => gapTo(person, id, f) <= limitsOf(person).reach

  // The clip last started is the one whose pose a person keeps; `on` is the thing they do it on.
  const clipAt = (id: string, f: number): Extract<Operation, { op: 'play_clip' }> | undefined =>
    (scene.tracks[id] ?? []).filter((o) => o.op === 'play_clip').findLast((o) => o.startFrame <= f)
  // The thing a person sits, lies or stands on by their clip, when they really are at it.
  const restingOn = (id: string, f: number): string | undefined => {
    const on = clipAt(id, f)?.on?.entityId
    return on !== undefined && distance(solid(id, f), solid(on, f)) <= tolerance ? on : undefined
  }

  // Who has a hand on what, and when.
  const reaches = Object.values(scene.tracks)
    .flat()
    .flatMap((o) => {
      if (o.op === 'reach' && 'entityId' in o.target) return [{ person: o.entityId, id: o.target.entityId, from: o.startFrame, to: o.startFrame + o.frames }]
      if (o.op === 'change_state' && o.actor !== undefined) return [{ person: o.actor, id: o.entityId, from: o.startFrame, to: o.endFrame }]
      return []
    })
  const touched = (id: string, f: number): boolean =>
    reaches.some((t) => t.from <= f && f <= t.to && root(t.id, f) === id && withinReach(t.person, t.id, f)) || people.some((person) => clipAt(person, f)?.on?.entityId === id && restingOn(person, f) === id)

  const ground = up * (up > 0 ? room.min[1] : room.max[1])
  // Heights are measured against gravity, from the ground people stand on.
  const heightOf = (id: string, f: number): number => at(id, f).y * up - ground
  // The top of a thing that stands upright; nothing steps onto what is carried.
  const topOf = (id: string, f: number): number => (heldBy(id, f) ? Infinity : heightOf(id, f) + moments[f]!.sizes[id]![1])
  // Going up or down: the height differs from the frame before or after.
  const climbing = (id: string, f: number): boolean => [f - 1, f + 1].some((g) => g >= 0 && g < everyFrame.length && Math.abs(heightOf(id, g) - heightOf(id, f)) > 1e-3)
  // A thing this person is climbing over as a step: going up or down, its top is reached from their feet in rises of at
  // most a step, through the tops of the things within a stride of them (Recast links walkable surfaces the same way).
  const isStepFor = (person: string, id: string, f: number): boolean => {
    if (!isPerson(person) || !climbing(person, f)) return false
    const me = solid(person, f)
    const tops = ids.filter((o) => o !== person && me.bounds.clone().expandByScalar(STRIDE).intersectsBox(solid(o, f).bounds) && distance(me, solid(o, f)) <= STRIDE).map((o) => topOf(o, f)).sort((a, b) => a - b)
    const reached = tops.reduce((base, top) => (top <= base + STEP_UP ? Math.max(base, top) : base), heightOf(person, f))
    return topOf(id, f) <= Math.max(reached, heightOf(person, f) + STEP_UP)
  }

  // How far something is above what holds it up; 0 or less when it rests on it.
  const gapBelow = (id: string, f: number): number => {
    const height = heightOf(id, f)
    const pose = moments[f]!.poses[id]!
    const [w, , d] = moments[f]!.sizes[id]!
    const others = ids.filter((o) => o !== id && root(o, f) !== id)
    const on = restingOn(id, f)
    // Getting onto a thing counts as held up by it, up to the place on it they are going to.
    if (on !== undefined) {
      const rest = new Vector3(...shapes[on]!.attachPoints[clipAt(id, f)!.on!.point]!.position).applyQuaternion(moments[f]!.poses[on]!.quaternion).add(at(on, f))
      if (height <= rest.y * up - ground + tolerance) return 0
    }
    // The footprint is a little smaller than the body, so touching a wall beside it does not hold it up.
    const half = (side: number, grow: number): [number, number] => [Math.max(0.005, (isPillar(id) ? Math.min(w, d) : w) / 2 + grow), Math.max(0.005, (isPillar(id) ? Math.min(w, d) : d) / 2 + grow)]
    const gap = Math.min(height, dropTo(pose, half(0, -tolerance), tolerance, others.map((o) => solid(o, f))))
    if (gap <= tolerance || !isPerson(id) || !climbing(id, f)) return gap
    // Between two steps the feet are over one step and below the next, each within a step and a stride.
    const higher = others.filter((o) => topOf(o, f) >= height).map((o) => solid(o, f))
    const lower = others.filter((o) => topOf(o, f) < height).map((o) => solid(o, f))
    const stride = half(0, STRIDE)
    return dropTo(pose, stride, STEP_UP, higher) <= tolerance && Math.min(height, dropTo(pose, stride, 0, lower)) <= STEP_UP ? 0 : gap
  }

  return { ids, up, everyFrame, everyStep: everyFrame.slice(1).map((f) => f - 1), isPerson, limitsOf, at, solid, yaw: (id: string, f: number): number => moments[f]!.frames[id]!.yawDeg, heldBy, root, gapTo, clipAt, touched, heightOf, isStepFor, gapBelow, depthBetween }
}
