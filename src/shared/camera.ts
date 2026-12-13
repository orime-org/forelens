import { z } from 'zod'
import { vec3 } from './operations.js'
import { SENSORS, type SensorId } from './vendor/blockout/camera.js'

// Ids that also name files: scenes and cameras name their export files.
export const FILE_SAFE_ID = /^[A-Za-z0-9_-]+$/

export const CameraSchema = z.object({
  id: z.string().regex(FILE_SAFE_ID),
  position: vec3,
  target: vec3,
  focalLength: z.number().positive(),
  sensor: z.enum(Object.keys(SENSORS) as [SensorId, ...SensorId[]]),
})
export type Camera = z.infer<typeof CameraSchema>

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
