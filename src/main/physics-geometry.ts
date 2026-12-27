import RAPIER from '@dimforge/rapier3d-compat'
import { Box3, Quaternion, Vector3 } from 'three'
import type { Vec3 } from '../shared/operations.js'
import type { Pose } from '../shared/pose.js'
import { wallAt, wallPieces, WALLS, type RoomBounds } from '../shared/room.js'

await RAPIER.init()

// A solid placed in the scene. Rapier's shapes are used on their own, without a simulated world: nothing here moves
// anything, it only measures.
export interface Solid {
  shape: RAPIER.Shape
  position: Vector3
  quaternion: Quaternion
  // Everything that could touch it is in this box; most pairs are far apart and need no closer look.
  bounds: Box3
}

const UPRIGHT = new Quaternion()
const box = (min: Vec3, max: Vec3): Solid => ({
  shape: new RAPIER.Cuboid((max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2),
  position: new Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2),
  quaternion: UPRIGHT,
  bounds: new Box3(new Vector3(...min), new Vector3(...max)),
})

const upOf = (pose: Pose): Vector3 => new Vector3(0, 1, 0).applyQuaternion(pose.quaternion)
// The solid standing on a pose's point, `height` tall.
function standing(shape: RAPIER.Shape, pose: Pose, [w, h, d]: Vec3): Solid {
  const position = upOf(pose)
    .multiplyScalar(h / 2)
    .add(pose.position)
  const across = Math.hypot(w, h, d)
  return { shape, position, quaternion: pose.quaternion, bounds: new Box3().setFromCenterAndSize(position, new Vector3(across, across, across)) }
}

// People are capsules as wide as the pillar drawn for them, everything else a box.
export function solidOf(pose: Pose, [w, h, d]: Vec3, pillar: boolean): Solid {
  const radius = Math.min(w, d) / 2
  return standing(pillar ? new RAPIER.Capsule(Math.max(0, h / 2 - radius), radius) : new RAPIER.Cuboid(w / 2, h / 2, d / 2), pose, [w, h, d])
}

// The line up the middle of a person, which reach is measured from.
export const middleOf = (pose: Pose, height: number): Solid => standing(new RAPIER.Capsule(height / 2, 0.001), pose, [0, height, 0])

// Distance between two solids; negative is how deep they are in each other.
export function distance(a: Solid, b: Solid, within = 100): number {
  return a.shape.contactShape(a.position, a.quaternion, b.shape, b.position, b.quaternion, within)?.distance ?? Infinity
}

// How deep two solids are in each other, 0 when they are not.
export const depthIn = (a: Solid, b: Solid): number => Math.max(0, -distance(a, b, 0))

// The body less `inset` all round: what may graze something without going into it.
const cores = new WeakMap<RAPIER.Shape, Map<number, RAPIER.Shape>>()
function coreOf(shape: RAPIER.Shape, inset: number): RAPIER.Shape {
  const known = cores.get(shape) ?? new Map<number, RAPIER.Shape>()
  cores.set(shape, known)
  let core = known.get(inset)
  if (!core) {
    if (shape instanceof RAPIER.Capsule) core = new RAPIER.Capsule(shape.halfHeight, Math.max(0.001, shape.radius - inset))
    else if (shape instanceof RAPIER.Cuboid)
      core = new RAPIER.Cuboid(
        ...([shape.halfExtents.x, shape.halfExtents.y, shape.halfExtents.z].map((h) => Math.max(0.001, h - inset)) as [number, number, number]),
      )
    else core = shape
    known.set(inset, core)
  }
  return core
}

// Whether a body going in a straight line from `from` to the place `to` goes into `solid` on the way: what is thin or
// fast can be on one side of it on a frame and on the other side on the next.
export function passesInto(from: Solid, to: Vector3, solid: Solid, inset: number): boolean {
  const way = to.clone().sub(from.position)
  const swept = from.bounds.clone().union(from.bounds.clone().translate(way))
  if (!swept.intersectsBox(solid.bounds)) return false
  const hit = coreOf(from.shape, inset).castShape(
    from.position,
    from.quaternion,
    way,
    solid.shape,
    solid.position,
    solid.quaternion,
    new Vector3(),
    0,
    1,
    false,
  )
  return hit !== null && hit.time_of_impact > 0
}

// How far below `pose` the nearest of `others` is, along its up; negative when it is above. The probe is a flat
// footprint, half the given sides, that starts `lift` higher, so a surface up to that much above counts too.
export function dropTo(pose: Pose, [halfWidth, halfDepth]: [number, number], lift: number, others: Solid[]): number {
  const probe = new RAPIER.Cuboid(halfWidth, 0.0005, halfDepth)
  const up = upOf(pose)
  const from = up.clone().multiplyScalar(lift).add(pose.position)
  const down = up.clone().negate()
  const still = new Vector3()
  const reach = Math.hypot(halfWidth, halfDepth)
  let nearest = Infinity
  for (const o of others) {
    if (from.x + reach < o.bounds.min.x || from.x - reach > o.bounds.max.x || from.z + reach < o.bounds.min.z || from.z - reach > o.bounds.max.z) continue
    const hit = probe.castShape(from, pose.quaternion, down, o.shape, o.position, o.quaternion, still, 0, 100, true)
    if (hit) nearest = Math.min(nearest, hit.time_of_impact - lift)
  }
  return nearest
}

const THICK = 0.02
const WIDE = 500

export function wallSolids(room: RoomBounds): Solid[] {
  return wallPieces(room).map(({ wall, span, rise }) => {
    const at = wallAt(room, wall)
    const across: [number, number] = [at - THICK / 2, at + THICK / 2]
    const [x, z] = WALLS[wall].along === 0 ? [span, across] : [across, span]
    return box([x[0], rise[0], z[0]], [x[1], rise[1], z[1]])
  })
}

// The solid ground under the room's floor and over its ceiling, which run on past the walls.
export const floorSolid = ({ min }: RoomBounds): Solid => box([-WIDE, min[1] - WIDE, -WIDE], [WIDE, min[1], WIDE])
export const ceilingSolid = ({ max }: RoomBounds): Solid => box([-WIDE, max[1], -WIDE], [WIDE, max[1] + WIDE, WIDE])
