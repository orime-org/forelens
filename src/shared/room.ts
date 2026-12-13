import { z } from 'zod'
import { vec3, type SceneData, type Vec3 } from './operations.js'

// A gap in one wall, such as a doorway: `from` and `to` run along the wall, `height` up from the floor.
const OpeningSchema = z
  .object({ wall: z.enum(['minX', 'maxX', 'minZ', 'maxZ']), from: z.number(), to: z.number(), height: z.number().positive() })
  .refine((o) => o.to > o.from, 'an opening ends after it starts')

// The white-model room: its extent, and the openings in its walls.
export const RoomSchema = z.object({ min: vec3, max: vec3, openings: z.array(OpeningSchema).default([]) })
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

