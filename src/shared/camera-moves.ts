import { z } from 'zod'
import { unevenIn, type Measured } from './uneven.js'

// How the camera of a film moves, measured from its pictures alone. From one picture to the next everything in it shifts
// and grows together when the camera moves; people who walk through it do not, so they are left out of the reckoning as
// the parts that do not go along. What no picture can tell apart by this, a turn from a walk to the side or a longer lens
// from a step nearer, is left to whoever looks at it.

export const GREY = { width: 128, height: 72 }

// What the picture does from one moment to the next: how far the view goes to the right and down, in widths of the picture,
// and how much larger things get. `sure`: how much of the picture goes along, 0 to 1. `alike`: how alike the outlines in the
// two pictures are where they stand, 1 for the same. `own`: how much of what has an outline moves by itself, whatever the
// camera does, 0 to 1.
export const StepSchema = z.object({
  at: z.number(),
  x: z.number(),
  y: z.number(),
  larger: z.number(),
  sure: z.number(),
  alike: z.number(),
  own: z.number(),
})
export type Step = z.infer<typeof StepSchema>

interface Grey {
  data: Float32Array
  width: number
  height: number
}
function half({ data, width, height }: Grey): Grey {
  const [w, h] = [width >> 1, height >> 1]
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = 2 * y * width + 2 * x
      out[y * w + x] = (data[i]! + data[i + 1]! + data[i + width]! + data[i + width + 1]!) / 4
    }
  return { data: out, width: w, height: h }
}

// Solves a small set of linear equations in place; null when they do not settle it.
function solve(m: number[][]): number[] | null {
  const n = m.length
  for (let i = 0; i < n; i++) {
    let best = i
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r]![i]!) > Math.abs(m[best]![i]!)) best = r
    ;[m[i], m[best]] = [m[best]!, m[i]!]
    const pivot = m[i]![i]!
    if (Math.abs(pivot) < 1e-9) return null
    for (let r = 0; r < n; r++) {
      if (r === i) continue
      const by = m[r]![i]! / pivot
      for (let c = i; c <= n; c++) m[r]![c]! -= by * m[i]![c]!
    }
  }
  return m.map((row, i) => row[n]! / row[i]!)
}

// Where a point of one picture is in the next: shifted, in widths of the picture so that it holds for every level, and
// grown from the middle; and how much brighter it got, so that a lamp that goes on is no movement.
interface Fit {
  x: number
  y: number
  larger: number
  gain: number
  offset: number
}
const SAME: Fit = { x: 0, y: 0, larger: 1, gain: 1, offset: 0 }
// How far off a point may be, in shades of grey, before it no longer goes along with the rest.
const OFF = 6

// Gauss-Newton from a guess on. Whatever is far off the rest counts for nothing (Tukey's weights). `cost`: how far the two
// pictures are from each other after it, over the points that have something to be seen by.
function fit([a, b]: [Grey, Grey], from: Fit, stride: number): { fit: Fit; cost: number; sure: number; own: number } | null {
  const [w, h] = [a.width, a.height]
  let { x: tx, y: ty, larger: zoom, gain, offset } = from
  let [scale, sure, cost, own] = [255, 0, Infinity, 0]
  for (let turn = 0; turn < 8; turn++) {
    const m = Array.from({ length: 5 }, () => [0, 0, 0, 0, 0, 0])
    const off: number[] = []
    let [all, along, seen, far, astray] = [0, 0, 0, 0, 0]
    for (let y = 1; y < h - 1; y += stride)
      for (let x = 1; x < w - 1; x += stride) {
        all++
        const [px, py] = [(x + 0.5 - w / 2) / w, (y + 0.5 - h / 2) / w]
        const u = (px * zoom + tx) * w + w / 2 - 0.5
        const v = (py * zoom + ty) * w + h / 2 - 0.5
        const [i, j] = [Math.floor(u), Math.floor(v)]
        if (i < 1 || j < 1 || i >= w - 2 || j >= h - 2) continue
        const [fu, fv] = [u - i, v - j]
        const at = (dx: number, dy: number): number => {
          const k = (j + dy) * w + i + dx
          return (b.data[k]! * (1 - fu) + b.data[k + 1]! * fu) * (1 - fv) + (b.data[k + w]! * (1 - fu) + b.data[k + w + 1]! * fu) * fv
        }
        const value = at(0, 0)
        const r = gain * value + offset - a.data[y * w + x]!
        const [dx, dy] = [(at(1, 0) - at(-1, 0)) / 2, (at(0, 1) - at(0, -1)) / 2]
        off.push(Math.abs(r))
        if (Math.abs(dx) + Math.abs(dy) > 2) {
          seen++
          far += Math.min(r * r, OFF * OFF)
          if (Math.abs(r) > OFF) astray++
        }
        const q = r / (4.685 * scale)
        if (Math.abs(q) >= 1) continue
        const weight = (1 - q * q) ** 2
        along += weight
        const [gx, gy] = [gain * w * dx, gain * w * dy]
        const row = [gx, gy, gx * px + gy * py, value, 1]
        for (let c = 0; c < 5; c++) {
          for (let d = 0; d < 5; d++) m[c]![d]! += weight * row[c]! * row[d]!
          m[c]![5]! -= weight * row[c]! * r
        }
      }
    if (off.length < all / 4) return null
    cost = seen > 0 ? far / seen : 0
    sure = along / all
    own = seen > 0 ? astray / seen : 0
    const by = solve(m)
    if (!by) break
    tx += by[0]!
    ty += by[1]!
    zoom += by[2]!
    gain += by[3]!
    offset += by[4]!
    if (!(zoom > 0.5 && zoom < 2)) return null
    off.sort((x, y) => x - y)
    scale = Math.max(1.4826 * off[off.length >> 1]!, 0.5)
    if (Math.hypot(by[0]!, by[1]!, by[2]!) < 1e-5) break
  }
  return { fit: { x: tx, y: ty, larger: zoom, gain, offset }, cost, sure, own }
}

// Whatever the light does: a lamp that goes out leaves the outlines where they were.
function outlinesAlike(a: Float32Array, b: Float32Array, width: number, height: number): number {
  let [ab, aa, bb] = [0, 0, 0]
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++)
      for (const d of [1, width]) {
        const i = y * width + x
        const [p, q] = [a[i + d]! - a[i - d]!, b[i + d]! - b[i - d]!]
        ab += p * q
        aa += p * p
        bb += q * q
      }
  return aa + bb === 0 ? 1 : ab / Math.sqrt(aa * bb + 1e-6)
}

// Two ways to read it, and the one that brings the two pictures closer holds: from a coarse picture to the full one, which
// finds a fast turn, but also takes somebody large who walks for the camera; and from where it was, which finds a camera
// that stands or creeps.
export function stepBetween(before: Float32Array, after: Float32Array, { width, height } = GREY): Omit<Step, 'at'> {
  const alike = outlinesAlike(before, after, width, height)
  const levels: [Grey, Grey][] = [
    [
      { data: before, width, height },
      { data: after, width, height },
    ],
  ]
  while (levels.length < 3) levels.push([half(levels.at(-1)![0]), half(levels.at(-1)![1])])
  let coarse: Fit | undefined = SAME
  for (const level of levels.slice(1).toReversed()) coarse = coarse && fit(level, coarse, 1)?.fit
  const best = [fit(levels[0]!, SAME, 2), coarse ? fit(levels[0]!, coarse, 2) : null].flatMap((x) => x ?? []).sort((a, b) => a.cost - b.cost)[0]
  // What is seen moves the other way than the camera does.
  return best
    ? { x: -best.fit.x, y: -best.fit.y, larger: best.fit.larger, sure: best.sure, alike, own: best.own }
    : { x: 0, y: 0, larger: 1, sure: 0, alike, own: 1 }
}

// The cuts of a film: those that change the whole picture, but for a change of the light alone, and those between two views
// of much the same light, where the outlines have nothing in common for one step and have before and after it, as they
// have not in a fast turn. Of forty known cuts every one had less than 0.1 in common, and the fastest move 0.24 or more.
export function cutsOf(frames: Measured, steps: Step[]): number[] {
  const over = steps.flatMap((s, i) => {
    const beside = Math.min(steps[i - 1]?.alike ?? 1, steps[i + 1]?.alike ?? 1)
    if (s.alike > 0.15 || beside < 0.3) return []
    const within = frames.filter((f) => f.at > (steps[i - 1]?.at ?? s.at - 0.1) + 1e-3 && f.at <= s.at + 1e-3)
    return within.length > 0 ? [within.reduce((a, b) => (b.step > a.step ? b : a)).at] : []
  })
  const whole = unevenIn(frames).cuts.filter((c) => (steps.find((s) => s.at >= c - 1e-3)?.alike ?? 0) < 0.5)
  return [...whole, ...over.filter((o) => !whole.some((c) => Math.abs(c - o) < 0.1))].sort((a, b) => a - b)
}

// A movement of the camera within a shot: from which second to which, and what it adds up to. `shaky`: it goes to and fro
// rather than one way, as one in somebody's hands does.
export interface Move {
  from: number
  to: number
  x: number
  y: number
  larger: number
}
export interface Moves {
  moves: Move[]
  // How far the view goes to and fro a second, beyond its moves, in per cent of the picture's width.
  shake: number
  // How much of the picture moves by itself while the camera stands, at its most; null when it never stands for long.
  // While the camera goes, near and far things part as well, so there it says nothing.
  own: number | null
}

// ponytail: figures from two dozen shots whose cameras are known; to be weighed again on more films.
const STILL = 0.012 // widths of the picture a second, over half a second
const SEEN = 0.03 // widths of the picture all in all, before a viewer sees that the camera moved
const SLIGHT = 0.06 // under this, people close to the camera were taken for a move of it
const JOIN = 0.35 // seconds of rest within one movement
export function movesIn(steps: Step[], from: number, to: number): Moves {
  const every = steps.length > 1 ? (steps.at(-1)!.at - steps[0]!.at) / (steps.length - 1) : 0
  // Both pictures of a step are of this shot: one over a cut tells of no movement.
  const own = steps.filter((s) => s.at - every >= from - 1e-3 && s.at < to - 1e-3 && s.sure > 0.3)
  if (own.length < 3) return { moves: [], shake: 0, own: null }
  // How fast it goes, over half a second: of a growth, what it does at the edge of the picture.
  const near = Math.max(1, Math.round(0.25 / every))
  const speed = own.map((_, i) => {
    const part = own.slice(Math.max(0, i - near), i + near + 1)
    const sum = (of: (s: Step) => number): number => part.reduce((a, s) => a + of(s), 0) / (part.length * every)
    return [sum((s) => s.x), sum((s) => s.y), sum((s) => Math.log(s.larger) / 2)] as const
  })
  const runs: [number, number][] = []
  speed.forEach((v, i) => {
    if (Math.hypot(...v) < STILL) return
    const last = runs.at(-1)
    // It turns round: another movement.
    const turned = last && speed[last[1]]!.reduce((a, n, k) => a + n * v[k]!, 0) < 0
    if (last && !turned && own[i]!.at - own[last[1]]!.at <= JOIN + every) last[1] = i
    else runs.push([i, i])
  })
  const moves = runs.flatMap(([a, b]): Move[] => {
    const part = own.slice(a, b + 1)
    const [x, y, grown] = part.reduce(([p, q, r], s) => [p + s.x, q + s.y, r + Math.log(s.larger)], [0, 0, 0]) as [number, number, number]
    return Math.hypot(x, y, grown / 2) < SEEN ? [] : [{ from: Math.max(from, part[0]!.at - every), to: part.at(-1)!.at, x, y, larger: Math.exp(grown) }]
  })
  const left = own.reduce((a, s, i) => a + Math.hypot(s.x - speed[i]![0] * every, s.y - speed[i]![1] * every), 0)
  const stands = own.filter((s) => !moves.some((m) => s.at > m.from && s.at - every < m.to)).map((s) => s.own)
  stands.sort((a, b) => a - b)
  // Not the very most: a lamp that goes on is no movement.
  return { moves, shake: (100 * left) / (own.length * every), own: stands.length < 6 ? null : stands[Math.floor(0.9 * (stands.length - 1))]! }
}

export function movesWords({ moves, shake, own }: Moves): string {
  const said = moves.map(({ from, to, x, y, larger }) => {
    const parts = [
      ...(Math.abs(x) >= 0.02 ? [`the view goes ${x > 0 ? 'right' : 'left'} by ${Math.abs(x).toFixed(2)} of the picture's width`] : []),
      ...(Math.abs(y) >= 0.02 ? [`${y > 0 ? 'down' : 'up'} by ${Math.abs(y).toFixed(2)}`] : []),
      ...(Math.abs(larger - 1) >= 0.03 ? [`things get ${larger.toFixed(2)} times as large`] : []),
    ]
    return `${from.toFixed(1)}-${to.toFixed(1)} s ${parts.join(', ') || 'a little movement'}${Math.hypot(x, y, Math.log(larger) / 2) < SLIGHT ? ' (so little that it may be somebody moving instead: look)' : ''}`
  })
  const itself =
    own === null
      ? ''
      : own < 0.015
        ? `; ${said.length > 0 ? 'while the camera stands, ' : ''}hardly anything in the picture moves`
        : `; ${said.length > 0 ? 'while the camera stands, ' : ''}up to ${Math.round(100 * own)}% of what is seen moves by itself`
  return `${said.join('; ') || 'the camera stands still'}${shake > 4 ? '; it shakes as if carried' : ''}${itself}`
}
