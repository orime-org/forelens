import type { SceneData, Vec3 } from './operations.js'

export interface RoomBounds {
  min: Vec3
  max: Vec3
}

const ROOM_MARGIN = 2
const ROOM_HEIGHT = 2.8

// The white-model room encloses every place an entity starts or moves to.
export function roomBounds(scene: SceneData): RoomBounds {
  const points: Vec3[] = Object.values(scene.startState.transforms).map((t) => t.position)
  for (const track of Object.values(scene.tracks)) for (const o of track) if (o.op === 'move') points.push(...o.keys.map((k) => k.position))
  if (points.length === 0) points.push([0, 0, 0])
  const xs = points.map((p) => p[0])
  const zs = points.map((p) => p[2])
  return {
    min: [Math.min(...xs) - ROOM_MARGIN, 0, Math.min(...zs) - ROOM_MARGIN],
    max: [Math.max(...xs) + ROOM_MARGIN, ROOM_HEIGHT, Math.max(...zs) + ROOM_MARGIN],
  }
}
