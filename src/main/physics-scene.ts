import { isOver } from '../shared/acts.js'
import { Quaternion, Vector3 } from 'three'
import { evaluateFrame, type EntityFrame } from '../shared/evaluate.js'
import { contactOf, type Operation, type Vec3 } from '../shared/operations.js'
import { AT_PLACE, isAt, ontoOf } from '../shared/onto.js'
import { poses, sizeAt, type Pose } from '../shared/pose.js'
import type { PhysicsInput } from '../shared/scene-file.js'
import { depthIn, distance, dropTo, middleOf, solidOf, type Solid } from './physics-geometry.js'
import { MOVER_LIMITS, wrap } from '../shared/timing.js'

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

// How far, in metres and degrees, a step over a cut may differ from the one before it and still go on from it.
const SEEN_LEAP = 0.05
const SEEN_TURN = 15

export type PhysicsScene = ReturnType<typeof physicsScene>

// Every frame of a scene as solids, and what the rules ask about them: who carries what, who can touch what, and what
// is under whom.
// oxlint-disable-next-line typescript/explicit-module-boundary-types -- its many questions are typed where each is written
export function physicsScene({ scene, cut, shapes, room, world }: PhysicsInput) {
  const ids = Object.keys(scene.entities)
  const { gravity, tolerance } = world
  const up = gravity < 0 ? -1 : 1
  const people = ids.filter((id) => scene.entities[id]!.kind === 'character')
  const everyFrame = Array.from({ length: scene.lengthFrames }, (_, f) => f)
  const isPerson = (id: string): boolean => scene.entities[id]!.kind === 'character'
  // People, animals, vehicles and birds move by themselves; other things only when something moves them.
  const movesItself = (id: string): boolean => isPerson(id) || ['quadruped', 'bird', 'vehicle'].includes(shapes[id]!.mover ?? '')
  // A bird holds itself up.
  const flies = (id: string): boolean => shapes[id]!.mover === 'bird'
  const isPillar = (id: string): boolean => isPerson(id) && shapes[id]!.body !== 'box'
  const limitsOf = (id: string): Record<'maxSpeed' | 'maxAcceleration' | 'reach', number> => {
    const own = shapes[id]!.limits
    const mover = shapes[id]!.mover ? MOVER_LIMITS[shapes[id]!.mover!] : undefined
    return {
      maxSpeed: own?.maxSpeed ?? mover?.maxSpeed ?? world.maxSpeed,
      maxAcceleration: own?.maxAcceleration ?? mover?.maxAcceleration ?? world.maxAcceleration,
      reach: own?.reach ?? world.reach,
    }
  }

  // Most things stand still most of the time: a solid that has not moved is the same object as the frame before, and
  // what was measured between two of them is not measured again.
  const moments: Moment[] = []
  for (const f of everyFrame) {
    const frames = evaluateFrame(scene, f)
    const placed = poses(frames, shapes, gravity)
    const sizes = Object.fromEntries(ids.map((id) => [id, sizeAt(shapes[id]!, frames[id]!)]))
    const before = moments.at(-1)
    const still = (id: string): boolean =>
      !!before &&
      before.poses[id]!.position.equals(placed[id]!.position) &&
      before.poses[id]!.quaternion.equals(placed[id]!.quaternion) &&
      before.sizes[id]!.every((n, i) => n === sizes[id]![i])
    moments.push({
      frames,
      poses: placed,
      sizes,
      solids: Object.fromEntries(ids.map((id) => [id, still(id) ? before!.solids[id]! : solidOf(placed[id]!, sizes[id]!, isPillar(id))])),
    })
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
  const gapTo = (person: string, id: string, f: number): number =>
    distance(isPillar(person) ? middleOf(moments[f]!.poses[person]!, moments[f]!.sizes[person]![1]) : solid(person, f), solid(id, f))
  // With the point of a thing the hand is on, the way to that point counts, not to its nearest edge.
  const withinReach = (person: string, id: string, f: number, point?: string): boolean => {
    const { reach } = limitsOf(person)
    const at = point === undefined ? undefined : shapes[id]!.attachPoints[point]
    if (!at || !isPillar(person)) return gapTo(person, id, f) <= reach
    const p = new Vector3(...at.position).applyQuaternion(moments[f]!.poses[id]!.quaternion).add(moments[f]!.poses[id]!.position)
    const mid = moments[f]!.poses[person]!.position
    const top = moments[f]!.sizes[person]![1]
    return Math.hypot(p.x - mid.x, p.z - mid.z, Math.max(0, mid.y - p.y, p.y - mid.y - top)) <= reach
  }

  // The clip last started is the one whose pose a person keeps; `on` is the thing they do it on.
  const clipAt = (id: string, f: number): Extract<Operation, { op: 'play_clip' }> | undefined =>
    (scene.tracks[id] ?? []).filter((o) => o.op === 'play_clip').findLast((o) => o.startFrame <= f && !isOver(scene.entities[id], o.clip))
  // The thing a person sits, lies or stands on by their clip, when they really are at it.
  const restingOn = (id: string, f: number): string | undefined => {
    const on = clipAt(id, f)?.on?.entityId
    return on !== undefined && distance(solid(id, f), solid(on, f)) <= tolerance ? on : undefined
  }

  // Whether the one who sits on a thing got onto its seat as one can: from the place in front of it with the back to
  // it, or having been on it before.
  const satDown = new Map<string, boolean>()
  const satDownRightly = (id: string, f: number): boolean => {
    const clip = clipAt(id, f)
    if (clip?.on?.point !== 'seat' || !isPillar(id)) return true
    const key = `${id}@${clip.startFrame}`
    const known = satDown.get(key)
    if (known !== undefined) return known
    const stand = (who: string) => ({ position: at(who, clip.startFrame).toArray(), yawDeg: moments[clip.startFrame]!.frames[who]!.yawDeg })
    const me = stand(id)
    const { on, before } = ontoOf(me, shapes[id]!, stand(clip.on.entityId), shapes[clip.on.entityId]!, 'seat')
    const back = Math.abs(((((me.yawDeg - before.yawDeg + 540) % 360) + 360) % 360) - 180) <= 60
    const near = Math.hypot(me.position[0] - before.position[0], me.position[2] - before.position[2]) <= 2 * AT_PLACE
    const right = isAt(me, on) || (near && back)
    satDown.set(key, right)
    return right
  }

  // Who has a hand on what, and when.
  const reaches = Object.values(scene.tracks)
    .flat()
    .flatMap((o) => {
      // A person's head turned to something is a look, and no hand on it; a creature takes hold and pushes with its head.
      if (o.op === 'reach' && !(o.limb === 'head' && isPillar(o.entityId)) && 'entityId' in o.target)
        return [{ person: o.entityId, id: o.target.entityId, point: o.target.point, limb: o.limb as string, from: contactOf(o), to: o.startFrame + o.frames }]
      if (o.op === 'change_state' && o.actor !== undefined)
        return [{ person: o.actor, id: o.entityId, point: undefined, limb: 'hand', from: o.startFrame, to: o.endFrame }]
      return []
    })
  const touched = (id: string, f: number): boolean =>
    reaches.some((t) => t.from <= f && f <= t.to && root(t.id, f) === id && withinReach(t.person, t.id, f, t.point)) ||
    people.some((person) => clipAt(person, f)?.on?.entityId === id && restingOn(person, f) === id)

  // Open space stands on the ground at height 0.
  const ground = room ? up * (up > 0 ? room.min[1] : room.max[1]) : 0
  // Heights are measured against gravity, from the ground people stand on.
  const heightOf = (id: string, f: number): number => at(id, f).y * up - ground
  // The top of a thing that stands upright; nothing steps onto what is carried.
  const topOf = (id: string, f: number): number => (heldBy(id, f) ? Infinity : heightOf(id, f) + moments[f]!.sizes[id]![1])
  // Going up or down: the height differs from the frame before or after.
  const climbing = (id: string, f: number): boolean =>
    [f - 1, f + 1].some((g) => g >= 0 && g < everyFrame.length && Math.abs(heightOf(id, g) - heightOf(id, f)) > 1e-3)
  // A thing this person is climbing over as a step: going up or down, its top is reached from their feet in rises of at
  // most a step, through the tops of the things within a stride of them (Recast links walkable surfaces the same way).
  // The highest top a person climbing reaches from their feet, in rises of at most a step, through the tops of the things
  // within a stride of them; worked out once a frame.
  const reached = new Map<string, number>()
  const reachedBy = (person: string, f: number): number => {
    const key = `${person}@${f}`
    let top = reached.get(key)
    if (top === undefined) {
      const me = solid(person, f)
      const near = me.bounds.clone().expandByScalar(STRIDE)
      const tops = ids
        .filter((o) => o !== person && near.intersectsBox(solid(o, f).bounds) && distance(me, solid(o, f)) <= STRIDE)
        .map((o) => topOf(o, f))
        .sort((x, y) => x - y)
      top = tops.reduce((base, t) => (t <= base + STEP_UP ? Math.max(base, t) : base), heightOf(person, f))
      reached.set(key, top)
    }
    return top
  }
  // Standing still, a body reaches over the next step from the one it stands on: a thing low enough to step onto counts
  // as a step while the middle of the body is not inside it.
  const isStepFor = (person: string, id: string, f: number): boolean => {
    if (!isPerson(person)) return false
    if (!climbing(person, f)) {
      if (topOf(id, f) > heightOf(person, f) + STEP_UP) return false
      const [w, , d] = moments[f]!.sizes[id]!
      const local = at(person, f).clone().sub(at(id, f)).applyQuaternion(moments[f]!.poses[id]!.quaternion.clone().invert())
      return Math.abs(local.x) >= w / 2 - tolerance || Math.abs(local.z) >= d / 2 - tolerance
    }
    return topOf(id, f) <= Math.max(reachedBy(person, f), heightOf(person, f) + STEP_UP)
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
      const rest = new Vector3(...shapes[on]!.attachPoints[clipAt(id, f)!.on!.point]!.position)
        .applyQuaternion(moments[f]!.poses[on]!.quaternion)
        .add(at(on, f))
      if (height <= rest.y * up - ground + tolerance) return 0
    }
    // The footprint is a little smaller than the body, so touching a wall beside it does not hold it up.
    const half = (side: number, grow: number): [number, number] => [
      Math.max(0.005, (isPillar(id) ? Math.min(w, d) : w) / 2 + grow),
      Math.max(0.005, (isPillar(id) ? Math.min(w, d) : d) / 2 + grow),
    ]
    const gap = Math.min(
      height,
      dropTo(
        pose,
        half(0, -tolerance),
        tolerance,
        others.map((o) => solid(o, f)),
      ),
    )
    if (gap <= tolerance || !isPerson(id) || !climbing(id, f)) return gap
    // Between two steps the feet are over one step and below the next, each within a step, and a stride ahead or behind
    // along the way they go (Recast links two surfaces only when the rise between them is within the climb).
    const higher = others.filter((o) => topOf(o, f) >= height && topOf(o, f) <= height + STEP_UP).map((o) => solid(o, f))
    const lower = others.filter((o) => topOf(o, f) < height).map((o) => solid(o, f))
    const way = at(id, Math.min(f + 1, everyFrame.length - 1))
      .clone()
      .sub(at(id, Math.max(f - 1, 0)))
    way.y = 0
    if (way.lengthSq() < 1e-8) return gap
    // Turned in its own plane to face the way, so it keeps the body's up and down.
    const facing = way.applyQuaternion(pose.quaternion.clone().invert())
    const along: Pose = {
      position: pose.position,
      quaternion: pose.quaternion.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(facing.x, facing.z))),
    }
    const across = half(0, -tolerance)[0]
    return dropTo(along, [across, STRIDE], STEP_UP, higher) <= tolerance && Math.min(height, dropTo(along, [across, STRIDE], 0, lower)) <= STEP_UP ? 0 : gap
  }

  // How far whatever is attached to a thing is above what is under it, from the side of it that is down, however it lies:
  // 0 or less when that carries it. Undefined for what is no such thing: held by somebody, or fixed to the building.
  const hangsBy = (id: string, f: number): number | undefined => {
    const holder = heldBy(id, f)?.entityId
    if (gravity === 0 || shapes[id]!.fixed || holder === undefined || isPerson(holder)) return undefined
    const { position, quaternion } = moments[f]!.poses[id]!
    const size = moments[f]!.sizes[id]!
    const downwards = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)]
      .flatMap((axis, side) => [1, -1].map((sign) => ({ side, axis: axis.clone().multiplyScalar(sign) })))
      .map((x) => ({ ...x, rise: x.axis.clone().applyQuaternion(quaternion).y * up }))
      .reduce((a, b) => (b.rise > a.rise ? b : a))
    const face = new Vector3(0, size[1]! / 2, 0).addScaledVector(downwards.axis, -size[downwards.side]! / 2)
    const [w, h, d] = size as [number, number, number]
    // A little smaller than it, so that touching the side of something does not carry it.
    const half = [downwards.side === 0 ? h : w, downwards.side === 2 ? h : d].map((n) => Math.max(0.005, n / 2 - tolerance)) as [number, number]
    const others = ids.filter((o) => o !== id && root(o, f) !== id && heldBy(o, f)?.entityId !== id).map((o) => solid(o, f))
    const turned = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), downwards.axis)
    const pose = { position: face.applyQuaternion(quaternion).add(position), quaternion: quaternion.clone().multiply(turned) }
    return Math.min(pose.position.y * up - ground, dropTo(pose, half, tolerance, others))
  }

  // Whether the story leaves out time between frame f and the next, where one shot ends and another begins: the step
  // there is none that goes on from the one before it. What happened meanwhile nobody sees, so it is no movement; how it
  // can have come about is for whoever judges the scene.
  const begins = new Set(cut?.shots.map((x) => x.startFrame))
  const stepAt = (id: string, f: number): Vector3 =>
    at(id, f + 1)
      .clone()
      .sub(at(id, f))
  const turnAt = (id: string, f: number): number => wrap(moments[f + 1]!.frames[id]!.yawDeg - moments[f]!.frames[id]!.yawDeg)
  const leftOut = (id: string, f: number): boolean =>
    f > 0 && begins.has(f + 1) && (stepAt(id, f).distanceTo(stepAt(id, f - 1)) > SEEN_LEAP || Math.abs(turnAt(id, f) - turnAt(id, f - 1)) > SEEN_TURN)

  return {
    ids,
    up,
    leftOut,
    everyFrame,
    everyStep: everyFrame.slice(1).map((f) => f - 1),
    isPerson,
    movesItself,
    flies,
    limitsOf,
    at,
    solid,
    yaw: (id: string, f: number): number => moments[f]!.frames[id]!.yawDeg,
    heldBy,
    root,
    gapTo,
    clipAt,
    restingOn,
    satDownRightly,
    touched,
    reaches,
    heightOf,
    isStepFor,
    gapBelow,
    hangsBy,
    depthBetween,
  }
}
