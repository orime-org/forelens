import { z } from 'zod'
import handheld from './handheld.json' with { type: 'json' }
import { vec3, type Vec3 } from './operations.js'
import { SENSORS, type SensorId } from './vendor/blockout/camera.js'

// Ids that also name files: scenes and cameras name their export files.
export const FILE_SAFE_ID = /^[A-Za-z0-9_-]+$/

// Where a moving camera is, looks and how long its lens is at one frame of the scene; a focal length left out stays.
const CameraKeySchema = z.object({ frame: z.number().int().nonnegative(), position: vec3, target: vec3, focalLength: z.number().positive().optional() })

// How a real camera moved in the hands of somebody, 24 times a second: to its right, up and back, tilted up and turned
// left, in ten thousandths of a metre and of a radian. The recordings of Camera Shakify
// (https://github.com/EatTheFuture/camera_shakify), which are CC0 1.0. ponytail: the roll they hold too is left out, a pose here has none.
export const HANDHELD = handheld

export const CameraSchema = z.object({
  id: z.string().regex(FILE_SAFE_ID),
  position: vec3,
  target: vec3,
  focalLength: z.number().positive(),
  sensor: z.enum(Object.keys(SENSORS) as [SensorId, ...SensorId[]]),
  // How many degrees the picture leans: above 0 the horizon falls to the right, below 0 to the left.
  roll: z.number().min(-45).max(45).optional(),
  // A camera that moves passes smoothly through these; before the first and after the last it holds still.
  moves: z
    .array(CameraKeySchema)
    .min(2)
    .refine((keys) => keys.every((k, i) => i === 0 || k.frame > keys[i - 1]!.frame), "the frames of a camera's moves have to go up")
    .optional(),
  // Carried by somebody who stands still, walks, runs, rides or looks for something, on top of its place and its moves.
  handheld: z.enum(Object.keys(HANDHELD) as [keyof typeof HANDHELD, ...(keyof typeof HANDHELD)[]]).optional(),
})
export type Camera = z.infer<typeof CameraSchema>

type Pose = Pick<Camera, 'position' | 'target' | 'focalLength'>

// Where a camera is at a frame, with what the hands that carry it add.
export function cameraPose(camera: Camera, frame: number, fps: number): Pose {
  const pose = plannedPose(camera, frame)
  if (!camera.handheld) return pose
  const kept = HANDHELD[camera.handheld]
  const t = (frame * 24) / fps
  const [a, b] = [kept[Math.floor(t) % kept.length]!, kept[Math.ceil(t) % kept.length]!]
  const [x, y, z, tilt, turn] = a.map((v, i) => (v + (b[i]! - v) * (t % 1)) / 10_000) as [number, number, number, number, number]
  const way = pose.target.map((v, i) => v - pose.position[i]!) as Vec3
  const far = Math.hypot(...way) || 1
  const ahead = way.map((v) => v / far) as Vec3
  const flat = Math.hypot(ahead[0], ahead[2])
  const right: Vec3 = flat > 1e-3 ? [-ahead[2] / flat, 0, ahead[0] / flat] : [1, 0, 0]
  const up: Vec3 = [right[1] * ahead[2] - right[2] * ahead[1], right[2] * ahead[0] - right[0] * ahead[2], right[0] * ahead[1] - right[1] * ahead[0]]
  const position = pose.position.map((v, i) => v + right[i]! * x + up[i]! * y - ahead[i]! * z) as Vec3
  const target = position.map((v, i) => v + far * (ahead[i]! + up[i]! * tilt - right[i]! * turn)) as Vec3
  return { position, target, focalLength: pose.focalLength }
}

// Where a camera was put for a frame: on a smooth curve through its moves (cubic, the slope at each key taken from its
// neighbours), or its own place when it has none.
export function plannedPose(camera: Camera, frame: number): Pose {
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
