import { z } from 'zod'
import { vec3, type SceneData, type Vec3 } from './operations.js'

const WallSchema = z.enum(['minX', 'maxX', 'minZ', 'maxZ'])
export type Wall = z.infer<typeof WallSchema>

// The one description of the four walls: the axis a wall stands across, the axis it runs along, and which end of the
// room it closes.
export const WALLS: Record<Wall, { axis: 0 | 2; along: 0 | 2; side: 'min' | 'max' }> = {
  minX: { axis: 0, along: 2, side: 'min' },
  maxX: { axis: 0, along: 2, side: 'max' },
  minZ: { axis: 2, along: 0, side: 'min' },
  maxZ: { axis: 2, along: 0, side: 'max' },
}

// A gap in one wall, such as a doorway: `from` and `to` run along the wall, `height` up from the floor.
const OpeningSchema = z
  .object({ wall: WallSchema, from: z.number(), to: z.number(), height: z.number().positive() })
  .refine((o) => o.to > o.from, 'an opening ends after it starts')

interface Extent {
  min: Vec3
  max: Vec3
}

// Where a wall stands on its axis.
export function wallAt({ min, max }: Extent, wall: Wall): number {
  const { axis, side } = WALLS[wall]
  return side === 'min' ? min[axis] : max[axis]
}

// Where a wall runs, as [from, to] along it.
export function wallSpan({ min, max }: Extent, wall: Wall): [number, number] {
  const { along } = WALLS[wall]
  return [min[along], max[along]]
}

// Strictly beyond a wall, on the outside of the room; a point on the wall line is not beyond it.
function beyond(room: Extent, wall: Wall, p: Vec3): boolean {
  const { axis, side } = WALLS[wall]
  const at = wallAt(room, wall)
  return side === 'min' ? p[axis] < at : p[axis] > at
}

// The white-model room: its extent, and the openings in its walls. Each opening lies on its wall, no taller than the
// room, and openings on one wall do not overlap, so the walls drawn around them stay inside the room.
export const RoomSchema = z
  .object({ min: vec3, max: vec3, openings: z.array(OpeningSchema).default([]) })
  .superRefine(({ min, max, openings }, ctx) => {
    for (const axis of [0, 1, 2]) if (!(min[axis]! < max[axis]!)) ctx.addIssue({ code: 'custom', path: ['max', axis], message: 'the room must end after it starts on every axis' })
    openings.forEach((o, i) => {
      const [from, to] = wallSpan({ min, max }, o.wall)
      if (o.from < from || o.to > to) ctx.addIssue({ code: 'custom', path: ['openings', i], message: `the opening runs past the ${o.wall} wall` })
      if (o.height > max[1] - min[1]) ctx.addIssue({ code: 'custom', path: ['openings', i], message: 'the opening is taller than the room' })
      const overlaps = openings.some((p, j) => j !== i && p.wall === o.wall && p.from < o.to && o.from < p.to)
      if (overlaps) ctx.addIssue({ code: 'custom', path: ['openings', i], message: `the opening overlaps another on the ${o.wall} wall` })
    })
  })
export type RoomBounds = z.infer<typeof RoomSchema>

const ROOM_MARGIN = 2
const ROOM_HEIGHT = 2.8

// A room for a scene file written before rooms were stored: it encloses every place an entity starts or moves to.
export function roomBounds(scene: SceneData): RoomBounds {
  const points = scenePositions(scene).map((p) => p.position)
  if (points.length === 0) points.push([0, 0, 0])
  const xs = points.map((p) => p[0])
  const zs = points.map((p) => p[2])
  return {
    min: [Math.min(...xs) - ROOM_MARGIN, 0, Math.min(...zs) - ROOM_MARGIN],
    max: [Math.max(...xs) + ROOM_MARGIN, ROOM_HEIGHT, Math.max(...zs) + ROOM_MARGIN],
    openings: [],
  }
}

// Every place an entity starts or moves to.
export function scenePositions(scene: Pick<SceneData, 'startState' | 'tracks'>): { entityId: string; position: Vec3 }[] {
  const points = Object.entries(scene.startState.transforms).map(([entityId, t]) => ({ entityId, position: t.position }))
  for (const track of Object.values(scene.tracks)) for (const o of track) if (o.op === 'move') points.push(...o.keys.map((k) => ({ entityId: o.entityId, position: k.position })))
  return points
}

// A straight walk from a to b passes each wall only through an opening in it. A walk crosses a wall when exactly one
// end is beyond it; an end on the wall line is where the walk meets the wall.
export function crossesThroughOpenings(room: RoomBounds, a: Vec3, b: Vec3): boolean {
  return (Object.keys(WALLS) as Wall[]).every((wall) => {
    if (beyond(room, wall, a) === beyond(room, wall, b)) return true
    const { axis, along } = WALLS[wall]
    const at = wallAt(room, wall)
    const t = (a[axis] - at) / (a[axis] - b[axis])
    const where = a[along] + t * (b[along] - a[along])
    const height = a[1] + t * (b[1] - a[1])
    const [from, to] = wallSpan(room, wall)
    // Past the wall's end the walk goes round the corner and meets the next wall instead.
    if (where < from || where > to) return true
    return room.openings.some((o) => o.wall === wall && where >= o.from && where <= o.to && height <= room.min[1] + o.height)
  })
}

// Inside the room, or outside it in front of a doorway (someone waiting to come in).
export function isInRoom(room: RoomBounds, p: Vec3): boolean {
  if (p[1] < room.min[1] || p[1] > room.max[1]) return false
  const outside = (Object.keys(WALLS) as Wall[]).filter((wall) => beyond(room, wall, p))
  if (outside.length === 0) return true
  if (outside.length > 1) return false
  const wall = outside[0]!
  const where = p[WALLS[wall].along]
  return room.openings.some((o) => o.wall === wall && where >= o.from && where <= o.to && p[1] <= room.min[1] + o.height)
}
