import { z } from 'zod'
import type { Studio } from './studio.js'

// What the window answers to measureFrames: how much each picture of a clip differs from the one before it (`step`) and
// from the one before that (`over`), as the mean change of a small grey copy, 0 to 255, and the second it comes at.
const MeasuredSchema = z.array(z.object({ at: z.number(), step: z.number(), over: z.number() }))
export type Measured = z.infer<typeof MeasuredSchema>

// A cut changes the whole picture at once: far more than what moves around it does. Lamps going out change a small copy by
// up to 17, the real cuts of some fifty clips by more than 20.
const CUT = 20
const STILL = 0.02
const STILL_FRAMES = 6

export function unevenIn(frames: Measured): { cuts: number[]; flashes: number[]; still: [number, number][] } {
  const cuts: number[] = []
  const flashes: number[] = []
  const still: [number, number][] = []
  let run = 0
  frames.forEach(({ at, step }, i) => {
    const near = [...frames.slice(Math.max(0, i - 6), i), ...frames.slice(i + 1, i + 7)].map((f) => f.step).sort((a, b) => a - b)
    if (step > CUT && step > 4 * (near[near.length >> 1] ?? 0) + 2) {
      // Back to what it was a picture later: something flashed up between two pictures of one shot.
      if ((frames[i + 1]?.over ?? Infinity) < step / 3) flashes.push(at)
      else if (flashes.at(-1) === undefined || frames[i - 1]?.at !== flashes.at(-1)) cuts.push(at)
    }
    run = step < STILL ? run + 1 : 0
    if (run === STILL_FRAMES) still.push([frames[i - STILL_FRAMES]?.at ?? 0, at])
    else if (run > STILL_FRAMES) still.at(-1)![1] = at
  })
  return { cuts, flashes, still }
}

const said = (seconds: number[]): string => seconds.map((s) => s.toFixed(2)).join(', ')
// The same for whoever judges it, held against the seconds the white model cuts at.
export function measuredWords(frames: Measured, planned: number[] | null): string {
  const { cuts, flashes, still } = unevenIn(frames)
  const near = (all: number[], s: number): boolean => all.some((x) => Math.abs(x - s) <= 0.3)
  const more = planned ? cuts.filter((s) => !near(planned, s)) : []
  const none = planned ? planned.filter((s) => !near(cuts, s)) : []
  return [
    `Measured by the program, not guessed from pictures: ${cuts.length > 0 ? `it cuts at ${said(cuts)} s` : 'it has no cut'}${planned ? `, the white model ${planned.length > 0 ? `at ${said(planned)} s` : 'has none'}` : ''}.`,
    more.length > 0 && `Nothing asked for a cut at ${said(more)} s: look at what jumps there.`,
    none.length > 0 && `None was found near ${said(none)} s; between two pictures much alike one is not measured, so look whether the shot changes there.`,
    flashes.length > 0 && `Another picture flashes up for a moment at ${said(flashes)} s.`,
    still.length > 0 && `Nothing at all moves, as if it had stopped, from ${still.map(([a, b]) => `${a.toFixed(2)} to ${b.toFixed(2)}`).join(' s, from ')} s.`,
  ]
    .filter(Boolean)
    .join(' ')
}

// None when the window cannot read the file: whoever looks at it then has the pictures alone.
export const measuredIn = (root: string, studio: Studio, file: string, planned: number[] | null): Promise<string[]> =>
  studio.window({ kind: 'measureFrames', root, file }).then(
    (bytes) => [measuredWords(MeasuredSchema.parse(JSON.parse(Buffer.from(bytes).toString())), planned)],
    () => [],
  )
