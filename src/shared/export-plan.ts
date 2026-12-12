import { z } from 'zod'
import { cameraAt } from './edit-version.js'
import type { SceneData, Vec3 } from './operations.js'
import type { SceneBundle } from './scene-file.js'

// The renderer sends this to the main process, which checks it before writing a file.
export const ExportTargetSchema = z.discriminatedUnion('kind', [z.object({ kind: z.literal('cut') }), z.object({ kind: z.literal('camera'), cameraId: z.string().min(1) })])
export type ExportTarget = z.infer<typeof ExportTargetSchema>

// The camera used for each frame of an export.
export function exportPlan(bundle: SceneBundle, target: ExportTarget): string[] {
  const length = bundle.scene.lengthFrames
  if (target.kind === 'cut') return Array.from({ length }, (_, t) => cameraAt(bundle.cut, length, t))
  if (!bundle.cameras.some((c) => c.id === target.cameraId)) throw new Error(`${target.cameraId} is not a camera in this scene`)
  return Array.from({ length }, () => target.cameraId)
}

const SAFE_ID = /^[A-Za-z0-9_-]+$/

export function exportFileName(sceneId: string, target: ExportTarget, at: Date): string {
  const part = target.kind === 'cut' ? 'cut' : target.cameraId
  if (!SAFE_ID.test(sceneId) || !SAFE_ID.test(part)) throw new Error(`unsafe id in export name: ${sceneId}/${part}`)
  const stamp = at.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
  return `${sceneId}-${part}-${stamp}.mp4`
}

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
  const xs = points.map((p) => p[0])
  const zs = points.map((p) => p[2])
  return {
    min: [Math.min(...xs) - ROOM_MARGIN, 0, Math.min(...zs) - ROOM_MARGIN],
    max: [Math.max(...xs) + ROOM_MARGIN, ROOM_HEIGHT, Math.max(...zs) + ROOM_MARGIN],
  }
}
