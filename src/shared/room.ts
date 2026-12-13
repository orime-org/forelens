import { z } from 'zod'
import { vec3, type SceneData, type Vec3 } from './operations.js'

// A gap in one wall, such as a doorway: `from` and `to` run along the wall, `height` up from the floor.
const OpeningSchema = z
  .object({ wall: z.enum(['minX', 'maxX', 'minZ', 'maxZ']), from: z.number(), to: z.number(), height: z.number().positive() })
  .refine((o) => o.to > o.from, 'an opening ends after it starts')

type Wall = 'minX' | 'maxX' | 'minZ' | 'maxZ'
const ALONG_X: readonly Wall[] = ['minZ', 'maxZ']

// Where a wall runs, as [from, to] along it.
function wallSpan(min: Vec3, max: Vec3, wall: Wall): [number, number] {
  return ALONG_X.includes(wall) ? [min[0], max[0]] : [min[2], max[2]]
}

// The white-model room: its extent, and the openings in its walls. Each opening lies on its wall, no taller than the
// room, and openings on one wall do not overlap, so the walls drawn around them stay inside the room.
export const RoomSchema = z
  .object({ min: vec3, max: vec3, openings: z.array(OpeningSchema).default([]) })
  .superRefine(({ min, max, openings }, ctx) => {
    for (const axis of [0, 1, 2]) if (!(min[axis]! < max[axis]!)) ctx.addIssue({ code: 'custom', path: ['max', axis], message: 'the room must end after it starts on every axis' })
    openings.forEach((o, i) => {
      const [from, to] = wallSpan(min, max, o.wall)
      if (o.from < from || o.to > to) ctx.addIssue({ code: 'custom', path: ['openings', i], message: `the opening runs past the ${o.wall} wall` })
      if (o.height > max[1] - min[1]) ctx.addIssue({ code: 'custom', path: ['openings', i], message: 'the opening is taller than the room' })
      const overlaps = openings.some((p, j) => j !== i && p.wall === o.wall && p.from < o.to && o.from < p.to)
      if (overlaps) ctx.addIssue({ code: 'custom', path: ['openings', i], message: `the opening overlaps another on the ${o.wall} wall` })
    })
  })
export type RoomBounds = z.infer<typeof RoomSchema>
export type Opening = RoomBounds['openings'][number]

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

// A straight walk from a to b passes each wall only through an opening in it.
export function crossesThroughOpenings({ min, max, openings }: RoomBounds, a: Vec3, b: Vec3): boolean {
  const planes: { wall: Wall; axis: 0 | 2; at: number }[] = [
    { wall: 'minX', axis: 0, at: min[0] },
    { wall: 'maxX', axis: 0, at: max[0] },
    { wall: 'minZ', axis: 2, at: min[2] },
    { wall: 'maxZ', axis: 2, at: max[2] },
  ]
  return planes.every(({ wall, axis, at }) => {
    const [da, db] = [a[axis] - at, b[axis] - at]
    if (!(da * db < 0)) return true
    const t = da / (da - db)
    const other = axis === 0 ? 2 : 0
    const along = a[other] + t * (b[other] - a[other])
    const [from, to] = wallSpan(min, max, wall)
    if (along < from || along > to) return true
    return openings.some((o) => o.wall === wall && along >= o.from && along <= o.to)
  })
}

// Inside the room, or outside it in front of a doorway (someone waiting to come in).
export function isInRoom({ min, max, openings }: RoomBounds, [x, y, z]: Vec3): boolean {
  if (y < min[1] || y > max[1]) return false
  const inX = x >= min[0] && x <= max[0]
  const inZ = z >= min[2] && z <= max[2]
  if (inX && inZ) return true
  return openings.some((o) => {
    const along = o.wall === 'minZ' || o.wall === 'maxZ' ? x : z
    if (along < o.from || along > o.to) return false
    if (o.wall === 'minZ') return z < min[2] && inX
    if (o.wall === 'maxZ') return z > max[2] && inX
    if (o.wall === 'minX') return x < min[0] && inZ
    return x > max[0] && inZ
  })
}

