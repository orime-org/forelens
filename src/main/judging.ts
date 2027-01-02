import { createHash } from 'node:crypto'
import { z } from 'zod'
import { holdsBack, once, ReviewRecordSchema, ROUNDS, WEIGHTS, type Proposal, type Stage } from '../shared/review.js'

// Who made something does not see what they left out, so every stage of a film is judged by somebody new before the next
// one builds on it: the script, the look, the shots, the white model, the words a model is given, and what comes back.
// The program lists the questions, so that none is passed over; the judge has to answer every one of them.

// A judge is given only what is here: the instructions, the question and the one tool to answer with, and ends when
// they are through. `user` asks the user what is to be done with what is still wrong after three rounds, and after the
// director has given another way; a job in the background has no chat to ask in, and leaves it out.
export interface Judge {
  (instructions: string, message: string, answer: { schema: z.ZodType; take: (raw: unknown) => string }, signal?: AbortSignal): Promise<void>
  user?: (about: Stuck & { advice?: string | undefined }, signal?: AbortSignal) => Promise<Decision>
  // The director is asked before the user; left out where the director made it. `tried`: the way they gave before.
  director?: (about: Stuck & { tried?: string | undefined }, signal?: AbortSignal) => Promise<{ way?: string | undefined; advice: string } | null>
}
interface Stuck {
  stage: Stage
  title: string
  left: Fault[]
  given: string
}
// `goOn`: as it is; `said`: the user's own words, empty when they only want it mended further;
// `keeps`: which of the faults, by their place in `left`, they take as they are while the others are mended.
export interface Decision {
  goOn: boolean
  said: string
  keeps?: number[]
}

const VerdictSchema = z.object({
  found: z.string(),
  holds: z.boolean(),
  weight: z.enum(WEIGHTS).optional(),
  noticed: z.string().optional(),
  mend: z.string().optional(),
  words: z.array(z.string()).optional(),
  accepted: z.boolean().optional(),
})
export type Verdict = z.infer<typeof VerdictSchema>
// `verdicts` by the key of what was judged; `accepted`: the user lets it go on as it is.
export const KeptSchema = ReviewRecordSchema.extend({
  stage: ReviewRecordSchema.shape.stage.catch('shots'),
  title: z.string().catch(''),
  history: ReviewRecordSchema.shape.history.catch([]),
  left: ReviewRecordSchema.shape.left.catch([]),
  settled: ReviewRecordSchema.shape.settled.catch([]),
  proposals: ReviewRecordSchema.shape.proposals.catch([]),
  rounds: z.number().catch(0),
  // These rounds were those of a scene's first clip.
  first: z.boolean().optional().catch(undefined),
  verdicts: z.record(z.string(), VerdictSchema),
  // The places that were looked at, for the stages that are looked at once.
  seen: z.array(z.string()).catch([]),
  // The other way the director gave after that round, until the user has decided or it is right.
  directed: z.object({ at: z.number(), way: z.string() }).optional().catch(undefined),
  // What the user takes as it is, in words: it holds nothing back, however the work is changed around it.
  taken: z.array(z.string()).catch([]),
})
export type Kept = z.infer<typeof KeptSchema>
export const unjudged = (stage: Stage, title: string): Kept => ({
  stage,
  title,
  history: [],
  left: [],
  settled: [],
  rounds: 0,
  proposals: [],
  verdicts: {},
  seen: [],
  taken: [],
})

export interface Question {
  // What is judged, as it is now: with the same key it needs no second judgement once it holds.
  key: string
  text: string
  // The place that is asked about, whatever stands there now; left out, the text of the question.
  place?: string
}
export type Fault = Question & Verdict

export const weights = (
  stage: Stage,
): string => `- severe: it could never happen in the real world, or nobody would ever do it so: a body whose parts go against each other, a hand, a thing or a person that passes through something, hangs in the air, moves by itself or is suddenly elsewhere, light that goes although its lamp is on or stays when it is out, a thing larger than the one it lies in, goes into or came out of, something that has happened before a cut and happens again after it, snow without a track behind somebody who is seen walking through it. Whoever watches knows this from their own life, so it is severe wherever it can be seen, however short or small, and never put down as a matter of acting or of a detail. Or ${once(stage) || stage === 'words' ? 'two things that are said or shown contradict each other, so that nobody could make a film that follows both' : 'somebody watching the film could no longer follow what happens or tell who is who'}.
- major: somebody who knows the story and its shots, but has read no prompt and seen no list, watches it once at its own speed and would say by themselves that something is wrong: a person who should not be there, a line in the wrong shot, an action or a feeling that is missing, a camera so much nearer, further or to the side than its white model that it is another picture.
- minor: it shows only on a stopped picture, against a stopwatch, or word by word against what was asked, however exactly that was asked for: a hand that lets go a beat late, a thing a little to the side, a light a little warmer, a small sound that cannot be made out.`

const weighing = (stage: Stage): string => `For everything that does not hold, say how heavy it is:
${weights(stage)}
Each "mend" is read by itself: never point to another one by its number. For severe and major say in "noticed" what that person would say, in one plain sentence without seconds or measures. It says what is wrong about it, not what happens: "he speaks while he still takes a step" and "the bell moves with the door" happen every day, and only the list wanted them otherwise. When that person would not mind it, or you cannot write that sentence, it is minor. Of words that are judged before anything is made from them, it is what they would say of the film made by somebody who knows the trade, wants the story to come out and takes the words as they most naturally read. What such a person would get right although the words leave it open, or could be read otherwise by somebody set on it, is minor: the white model and the next judge still see to it. Severe is what goes wrong by following the words: they contradict each other or the story, or ask for what cannot be done. Major is what they leave out and nobody could know, such as which way somebody goes or turns, what they feel, or what they say.
Go through every question to its end and name in "mend" everything in it that does not hold, not only the first thing you see: ${once(stage) ? 'nobody looks at it a second time before the sample' : 'what is left out comes to light a round later, when everybody waits again'}. The weight and "noticed" are those of the heaviest.
One fault is named once, at the question it belongs to most. A question where nothing else is wrong holds; say in found where the fault stands.
${once(stage) ? 'Severe goes back to whoever made it. Everything else is noted and the work goes on: a cheap sample is made next, and the user sees it together with what you noted' : stage === 'film' ? 'Severe and major go back to whoever made it and are judged again; minor is noted' : 'Severe goes back to whoever made it and is judged again. Major is shown to the user with the sample, and has to be mended before the clip is made in its full size; minor is noted'}. When you waver between two, take the lighter, but not about what could never happen. No fault at all, so it holds: a detail nobody asked for, and whatever is a matter of taste.
The user reads "noticed" and "mend": write them in the language the film is written in, in plain words.`

// One judge calls severe what the next one lets pass, so what would hold the work back is looked at by a second one, who
// tries to prove the first one wrong.
const doubting = (
  stage: Stage,
  instructions: string,
  several: boolean,
): string => `You judge whether faults that somebody else found are as heavy as they say. Each of them holds the work back until it is mended and costs everybody another round. For each one try to prove them wrong: open the files again, read the words again, and ask what a viewer would really see or hear in the finished film.

How heavy a fault is:
${weights(stage)}

It keeps its weight when both are so: the fault is there, shown by the files or the words themselves, and it is of a kind that comes out where somebody watching once would see it: something impossible, somebody or something else, another place, another framing than the white model, a jump at a cut, a story that cannot be followed. What the rules below name as severe is severe when it is there; that the words say otherwise, or that the white model is given too, does not take it away. It is minor, however true, when it is a detail nobody would notice, a moment that differs by a part of a second, a hand hidden or not for a moment, a place that is off by less than a step, a word that could be tighter. Where one fault holds several, judge the heaviest and say in found which it is and why. What the laws of bodies and things do not allow is never made lighter: either it is not there, or it is severe. All may keep their weight, or none.${
  several
    ? `

${PANEL} people judged it, each alone, and below is what each of them found. What more than one of them found is there, unless the files plainly show that it is not; that several saw it says nothing of how heavy it is, since everybody can see the same small thing. What only one found is as often what the others overlooked as it is a mistake: open the files at that very place, and let it fall for what you see there, never because the others are silent. Under one number there can be the same fault in other words, or several: name in "noticed" and "mend" each that is there, once. Where the same fault stands under two numbers, keep it at the one it belongs to most, and let the other hold when nothing else is wrong there.`
    : ''
}

Answer with the judge tool, a verdict for every number you are given, and find nothing new: "holds" is true only when the fault is not there at all; otherwise give the weight it has, with "noticed" and "mend" in the language they are written in. When all are judged, end with one sentence.

The rules the other reviewer went by:

${instructions}`

// What is made and can be seen or heard is judged by several, each alone, since each of them overlooks something else.
// What comes before it is judged by one: the sample is to be there soon, and it shows more than another look at words.
export const PANEL = 3
// The same model asked the same way finds the same faults three times over, so each has a way of looking of their own;
// every one of them still answers all that is asked.
const WAYS = [
  'Others judge it too, each in their own way. Yours is the list: go through the questions one after the other, and hold what you see and what is heard against the words, the plan and everything it was made from.',
  'Others judge it too, each in their own way. Yours is that of the audience. Before you read what was asked for, go through everything there is to see and hear from its beginning to its end as somebody who knows nothing of it, and write down all that made you stop: what looks odd, what you did not understand, what is ugly or false, what you felt and where you felt nothing. Only then read the rest, and put each of these to the question it belongs to. What you noticed by yourself others will notice too: never let it go because the words or the plan allow it.',
  'Others judge it too, each in their own way. Yours is to measure and to follow. Take every person, hand and thing one at a time through all there is to see. How large is it beside what it touches, lies in or comes out of, in every picture where both are seen: say it as a ratio, and hold the ratios against each other, against the sizes that are given and against what the thing is in life; what fits into something cannot be larger than it. Where is it, which way does it face, in whose hand, in what state, and how did it get from there to where the next picture has it? Whatever changes without somebody changing it is a fault, and a wrong size that can be seen is one too.',
]

export const AnswerSchema = z.object({
  verdicts: z.array(
    z.object({
      n: z.number().int().positive().describe('The number of the question'),
      found: z.string().min(1).describe('What you found, in a few words: the cause, what settles it, or what is seen'),
      words: z.array(z.string().min(1)).optional().describe('When you judge words: the pieces of them that settle it, exactly as they stand there'),
      holds: z.boolean(),
      weight: z.enum(WEIGHTS).optional().describe('For one that does not hold: how heavy the fault is'),
      noticed: z.string().optional().describe('For a severe or major one: what somebody watching once would say is wrong'),
      mend: z
        .string()
        .optional()
        .describe('For one that does not hold: everything in it that is wrong or left open, where, and for each the smallest change that settles it'),
    }),
  ),
})

// An actor who looks at how they are filmed may also say what would serve them better.
const PROPOSALS = 2
const OwnAnswerSchema = AnswerSchema.extend({
  proposals: z
    .array(z.string().trim().min(1))
    .max(PROPOSALS)
    .optional()
    .describe(
      `How a shot you are in could be filmed so that more comes across of what you play, though nothing is wrong with it as it is: at most the ${PROPOSALS} that would do most, none when it serves you as it is. Each by itself, in plain words and in the language the film is written in: which shot, where the camera would stand or how it would move instead, and what of you is then seen that is lost now`,
    ),
})
export const proposalLines = (proposals: Proposal[]): string => proposals.map((p) => `- [${p.id}] ${p.what}`).join('\n')

export interface Judging {
  questions: Question[]
  known: Kept
  keep(kept: Kept, whole: boolean): void
  instructions: string
  // What the judge reads, given the questions still to be answered.
  message(open: (Question & { n: number })[]): Promise<string> | string
  judge: Judge
  signal?: AbortSignal | undefined
  // An actor looks at themself: the user is never asked, and after the last round the director decides. `proposes`: they
  // look at how they are filmed, and may say what would serve them better.
  own?: { proposes: boolean } | undefined
  // It is made, to be seen or heard: several look at it, each alone, and one more at what they found.
  panel?: boolean | undefined
  // The words that are judged: what a piece of them settled stays settled as long as the piece is still in them.
  words?: string
}

export const plain = (words: string): string => words.replace(/\s+/g, ' ').trim()

// Whether nobody has to be called: every question is answered, or is not looked at twice.
export const allSettled = (questions: Question[], known: Kept): boolean => unanswered(questions, known, null).length === 0
const blocking = (known: Kept, v: Verdict): boolean => !v.holds && !v.accepted && holdsBack(known.stage, v.weight ?? 'major')
// Looked at once: what was changed since goes on without a second look. What was held back and comes again as it was is
// disputed, and looked at again. `given`: the words that are judged, when it is words.
const place = (q: Question): string => q.place ?? q.text
const standing = (known: Kept, v: Verdict, given: string | null): boolean =>
  !blocking(known, v) && (given === null || !!v.words?.every((w) => given.includes(plain(w))))
function unanswered<Q extends Question>(questions: Q[], known: Kept, given: string | null): Q[] {
  const again = (v: Verdict | undefined): boolean => !!v && blocking(known, v) && (given === null || v.words?.[0] === given)
  const passed = (q: Question): boolean => once(known.stage) && known.seen.includes(place(q)) && !again(known.verdicts[q.key])
  return questions.filter((q) => !(known.verdicts[q.key] && standing(known, known.verdicts[q.key]!, given)) && !passed(q))
}

// What is still wrong after the last round: another way from the director, once, and then what the user decides.
export async function afterRounds(judge: Judge, about: Stuck, tried: string | undefined, signal?: AbortSignal): Promise<{ way: string } | Decision> {
  const said = await judge.director?.({ ...about, tried }, signal).catch((error: unknown) => {
    // Without the director the user is asked all the same.
    if (signal?.aborted) throw error
    return null
  })
  if (said?.way && !tried) return { way: said.way }
  return judge.user!({ ...about, advice: said?.advice }, signal)
}
export const byDirector = (way: string): string =>
  `After ${ROUNDS} rounds the director was asked, and says how it is to be made instead: "${way}". Do that; when it is still wrong then, the user decides.`

// Has every question judged that is still open. `open`: what keeps it from going on, and `note` what is to be done about
// it besides mending; `left`: what goes on as it is, being small or let go by the user.
export async function judgeOpen({ questions, known, keep, instructions, message, judge, signal, own, panel, words }: Judging): Promise<{
  verdicts: Map<string, Verdict>
  open: (Fault & { n: number })[]
  left: (Fault & { n: number })[]
  note: string
  proposed: Proposal[]
}> {
  const askUser = own ? undefined : judge.user
  const blocks = (v: Verdict): boolean => blocking(known, v)
  const given = words === undefined ? null : plain(words)
  const numbered = questions.map((q, i) => ({ ...q, n: i + 1 }))
  const verdicts = new Map<string, Verdict>()
  const pieces = new Map<string, string[] | undefined>()
  for (const q of numbered) {
    const before = known.verdicts[q.key]
    if (before && standing(known, before, given)) verdicts.set(q.key, before)
  }
  const asked = unanswered(numbered, known, given)
  const proposed: Proposal[] = []
  // A place counts as looked at once everything asked about it is answered.
  const seen = (): string[] => {
    const waiting = new Set(asked.filter((q) => !verdicts.has(q.key)).map(place))
    return [...new Set([...known.seen, ...numbered.map(place).filter((p) => !waiting.has(p))])]
  }
  const missing = (): number[] => asked.filter((q) => !verdicts.has(q.key)).map((q) => q.n)
  const not = (): (Fault & { n: number })[] => numbered.flatMap((q) => (verdicts.get(q.key)?.holds === false ? [{ ...q, ...verdicts.get(q.key)! }] : []))
  let { history, rounds, taken } = known
  let directed = rounds >= ROUNDS ? known.directed : undefined
  const save = (): void =>
    keep(
      {
        stage: known.stage,
        title: known.title,
        history,
        rounds,
        left: not().map((q) => ({
          weight: q.weight ?? 'major',
          mend: [q.noticed, q.mend ?? q.found].filter(Boolean).join(' '),
          accepted: q.accepted ?? false,
        })),
        verdicts: Object.fromEntries(verdicts),
        seen: seen(),
        taken,
        settled: known.settled,
        proposals: [...known.proposals, ...proposed],
        ...(directed ? { directed } : {}),
      },
      missing().length === 0,
    )
  // Nothing was changed since the third round, and ForeLens was closed before the user had answered.
  const waited = rounds >= ROUNDS && !!askUser && asked.length > 0 && asked.every((q) => known.verdicts[q.key] && blocks(known.verdicts[q.key]!))
  if (waited) for (const q of asked) verdicts.set(q.key, known.verdicts[q.key]!)
  else if (asked.length > 0) {
    // Whoever judges now did not judge the last time.
    const last = known.left.filter((l) => !l.accepted && holdsBack(known.stage, l.weight))
    const text = [
      await message(asked),
      ...(last.length > 0
        ? [
            `This was judged before, and then these did not hold:\n${last.map((l) => `- [${l.weight}] ${l.mend}`).join('\n')}\nSee first whether each of them is settled now, and what the change brought with it; then judge the rest.`,
          ]
        : []),
      ...(taken.length > 0
        ? [
            `The user knows of these and takes them as they are:\n${taken.map((x) => `- ${x}`).join('\n')}\nNone of them is a fault any more, however it would be put now: weigh what else you find by itself.`,
          ]
        : []),
      ...(known.settled.length > 0
        ? [
            `These were named before. Whoever made it gave a reason, and somebody new held it against the files and found that they are no fault:\n${known.settled.map((x) => `- ${x.what}\n  The reason: ${x.why}`).join('\n')}\nWhere the same reason still holds, it is no fault now either.`,
          ]
        : []),
      ...(own?.proposes && known.proposals.length > 0
        ? [
            `What you proposed before, and what the director said; propose none of it again:\n${known.proposals
              .map((p) => `- ${p.what}${p.taken === undefined ? '' : ` (${p.taken ? 'taken' : 'not taken'}: ${p.why ?? ''})`}`)
              .join('\n')}`,
          ]
        : []),
    ].join('\n\n')
    const several = panel ? PANEL : 1
    const all = Array.from({ length: several }, () => new Map<string, Verdict>())
    const look = (into: Map<string, Verdict>, way: string): Promise<void> =>
      judge(
        `${instructions}\n\n${weighing(known.stage)}\n\n${way}Answer with the judge tool, a verdict for every number. When all are judged, end with one sentence.`,
        text,
        {
          schema: own?.proposes ? OwnAnswerSchema : AnswerSchema,
          take: (raw) => {
            const answer = OwnAnswerSchema.parse(raw)
            for (const what of own?.proposes ? (answer.proposals ?? []) : []) {
              if ([...known.proposals, ...proposed].some((p) => p.what === what)) continue
              if (proposed.length >= PROPOSALS) throw new Error(`at most ${PROPOSALS} proposals: you gave ${proposed.length} before this`)
              proposed.push({ id: createHash('sha256').update(`${known.stage} ${known.title} ${what}`).digest('hex').slice(0, 6), what })
            }
            for (const { n, ...verdict } of answer.verdicts) {
              const q = asked.find((x) => x.n === n)
              if (!q) throw new Error(`there is no question ${n} to answer`)
              if (!verdict.holds && !verdict.mend?.trim()) throw new Error(`${n} does not hold: say in mend what is wrong and what would settle it`)
              if (!verdict.holds && !verdict.weight) throw new Error(`${n} does not hold: say in weight whether it is severe, major or minor`)
              if (!verdict.holds && verdict.weight !== 'minor' && !verdict.noticed?.trim())
                throw new Error(`${n}: say in noticed what somebody watching once would say is wrong, or weigh it minor`)
              const strange = given === null ? undefined : verdict.words?.find((w) => !given.includes(plain(w)))
              if (strange) throw new Error(`"${strange}", given for ${n}, does not stand in the words like this: copy the piece exactly`)
              pieces.set(q.key, verdict.words)
              // Of words that are held back, all of them are kept: with any other they are not the same.
              into.set(q.key, given !== null && blocks(verdict) ? { ...verdict, words: [given] } : verdict)
            }
            const open = asked.filter((q) => !into.has(q.key)).map((q) => q.n)
            return open.length > 0 ? `Not judged yet: ${open.join(', ')}.` : 'Everything is judged. End now.'
          },
        },
        signal,
      )
    const ended = await Promise.allSettled(all.map((into, i) => look(into, several > 1 ? `${WAYS[i]!} ` : '')))
    const heavy = (v: Verdict): number => (v.holds ? WEIGHTS.length : WEIGHTS.indexOf(v.weight ?? 'major'))
    // Until they are looked at once more, the heaviest that anybody found stands.
    const found = new Map(asked.map((q) => [q.key, all.flatMap((m) => m.get(q.key) ?? []).sort((a, b) => heavy(a) - heavy(b))]))
    for (const [key, [first]] of found) if (first) verdicts.set(key, first)
    const failed = ended.find((e) => e.status === 'rejected')
    // One of several who did not come through is made up for by the others.
    if (missing().length > 0) save()
    if (failed && (signal?.aborted || missing().length > 0)) throw failed.reason
    if (missing().length > 0)
      throw new Error(
        `the review ended with ${missing().length} of ${questions.length} questions not judged. Call the same tool again; what was judged is kept.`,
      )
    const doubted = asked.filter((q) => (several > 1 ? heavy(verdicts.get(q.key)!) <= WEIGHTS.indexOf('major') : blocks(verdicts.get(q.key)!)))
    if (doubted.length > 0) {
      const claims = doubted.map((q) => {
        const faults = found.get(q.key)!.filter((v) => !v.holds)
        const say = (v: Verdict): string => `[${v.weight}] ${v.noticed ?? ''}\n   Found: ${v.found}\n   To mend: ${v.mend}`
        return several > 1
          ? `Fault ${q.n}, found by ${faults.length} of ${several}:\n${faults.map((v) => `- ${say(v)}`).join('\n')}`
          : `Fault ${q.n} ${say(faults[0]!)}`
      })
      try {
        await judge(
          doubting(known.stage, instructions, several > 1),
          `${await message(doubted)}\n\nThe faults, by the number of their question:\n${claims.join('\n')}`,
          {
            schema: AnswerSchema,
            take: (raw) => {
              for (const second of AnswerSchema.parse(raw).verdicts) {
                const q = doubted.find((x) => x.n === second.n)
                if (!q) throw new Error(`there is no fault ${second.n} to answer`)
                const first = found.get(q.key)![0]!
                // Of several who put it each in their own words, what was made out to be there is what is told.
                const told =
                  several > 1 && !second.holds && second.mend?.trim()
                    ? { found: second.found, mend: second.mend, noticed: second.noticed ?? first.noticed }
                    : {}
                const lighter = second.holds || heavy(second) > heavy(first)
                verdicts.set(q.key, {
                  ...first,
                  ...told,
                  ...(second.holds ? { holds: true, found: second.found } : lighter ? { weight: second.weight! } : {}),
                  ...(lighter ? { words: pieces.get(q.key) } : {}),
                })
              }
              return 'Taken. End when all are judged.'
            },
          },
          signal,
        )
      } catch (error) {
        // Without a second look the first one stands.
        if (signal?.aborted) throw error
      }
    }
    const count = (w: string): number => not().filter((q) => !q.accepted && (q.weight ?? 'major') === w).length
    history = [...history, { at: new Date().toISOString(), severe: count('severe'), major: count('major'), minor: count('minor') }]
    rounds += 1
  }
  let note = ''
  const wrong = not().filter(blocks)
  if (wrong.length === 0) {
    rounds = 0
    directed = undefined
  }
  save()
  // What an actor still finds wrong after the last round is told, and holds nothing back.
  if (own && rounds >= ROUNDS) return { verdicts, open: [], left: not(), note: '', proposed }
  if (wrong.length > 0 && rounds >= ROUNDS) {
    // Brought again as it was: the director's other way is still to be tried.
    if (waited && directed?.at === rounds) return { verdicts, open: wrong, left: not().filter((q) => !blocks(q)), note: byDirector(directed.way), proposed }
    if (askUser) {
      const answer = await afterRounds(judge, { stage: known.stage, title: known.title, left: wrong, given: await message(wrong) }, directed?.way, signal)
      if ('way' in answer) {
        directed = { at: rounds, way: answer.way }
        save()
        return { verdicts, open: wrong, left: not().filter((q) => !blocks(q)), note: byDirector(answer.way), proposed }
      }
      const { goOn, said, keeps = [] } = answer
      const kept = goOn ? wrong : wrong.filter((_, i) => keeps.includes(i))
      rounds = 0
      directed = undefined
      taken = [...taken, ...kept.map((q) => [q.noticed, q.mend ?? q.found].filter(Boolean).join(' '))]
      // Let go as it stands now: other words are judged anew.
      for (const q of kept) verdicts.set(q.key, { ...verdicts.get(q.key)!, accepted: true, ...(given === null ? {} : { words: [given] }) })
      save()
      note = said
        ? `The user was asked about these after ${ROUNDS} rounds and says: "${said}". Do that.`
        : goOn
          ? ''
          : `The user was asked about these after ${ROUNDS} rounds and wants them mended.`
    } else note = `This was round ${rounds}.`
  }
  return { verdicts, open: not().filter(blocks), left: not().filter((q) => !blocks(q)), note, proposed }
}

// The faults as whoever has to mend them reads them.
export const told = (faults: (Pick<Fault, 'text' | 'mend' | 'weight' | 'noticed'> & { n?: number })[], note = ''): string =>
  [
    ...faults.map((p) => `- [${p.weight ?? 'major'}] ${p.text.split('\n')[0]!.slice(0, 160)}\n    ${[p.noticed, p.mend].filter(Boolean).join(' ')}`),
    ...(note && faults.length > 0 ? [note] : []),
  ].join('\n')
