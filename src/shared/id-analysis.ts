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
