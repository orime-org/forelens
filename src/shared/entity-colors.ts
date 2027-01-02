// Fixed, well-separated colours so a prompt can name each entity by colour, with the words a prompt uses for them.
const PALETTE = [
  [0x1f77b4, 'blue'],
  [0xd62728, 'red'],
  [0x2ca02c, 'green'],
  [0xff7f0e, 'orange'],
  [0x9467bd, 'purple'],
  [0x17becf, 'cyan'],
  [0xe377c2, 'pink'],
  [0xbcbd22, 'olive'],
  [0x8c564b, 'brown'],
  [0x7f7f7f, 'grey'],
  [0x00429d, 'navy'],
  [0xffd700, 'yellow'],
] as const
const GREY = 0x7f7f7f
export type ColorName = (typeof PALETTE)[number][1]

const hslHex = (h: number, s: number, l: number): number => {
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number): number => {
    const k = (n + h * 12) % 12
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255)
  }
  return (channel(0) << 16) | (channel(8) << 8) | channel(4)
}

// Extra colours to pick from once the palette runs out: 36 hues, three lightnesses, two saturations.
const CANDIDATES = Array.from({ length: 36 }, (_, h) => [0.3, 0.5, 0.7].flatMap((l) => [0.7, 0.4].map((s) => hslHex(h / 36, s, l)))).flat()

const distance = (a: number, b: number): number => Math.hypot((a >> 16) - (b >> 16), ((a >> 8) & 0xff) - ((b >> 8) & 0xff), (a & 0xff) - (b & 0xff))

// The palette first, then each time the candidate farthest from every colour already given, so no two look alike.
export function entityColors(count: number): number[] {
  const colors: number[] = PALETTE.slice(0, count).map(([hex]) => hex)
  while (colors.length < count) {
    const nearest = (c: number): number => Math.min(...colors.map((u) => distance(c, u)))
    const next = CANDIDATES.reduce((best, c) => (nearest(c) > nearest(best) ? c : best))
    if (nearest(next) === 0) throw new Error(`a scene can show at most ${PALETTE.length + CANDIDATES.length} entities in distinct colours`)
    colors.push(next)
  }
  return colors
}

// The colour of each person and thing of a scene. People come first: they are who a prompt has to name by colour, so each
// has one of the palette that has a word, and keeps it when things are added, taken away or put in another order.
// Extras are all grey: a prompt names them as one.
export function colorsOf(entities: Record<string, { kind: string; extra?: true }>): Record<string, number> {
  const [extras, ids] = [true, false].map((extra) => Object.keys(entities).filter((id) => !!entities[id]!.extra === extra)) as [string[], string[]]
  const person = (id: string): boolean => entities[id]!.kind === 'character'
  const colors = extras.length > 0 ? entityColors(ids.length + 1).filter((c) => c !== GREY) : entityColors(ids.length)
  return {
    ...Object.fromEntries(extras.map((id) => [id, GREY])),
    ...Object.fromEntries([...ids.filter(person), ...ids.filter((id) => !person(id))].map((id, i) => [id, colors[i]!])),
  }
}

// A colour as a prompt names it; one past the palette goes by its hex value.
export const colorName = (hex: number): string => PALETTE.find(([c]) => c === hex)?.[1] ?? `#${hex.toString(16).padStart(6, '0')}`
// The name of the palette it looks most like, by which somebody would call it who has no hex value.
export const nearestName = (hex: number): ColorName => PALETTE.reduce((best, c) => (distance(c[0], hex) < distance(best[0], hex) ? c : best))[1]
