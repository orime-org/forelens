import type { Vec3 } from './operations.js'

export type AngleBin = 'front' | 'front-side' | 'side' | 'back-side' | 'back'

// Band edges in degrees between where a person faces and where the camera is (design 6.8).
const BANDS: [number, AngleBin][] = [
  [30, 'front'],
  [75, 'front-side'],
  [105, 'side'],
  [150, 'back-side'],
  [180.0001, 'back'],
]

// Which way a person is seen from a camera, measured on the ground plane. Facing is +Z turned by yaw.
export function angleBin(yawDeg: number, position: Vec3, camera: Vec3): AngleBin {
  const yaw = (yawDeg * Math.PI) / 180
  const dx = camera[0] - position[0]
  const dz = camera[2] - position[2]
  const cos = (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / Math.hypot(dx, dz)
  const deg = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI
  return BANDS.find(([edge]) => deg < edge)![1]
}

// Pixels of each known colour in an RGBA buffer; colours are 0xRRGGBB.
export function countColors(pixels: Uint8Array, colors: Record<string, number>): Record<string, number> {
  const byColor = new Map(Object.entries(colors).map(([name, c]) => [c, name]))
  const counts = Object.fromEntries(Object.keys(colors).map((name) => [name, 0]))
  for (let i = 0; i < pixels.length; i += 4) {
    const name = byColor.get((pixels[i]! << 16) | (pixels[i + 1]! << 8) | pixels[i + 2]!)
    if (name) counts[name]!++
  }
  return counts
}

export function visibleFace(frontPixels: number, backPixels: number): 'front' | 'back' | 'hidden' {
  if (frontPixels === 0 && backPixels === 0) return 'hidden'
  return frontPixels >= backPixels ? 'front' : 'back'
}
