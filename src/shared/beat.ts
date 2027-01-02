import { z } from 'zod'

// Whether a film cuts by the beat under it.

// `clear`: how much of its strokes comes back beat after beat, 1 for all, 0 for no more than after any other time. `at`: every beat, in
// seconds of the film.
export const BeatSchema = z.object({ perMinute: z.number(), clear: z.number(), at: z.array(z.number()) })
export type Beat = z.infer<typeof BeatSchema>

// Speech, rain, noise, scattered knocks and music under loud speech came to 0.15 at most, music people would tap to, to
// 0.19 or more.
const CLEAR = 0.17
// As far off as a cut may be and still be felt on the beat.
const ON = 0.08
const FEWEST = 5

// `chance`: the share of cuts that fall on a beat wherever they are put.
export type OnBeat = { kind: 'unclear' } | { kind: 'few' | 'on' | 'off'; cuts: number; on: number; chance: number; perMinute: number }

// It cuts by the beat when so many cuts fall on one as chance would bring about once in a hundred films at most.
export function onBeat(cuts: number[], beat: Beat | null): OnBeat {
  if (!beat || beat.clear < CLEAR || beat.at.length < 4) return { kind: 'unclear' }
  const within = cuts.filter((c) => c > beat.at[0]! - ON && c < beat.at.at(-1)! + ON)
  const on = within.filter((c) => beat.at.some((b) => Math.abs(b - c) <= ON)).length
  const chance = Math.min(0.99, (2 * ON * beat.perMinute) / 60)
  // So many of them by chance, and then those with more.
  let [one, luck] = [(1 - chance) ** within.length, 0]
  for (let k = 0; k <= within.length; k++) {
    if (k >= on) luck += one
    one *= ((within.length - k) / (k + 1)) * (chance / (1 - chance))
  }
  return { kind: within.length < FEWEST ? 'few' : luck < 0.01 ? 'on' : 'off', cuts: within.length, on, chance, perMinute: beat.perMinute }
}

export function beatWords(found: OnBeat): string {
  if (found.kind === 'unclear') return 'Its sound has no beat clear enough to measure its cuts by: listen for what they go by, a word, a noise or a movement.'
  const figures = `${found.on} of ${found.cuts} cuts fall on a beat, at about ${found.perMinute.toFixed(0)} a minute, where ${(100 * found.chance).toFixed(0)}% would by chance`
  return {
    few: `There is a regular beat in its sound, but too few cuts to say whether they go by it (${figures}).`,
    on: `It cuts on the beat: ${figures}.`,
    off: `There is a regular beat in its sound, and the cuts do not go by it: ${figures}. Listen whether that is so, since a beat can be taken for half as fast again.`,
  }[found.kind]
}
