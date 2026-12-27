import { resolveSegments, type EditVersion } from './edit-version.js'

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

// Which entities each shot shows: every frame of a shot is looked at through that shot's camera, and an entity seen on
// any of them appears in the shot. Stage 4 gives the model the whole reference sheet of each entity listed here.
export function shotCast(
  cut: EditVersion,
  lengthFrames: number,
  pixelsAt: (frame: number, cameraId: string) => Record<string, number>,
): Record<string, string[]> {
  return Object.fromEntries(
    resolveSegments(cut, lengthFrames).map((segment) => {
      const seen = new Set<string>()
      for (let frame = segment.startFrame; frame < segment.endFrame; frame++) {
        for (const [id, n] of Object.entries(pixelsAt(frame, segment.cameraId))) if (n > 0) seen.add(id)
      }
      return [segment.shotId, [...seen].sort()]
    }),
  )
}
