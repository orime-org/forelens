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
  const points: Vec3[] = [
    ...Object.values(scene.startState.transforms).map((t) => t.position),
    ...Object.values(scene.tracks).flat().flatMap((o) => (o.op === 'move' ? o.keys.map((k) => k.position) : [])),
  ]
  if (points.length === 0) points.push([0, 0, 0])
  const xs = points.map((p) => p[0])
  const zs = points.map((p) => p[2])
  return {
    min: [Math.min(...xs) - ROOM_MARGIN, 0, Math.min(...zs) - ROOM_MARGIN],
    max: [Math.max(...xs) + ROOM_MARGIN, ROOM_HEIGHT, Math.max(...zs) + ROOM_MARGIN],
    openings: [],
  }
}

// A solid stretch of a wall: [from, to] along it and [bottom, top] up it.
export interface WallPiece {
  wall: Wall
  span: [number, number]
  rise: [number, number]
}

// The walls without their openings: full-height pieces beside each opening and a piece above it.
export function wallPieces({ min, max, openings }: RoomBounds): WallPiece[] {
  return (Object.keys(WALLS) as Wall[]).flatMap((wall) => {
    const [wallFrom, wallTo] = wallSpan({ min, max }, wall)
    const pieces: WallPiece[] = []
    let start = wallFrom
    for (const gap of openings.filter((o) => o.wall === wall).sort((p, q) => p.from - q.from)) {
      pieces.push({ wall, span: [start, gap.from], rise: [min[1], max[1]] }, { wall, span: [gap.from, gap.to], rise: [min[1] + gap.height, max[1]] })
      start = gap.to
    }
    pieces.push({ wall, span: [start, wallTo], rise: [min[1], max[1]] })
    return pieces.filter(({ span, rise }) => span[1] > span[0] && rise[1] > rise[0])
  })
}
