import { z } from 'zod'

// The stages of a film, in the order they are gone through. Each is judged by somebody new who took no part in it, by
// its own standard, before the next one builds on it.
export const STAGES = ['script', 'look', 'shots', 'cast', 'white', 'words', 'sample', 'film'] as const
export type Stage = (typeof STAGES)[number]

// How heavy a fault is. `severe` and `major` go back to whoever made it and are judged again; `minor` is noted, and the
// work goes on.
export const WEIGHTS = ['severe', 'major', 'minor'] as const
export type Weight = (typeof WEIGHTS)[number]

// A thing turned down this often is not sent back once more: the user is asked.
export const ROUNDS = 3

const RoundSchema = z.object({ at: z.string(), severe: z.number(), major: z.number(), minor: z.number() })
export const ReviewRecordSchema = z.object({
  stage: z.enum(STAGES),
  // What was judged, such as a scene or a person; empty for the whole film.
  title: z.string(),
  history: z.array(RoundSchema),
  // What is still to be mended or was let go, as the judge put it.
  left: z.array(z.object({ weight: z.enum(WEIGHTS), mend: z.string(), accepted: z.boolean().default(false) })),
  // How often it was turned down since it last went on.
  rounds: z.number(),
})
export type ReviewRecord = z.infer<typeof ReviewRecordSchema>
export const blocksIn = (r: Pick<ReviewRecord, 'left'>): number => r.left.filter((x) => x.weight !== 'minor' && !x.accepted).length
