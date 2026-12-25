import { z } from 'zod'

// Who made something does not see what they left out, so every step of a film is judged by somebody new before the next
// one builds on it: the plan, the white model, the words a model is given, and what comes back. The program lists the
// questions, so that none is passed over; the judge has to answer every one of them.

// A judge is given only what is here: the instructions, the question and the one tool to answer with, and ends when
// they are through.
export type Judge = (instructions: string, message: string, answer: { schema: z.ZodType; take: (raw: unknown) => string }, signal?: AbortSignal) => Promise<void>

const VerdictSchema = z.object({ found: z.string(), holds: z.boolean(), mend: z.string().optional(), words: z.array(z.string()).optional(), goesOn: z.boolean().optional() })
export type Verdict = z.infer<typeof VerdictSchema>
// `verdicts` by the key of what was judged; `goesOn`: it does not hold, and the work went on with it. `rounds`: how
// often the whole was turned down since it last went on.
export const KeptSchema = z.object({ verdicts: z.record(z.string(), VerdictSchema), rounds: z.number().catch(0) })
export type Kept = z.infer<typeof KeptSchema>

export interface Question {
  // What is judged, as it is now: with the same key it needs no second judgement once it holds.
  key: string
  text: string
}

// Two who only write to each other can go on for ever, each answer opening something else, so what is still open the
// third time goes on, named to the user.
export const ROUNDS = 3

const AnswerSchema = z.object({
  verdicts: z.array(
    z.object({
      n: z.number().int().positive().describe('The number of the question'),
      found: z.string().min(1).describe('What you found, in a few words: the cause, what settles it, or what is seen'),
      words: z.array(z.string().min(1)).optional().describe('When you judge words: the pieces of them that settle it, exactly as they stand there'),
      holds: z.boolean(),
      mend: z.string().optional().describe('For one that does not hold: what is wrong or left open, where, and the smallest change that settles it'),
    }),
  ),
})

export interface Judging {
  questions: Question[]
  known: Kept
  keep(kept: Kept, whole: boolean): void
  instructions: string
  // What the judge reads, given the questions still to be answered.
  message(open: (Question & { n: number })[]): Promise<string> | string
  judge: Judge
  signal?: AbortSignal | undefined
  // The words that are judged: what a piece of them settled stays settled as long as the piece is still in them.
  words?: string
  // Whether something can go on with a question open after three rounds; what could never happen cannot.
  capped: boolean
}

const plain = (words: string): string => words.replace(/\s+/g, ' ').trim()

// Has every question judged that is still open. `open`: what keeps it from going on; `left`: what goes on as it is.
export async function judgeOpen({ questions, known, keep, instructions, message, judge, signal, words, capped }: Judging): Promise<{ verdicts: Map<string, Verdict>; open: (Question & Verdict & { n: number })[]; left: (Question & Verdict & { n: number })[] }> {
  const given = words === undefined ? null : plain(words)
  const stands = (v: Verdict | undefined): boolean => !!v?.holds && (given === null || !!v.words?.every((w) => given.includes(plain(w))))
  const numbered = questions.map((q, i) => ({ ...q, n: i + 1 }))
  const verdicts = new Map<string, Verdict>()
  for (const q of numbered) {
    const before = known.verdicts[q.key]
    if (before && (stands(before) || (capped && before.goesOn))) verdicts.set(q.key, before)
  }
  const asked = numbered.filter((q) => !verdicts.has(q.key))
  const missing = (): number[] => asked.filter((q) => !verdicts.has(q.key)).map((q) => q.n)
  const save = (rounds: number): void => keep({ verdicts: Object.fromEntries(verdicts), rounds }, missing().length === 0)
  if (asked.length > 0) {
    const text = await message(asked)
    try {
      await judge(instructions, text, {
        schema: AnswerSchema,
        take: (raw) => {
          for (const { n, ...verdict } of AnswerSchema.parse(raw).verdicts) {
            const q = asked.find((x) => x.n === n)
            if (!q) throw new Error(`there is no question ${n} to answer`)
            if (!verdict.holds && !verdict.mend?.trim()) throw new Error(`${n} does not hold: say in mend what is wrong and what would settle it`)
            const strange = given === null ? undefined : verdict.words?.find((w) => !given.includes(plain(w)))
            if (strange) throw new Error(`"${strange}", given for ${n}, does not stand in the words like this: copy the piece exactly`)
            verdicts.set(q.key, verdict)
          }
          return missing().length > 0 ? `Not judged yet: ${missing().join(', ')}.` : 'Everything is judged. End now.'
        },
      }, signal)
    } finally {
      save(known.rounds)
    }
    if (missing().length > 0) throw new Error(`the review ended with ${missing().length} of ${questions.length} questions not judged. Call the same tool again; what was judged is kept.`)
  }
  const not = numbered.flatMap((q) => (verdicts.get(q.key)!.holds ? [] : [{ ...q, ...verdicts.get(q.key)! }]))
  const open = not.filter((q) => !q.goesOn)
  const over = capped && known.rounds + 1 >= ROUNDS
  if (over) for (const q of open) verdicts.set(q.key, { ...verdicts.get(q.key)!, goesOn: true })
  save(open.length === 0 || over ? 0 : known.rounds + 1)
  return { verdicts, open: over ? [] : open, left: over ? not : not.filter((q) => q.goesOn) }
}
