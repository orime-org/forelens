import { gunzipSync, gzipSync } from 'node:zlib'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'

// What is known of a shot drawn by a page besides its video: a mark for every picture of its last rendering, so that a
// change to one moment of it can be shown to have touched no other, and how long its words can be read.
const DrawnSchema = z.object({ size: z.string(), marks: z.array(z.string()) })
export type Drawn = z.infer<typeof DrawnSchema>

const drawnFile = (root: string, video: string): string => join(root, '.forelens/drawn', `${video}.json.gz`)

// The last rendering; null when there is none, or its video is gone.
export function drawnBefore(root: string, video: string): Drawn | null {
  if (!existsSync(join(root, video)) || !existsSync(drawnFile(root, video))) return null
  return DrawnSchema.safeParse(JSON.parse(gunzipSync(readFileSync(drawnFile(root, video))).toString())).data ?? null
}

export function keepDrawn(root: string, video: string, drawn: Drawn): void {
  mkdirSync(dirname(drawnFile(root, video)), { recursive: true })
  writeFileSync(drawnFile(root, video), gzipSync(JSON.stringify(drawn)))
}

// The mark of a picture: the mean colour of each little square of it. Drawn again after ForeLens was started anew, the
// same page comes out up to one level of 255 off at a few points, which nobody sees and no square shows; another letter
// moves the mean of its square by far more.
const SQUARE = 20
export function markOf(bitmap: Uint8Array, { width, height }: { width: number; height: number }): Uint8Array {
  const mark: number[] = []
  for (let top = 0; top < height; top += SQUARE)
    for (let left = 0; left < width; left += SQUARE) {
      const [bottom, right] = [Math.min(top + SQUARE, height), Math.min(left + SQUARE, width)]
      const sum = [0, 0, 0]
      for (let y = top; y < bottom; y++)
        for (let x = left, i = (y * width + left) * 4; x < right; x++, i += 4) {
          sum[0]! += bitmap[i]!
          sum[1]! += bitmap[i + 1]!
          sum[2]! += bitmap[i + 2]!
        }
      mark.push(...sum.map((s) => Math.round(s / ((bottom - top) * (right - left)))))
    }
  return Uint8Array.from(mark)
}
export const samePicture = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) <= 1)

// Several instants of one picture laid into one as film does it: by their light, not by their numbers, or what is bright
// and fast comes out grey.
const LIGHT = Uint16Array.from({ length: 256 }, (_, v) => Math.round(65535 * (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)))
const SHOWN = Uint8Array.from({ length: 65536 }, (_, i) =>
  Math.round(255 * (i / 65535 <= 0.0031308 ? (i / 65535) * 12.92 : 1.055 * (i / 65535) ** (1 / 2.4) - 0.055)),
)
export function laidTogether(bitmaps: Iterable<Uint8Array>): Uint8Array {
  let sum = new Uint32Array()
  let count = 0
  for (const b of bitmaps) {
    if (count++ === 0) sum = new Uint32Array(b.length)
    for (let i = 0; i < b.length; i++) sum[i]! += LIGHT[b[i]!]!
  }
  return Uint8Array.from(sum, (v) => SHOWN[Math.round(v / count)]!)
}

export const drawn = (marks: Uint8Array[], size: { width: number; height: number }): Drawn => ({
  size: `${size.width}x${size.height}`,
  marks: marks.map((m) => Buffer.from(m).toString('base64')),
})

// The frames that are another picture than in the last rendering; null when the two cannot be held together.
export const framesChanged = (before: Drawn, now: Drawn): number[] | null =>
  before.size !== now.size || before.marks.length !== now.marks.length
    ? null
    : now.marks.flatMap((m, i) => (samePicture(Buffer.from(m, 'base64'), Buffer.from(before.marks[i]!, 'base64')) ? [] : [i]))

// Frames as stretches of seconds: "1.00-1.46, 3.00-3.04".
export function stretches(frames: number[], fps: number): string {
  const runs: [number, number][] = []
  for (const f of frames) {
    const last = runs.at(-1)
    if (last && f === last[1] + 1) last[1] = f
    else runs.push([f, f])
  }
  return runs.map(([a, b]) => `${(a / fps).toFixed(2)}-${((b + 1) / fps).toFixed(2)}`).join(', ')
}

// Seconds words need on the screen to be found and read once by somebody who does not hear them spoken.
const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu
export function secondsToRead(text: string): number {
  const dense = text.match(CJK)?.length ?? 0
  const others = text.replace(CJK, '').replace(/\s/g, '').length
  return Math.max(1.5, 0.8 + dense / 7 + others / 20)
}

// Words that are gone too soon, from how many frames each stood there. What is there for a blink only is a step of
// something typed or counted up, whose last words stay.
export const goneTooSoon = (texts: { text: string; frames: number }[], fps: number): string[] =>
  texts
    .filter(({ text, frames }) => text.length > 1 && frames / fps >= 0.25 && frames / fps < secondsToRead(text) - 0.05)
    .map(({ text, frames }) => `"${text.length > 60 ? `${text.slice(0, 60)}…` : text}" ${(frames / fps).toFixed(1)} s of ${secondsToRead(text).toFixed(1)}`)

// How many squares round a spot have to be the same before and after it: about the size of a letter in a title.
const ROUND = 4
// Frames with a spot unlike the picture before and the one after, while those two agree there and all round it:
// something blinked. The spot is still on both sides of it, which a figure that counts is not. Where a thing goes by, its surroundings differ between the two; where one goes by in leaps, the
// frames next to it have such a spot too.
export function blinks(marks: Uint8Array[], width: number): number[] {
  const across = Math.ceil(width / SQUARE)
  const far = (a: Uint8Array, b: Uint8Array, square: number, by: number): boolean =>
    [0, 1, 2].some((c) => Math.abs((a[square * 3 + c] ?? 0) - (b[square * 3 + c] ?? 0)) > by)
  const odd = marks.map((m, i) => {
    const [before, after] = [marks[i - 1], marks[i + 1]]
    if (!before || !after) return false
    return Array.from({ length: m.length / 3 }, (_, s) => s).some((s) => {
      if (!far(m, before, s, 24) || !far(m, after, s, 24)) return false
      if (far(marks[i - 2] ?? before, before, s, 6) || far(marks[i + 2] ?? after, after, s, 6)) return false
      for (let down = -ROUND; down <= ROUND; down++)
        for (let right = -ROUND; right <= ROUND; right++) {
          const [n, column] = [s + down * across + right, (s % across) + right]
          if (n >= 0 && column >= 0 && column < across && far(before, after, n, 6)) return false
        }
      return true
    })
  })
  return odd.flatMap((is, i) => (is && !odd[i - 1] && !odd[i + 1] ? [i] : []))
}

export const blinksInWords = (frames: number[], fps: number): string =>
  frames.length === 0
    ? ''
    : `\nFor one frame only the picture is another at ${frames
        .slice(0, 10)
        .map((f) => (f / fps).toFixed(2))
        .join(', ')} s, and then as before: look at that frame between its two neighbours. It is a fault, unless a flash is meant.`

// Frames to be looked at one right after another: where the picture changes most, and where something blinked.
export function closely(marks: Uint8Array[], width: number): number[] {
  const change = marks.map((m, i) => (i === 0 ? 0 : m.reduce((sum, v, k) => sum + Math.abs(v - marks[i - 1]![k]!), 0)))
  const around = [change.indexOf(Math.max(...change)), ...blinks(marks, width).slice(0, 2)].flatMap((i) => [i - 1, i, i + 1])
  return [...new Set(around)].filter((i) => i >= 0 && i < marks.length).sort((a, b) => a - b)
}

// Words that run into others, out of the picture or too near its edge, or are too small, longer than it takes to come in
// or go. `seen` is from how many pictures on it counts.
export const wordsInTheWay = (clashes: { text: string; frames: number }[], seen: number): string => {
  const found = clashes.filter(({ frames }) => frames >= seen).map(({ text }) => text)
  const more = found.length > 10 ? `; and ${found.length - 10} more` : ''
  return found.length > 0
    ? `\nWords that are hard to read: ${found.slice(0, 10).join('; ')}${more}. Give each its own room and size, unless it is meant so, as small print on a drawn screen is.`
    : ''
}
