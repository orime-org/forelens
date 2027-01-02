import { z } from 'zod'

// The stages of a film, in the order they are gone through. Each is judged by somebody new who took no part in it, by
// its own standard, before the next one builds on it. `work`: a row of the task table that none of the others looked at.
export const STAGES = ['script', 'look', 'shots', 'cast', 'white', 'words', 'sample', 'film', 'work'] as const
export type Stage = (typeof STAGES)[number]

// The plan and the white model are looked at once: the sample that comes after them is made in minutes and costs little,
// and shows the user more than another round of judging would. The words a clip is made from are what the model gets, so
// whatever is changed in them is looked at again; and a picture, voice or clip each time it is made.
const ONCE: readonly Stage[] = ['script', 'look', 'shots', 'white']
export const once = (stage: Stage): boolean => ONCE.includes(stage)

// How heavy a fault is.
export const WEIGHTS = ['severe', 'major', 'minor'] as const
export type Weight = (typeof WEIGHTS)[number]
// Whether a fault keeps the work from going on. Up to the sample only `severe` does, and the rest goes to the user with
// the sample; the full size of a clip and the film as a whole (`strict`) wait for `major` too.
export const holdsBack = (stage: Stage, weight: Weight, strict = stage === 'film'): boolean => weight === 'severe' || (strict && weight === 'major')

// A thing turned down this often is not sent back once more: the user is asked.
export const ROUNDS = 3

// Who looks at what is theirs besides the actors, as the `by` of a review: the one who has the places, things and sounds,
// and the director.
export const THINGS = '@things'
export const DIRECTOR = '@director'
// The ending of the words that say who looked.
export const byKey = (by: string): '' | '.things' | '.director' => (by === THINGS ? '.things' : by === DIRECTOR ? '.director' : '')

// How a clip that came back stands: still being looked at, or with something severe in it. One that passed has none.
export interface ClipState {
  file: string
  state: 'judging' | 'wrong'
}

// How an actor would have a shot of theirs filmed, though nothing is wrong with it as it is. It holds nothing up: the
// director takes it or not, and says why.
const ProposalSchema = z.object({ id: z.string(), what: z.string(), taken: z.boolean().optional(), why: z.string().optional() })
export type Proposal = z.infer<typeof ProposalSchema>

const RoundSchema = z.object({ at: z.string(), severe: z.number(), major: z.number(), minor: z.number() })
export const ReviewRecordSchema = z.object({
  stage: z.enum(STAGES),
  // What was judged, such as a scene or a person; empty for the whole film.
  title: z.string(),
  // Who looked at what is their own: the character whose actor did, or THINGS or DIRECTOR; left out when it was judged by
  // somebody with no part in it.
  by: z.string().optional(),
  history: z.array(RoundSchema),
  // What is still to be mended or was let go, as the judge put it.
  left: z.array(
    z.object({
      weight: z.enum(WEIGHTS),
      mend: z.string(),
      accepted: z.boolean().default(false),
      // The one who made it does not agree, and what somebody new found who read their reason.
      disputed: z.object({ why: z.string(), found: z.string() }).optional(),
    }),
  ),
  // What is no fault after all: the reason of the one who made it held.
  settled: z.array(z.object({ what: z.string(), why: z.string(), found: z.string() })).default([]),
  // How often it was turned down since it last went on.
  rounds: z.number(),
  proposals: z.array(ProposalSchema).default([]),
})
export type ReviewRecord = z.infer<typeof ReviewRecordSchema>
export const heldBackBy = (r: Pick<ReviewRecord, 'stage' | 'left'>, strict?: boolean): ReviewRecord['left'] =>
  r.left.filter((x) => !x.accepted && holdsBack(r.stage, x.weight, strict))
