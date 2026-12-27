import { z } from 'zod'
import { vec3 } from './operations.js'
import { SENSORS, type SensorId } from './vendor/blockout/camera.js'

// Ids that also name files: scenes and cameras name their export files.
export const FILE_SAFE_ID = /^[A-Za-z0-9_-]+$/

// Where a moving camera is, looks and how long its lens is at one frame of the scene; a focal length left out stays.
const CameraKeySchema = z.object({ frame: z.number().int().nonnegative(), position: vec3, target: vec3, focalLength: z.number().positive().optional() })

export const CameraSchema = z.object({
  id: z.string().regex(FILE_SAFE_ID),
  position: vec3,
  target: vec3,
  focalLength: z.number().positive(),
  sensor: z.enum(Object.keys(SENSORS) as [SensorId, ...SensorId[]]),
  // A camera that moves passes smoothly through these; before the first and after the last it holds still.
  moves: z
    .array(CameraKeySchema)
    .min(2)
    .refine((keys) => keys.every((k, i) => i === 0 || k.frame > keys[i - 1]!.frame), "the frames of a camera's moves have to go up")
    .optional(),
})
export type Camera = z.infer<typeof CameraSchema>

type Pose = Pick<Camera, 'position' | 'target' | 'focalLength'>

// Where a camera is at a frame: on a smooth curve through its moves (cubic, the slope at each key taken from its
// neighbours), or its own place when it has none.
export function cameraPose(camera: Camera, frame: number): Pose {
  if (!camera.moves) return camera
  let lens = camera.focalLength
  const keys = camera.moves.map((k) => ({ frame: k.frame, v: [...k.position, ...k.target, (lens = k.focalLength ?? lens)] }))
  const at = Math.min(Math.max(frame, keys[0]!.frame), keys.at(-1)!.frame)
  const i = Math.max(
    0,
    Math.min(
      keys.length - 2,
      keys.findLastIndex((k) => k.frame <= at),
    ),
  )
  const [a, b] = [keys[i]!, keys[i + 1]!]
  const span = b.frame - a.frame
  const u = (at - a.frame) / span
  const slope = (j: number, n: number): number => {
    const [p, q] = [keys[Math.max(0, j - 1)]!, keys[Math.min(keys.length - 1, j + 1)]!]
    return ((q.v[n]! - p.v[n]!) / (q.frame - p.frame)) * span
  }
  const v = a.v.map((from, n) => {
    const to = b.v[n]!
    return (2 * u ** 3 - 3 * u ** 2 + 1) * from + (u ** 3 - 2 * u ** 2 + u) * slope(i, n) + (3 * u ** 2 - 2 * u ** 3) * to + (u ** 3 - u ** 2) * slope(i + 1, n)
  })
  return { position: [v[0]!, v[1]!, v[2]!], target: [v[3]!, v[4]!, v[5]!], focalLength: v[6]! }
}

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

// Every camera view keeps the project aspect so the user sees exactly the exported frame; the rest is black bars.
export function fitAspect(area: Rect, aspect: number): Rect {
  if (area.width / area.height > aspect) {
    const width = Math.round(area.height * aspect)
    return { x: area.x + Math.floor((area.width - width) / 2), y: area.y, width, height: area.height }
  }
  const height = Math.round(area.width / aspect)
  return { x: area.x, y: area.y + Math.floor((area.height - height) / 2), width: area.width, height }
}
