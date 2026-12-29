import { z } from 'zod'

// What the window answers to measureFrames: how much each picture of a clip differs from the one before it (`step`) and
// from the one before that (`over`), as the mean change of a small grey copy, 0 to 255, and the second it comes at.
export const MeasuredSchema = z.array(z.object({ at: z.number(), step: z.number(), over: z.number() }))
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

// The cuts of a clip that is known to have so many: a lamp going out can change the whole picture at once as well, but
// less than another view does.
export const cutsAmong = (frames: Measured, count: number): number[] => {
  const step = (at: number): number => frames.find((f) => f.at === at)!.step
  return unevenIn(frames)
    .cuts.sort((a, b) => step(b) - step(a))
    .slice(0, count)
    .sort((a, b) => a - b)
}

// The second of a preview that belongs to a second of its finished video. A finished video may have been cut anew, with
// a shot longer or shorter than planned: with as many cuts in both, each shot of the preview takes as long as that of
// the video. Otherwise both run by the same clock, as on the stage, and the shorter one stands on its last picture.
export interface Shots {
  seconds: number
  // The seconds it cuts at.
  cuts: number[]
}
export function secondBeside(at: number, film: Shots, preview: Shots): number {
  if (film.cuts.length !== preview.cuts.length) return Math.min(at, preview.seconds)
  const [of, to] = [film, preview].map(({ cuts, seconds }) => [0, ...cuts, seconds]) as [number[], number[]]
  const shot = Math.max(0, film.cuts.filter((c) => c <= at + 1e-3).length)
  const part = Math.min(1, Math.max(0, (at - of[shot]!) / (of[shot + 1]! - of[shot]!)))
  return to[shot]! + part * (to[shot + 1]! - to[shot]!)
}
