import { writeFileSync } from 'node:fs'
import { z } from 'zod'
import { heldBackBy, ROUNDS, WEIGHTS, type ReviewRecord } from '../shared/review.js'
import type { Tool } from './agent-tools.js'
import { looksAt } from './film-review.js'
import { afterRounds, AnswerSchema, plain, weights, type Judge, type Verdict } from './judging.js'
import { directorLooks, type AsActor } from './look-at-made.js'
import { tool, type Studio } from './studio.js'

// Whoever made something knows at times what a judge overlooked, and would have to change what is right. Their reason is
// heard, and decided by somebody new: a maker who decided it themself would only have to say no to be done.

type Left = ReviewRecord['left'][number]
type Point = { x: Left; why: string }

const HEARS = (
  stage: ReviewRecord['stage'],
  instructions: string,
): string => `Something was made for a film. Others judged it and named faults, and the one who made it does not agree with some of them and says why. You took no part in any of it. Decide for each what is so.

Open the files again, at the very place and second that is meant, and look for yourself before you weigh who is right. Then hold both against what you saw: what was found, and the reason.
The reason settles it when what it says can be seen or heard there, or stands in the script, the plan, the white model or what the user said, and makes the fault no fault: what was taken for something is something else, it was asked for like this, something that can be seen accounts for it. Then "holds" is true.
It settles nothing when it only says how it came about, that a model cannot do it better, what it would cost to make it again, that it was meant so where nobody watching could know, or when what it says is not to be found in the files. Then the fault stands, with the weight it has.
When part of it is so, give the weight of what is left and say in "mend" what that is.
What the laws of bodies and things do not allow is never made lighter: either it is not there, or it is severe.

How heavy a fault is:
${weights(stage)}

Answer with the judge tool, a verdict for every number, and find nothing new. In "found" say in a sentence or two what you saw and why the reason holds or does not, in plain words and in the language the film is written in: whoever made it, the director and the user read it. When all are judged, end with one sentence.

The rules the others judged by:

${instructions}`

const words = (v: Pick<Verdict, 'noticed' | 'mend' | 'found'>): string => [v.noticed, v.mend ?? v.found].filter(Boolean).join(' ')

async function heard(
  judge: Judge,
  l: { stage: ReviewRecord['stage']; asked: { instructions: string; given: string } },
  points: Point[],
  signal: AbortSignal,
): Promise<Verdict[]> {
  const said = new Map<number, Verdict>()
  await judge(
    HEARS(l.stage, l.asked.instructions),
    `${l.asked.given}\n\nWhat was found, and why the one who made it does not agree:\n${points.map(({ x, why }, i) => `${i + 1}. [${x.weight}] ${x.mend}\n   The reason: ${why}`).join('\n')}`,
    {
      schema: AnswerSchema,
      take: (raw) => {
        for (const { n, ...v } of AnswerSchema.parse(raw).verdicts) {
          if (!points[n - 1]) throw new Error(`there is no number ${n} to answer`)
          if (!v.holds && !v.weight) throw new Error(`${n} stands: say in weight whether it is severe, major or minor`)
          said.set(n, v)
        }
        const open = points.flatMap((_, i) => (said.has(i + 1) ? [] : [i + 1]))
        return open.length > 0 ? `Not judged yet: ${open.join(', ')}.` : 'Everything is judged. End now.'
      },
    },
    signal,
  )
  if (said.size < points.length) throw new Error('Somebody new began to look and did not finish. Call it again.')
  return points.map((_, i) => said.get(i + 1)!)
}

export const disagreeTool = (root: string, studio: Studio, judge: Judge, asActor?: AsActor): Tool =>
  tool(
    'answer_review',
    'For a picture, clip or sound that somebody found wrong, when you do not agree: say of each point why it is no fault, and somebody new, who took no part, holds your reason against the files and decides. Look at the place yourself first. What is so you mend, and how is yours to choose; this is for what is not so. A point that is found to be no fault is gone, for the tries after this one too. One that stands is mended; when you still do not agree, call it again with that point, and the director is asked, and after them the user. Give all you do not agree with in one call. It costs nothing but a few minutes. What an actor, the audiovisual agent or the director found about their own goes to the director instead, in your report.',
    z.object({
      file: z.string().describe('The picture, clip or sound, by its path in the project folder'),
      points: z
        .array(
          z.object({
            fault: z.string().trim().min(4).describe('Which one: the first sentence of it, copied from the report'),
            why: z
              .string()
              .trim()
              .min(1)
              .describe(
                'Why it is no fault, in the language the film is written in: what can be seen or heard instead and at which second, or where the script, the plan, the white model or the user asks for it like this. That a model cannot do better, or that it takes long, is no reason',
              ),
          }),
        )
        .min(1),
    }),
    async ({ file: raw, points }, signal) => {
      const file = raw.replace(/^\.?\//, '')
      const last = looksAt(root, file)
      const open = (left: Left[]): Left[] => left.filter((x) => !x.accepted && x.weight !== 'minor')
      const mine = last.find(({ l }) => !l.by && open(l.left).length > 0)
      if (!mine)
        throw new Error(
          last.some(({ l }) => l.by && open(l.left).length > 0)
            ? `What is still open of ${file} was found by those whose own it is. The director decides about that: say in your report why you do not agree.`
            : `Nothing that has to be mended is open of ${file}. When it was made again since, name the newest one.`,
        )
      const { at, l } = mine
      const { asked } = l
      if (!asked)
        throw new Error(`${file} was judged by an older ForeLens, which did not keep what the judges were given. Mend it, and the next one can be answered.`)
      const named = points.map(({ fault, why }) => {
        const found = open(l.left).filter((x) => plain(x.mend).includes(plain(fault)))
        if (found.length !== 1)
          throw new Error(
            `"${fault}" is ${found.length === 0 ? 'none' : 'more than one'} of what is open of ${file}. Copy the beginning of one of these:\n${open(l.left)
              .map((x) => `- ${x.mend}`)
              .join('\n')}`,
          )
        return { x: found[0]!, why }
      })
      if (new Set(named.map(({ x }) => x)).size < named.length) throw new Error('Two of the points are the same fault: give one reason for it.')

      // Turned down once already, and brought again: the two do not agree, so it goes to the director.
      const insisted = named.filter(({ x }) => x.disputed)
      const fresh = named.filter(({ x }) => !x.disputed)
      const report: string[] = []
      if (fresh.length > 0) {
        const verdicts = await heard(judge, { stage: l.stage, asked }, fresh, signal)
        for (const [i, { x, why }] of fresh.entries()) {
          const v = verdicts[i]!
          const before = x.mend
          // The record of what was answered to each question says the same as what is left.
          const key = Object.keys(l.verdicts).find((k) => !l.verdicts[k]!.holds && words(l.verdicts[k]!) === before)
          if (v.holds) {
            l.left = l.left.filter((y) => y !== x)
            l.settled = [...l.settled, { what: before, why, found: v.found }]
            if (key) l.verdicts[key] = { ...l.verdicts[key]!, holds: true, found: v.found }
            report.push(`No fault: ${before}\n  ${v.found}`)
            continue
          }
          // Nobody makes it heavier than it was found.
          if (WEIGHTS.indexOf(v.weight!) > WEIGHTS.indexOf(x.weight)) {
            x.weight = v.weight!
            if (v.mend?.trim()) x.mend = words(v)
          }
          x.disputed = { why, found: v.found }
          if (key) l.verdicts[key] = { ...l.verdicts[key]!, weight: x.weight }
          report.push(`Stands, ${x.weight}: ${x.mend}\n  ${v.found}`)
        }
      }
      const save = (): void => {
        if (!looksAt(root, file).some((x) => x.at === at)) throw new Error(`${file} was made again meanwhile. Answer for the newest one.`)
        if (heldBackBy(l).length === 0) Object.assign(l, { rounds: 0, directed: undefined })
        writeFileSync(at, JSON.stringify(l, null, 1))
      }
      save()

      if (insisted.length > 0) {
        for (const { x, why } of insisted) x.disputed = { ...x.disputed!, why }
        if (!judge.user) throw new Error('Nobody can be asked from here. Say in your report to the director which point it is and why you do not agree.')
        const answer = await afterRounds(
          judge,
          {
            stage: l.stage,
            title: l.title,
            left: insisted.map(({ x }) => ({
              key: '',
              text: l.title,
              found: x.mend,
              holds: false,
              weight: x.weight,
              mend: `${x.mend} ${studio.text('review.disputed', x.disputed)}`,
            })),
            given: `The files: ${l.files.join(', ')}`,
          },
          l.directed?.way,
          signal,
        )
        if ('way' in answer) {
          // The next try goes by it, and when that is still wrong the user decides.
          Object.assign(l, { rounds: ROUNDS, directed: { at: ROUNDS, way: answer.way } })
          report.push(
            `You and the judges do not agree, so the director was asked, and says how it is to be made instead: "${answer.way}". Do that; when it is still wrong then, the user decides.`,
          )
        } else {
          const taken = answer.goOn ? insisted : insisted.filter((_, i) => answer.keeps?.includes(i))
          for (const { x } of taken) x.accepted = true
          Object.assign(l, { rounds: 0, directed: undefined })
          report.push(
            ...taken.map(({ x }) => `The user was asked, and takes it as it is: ${x.mend}`),
            ...(answer.goOn ? [] : [answer.said ? `The user was asked and says: "${answer.said}". Do that.` : 'The user was asked and wants it mended.']),
          )
        }
        save()
      }

      const still = heldBackBy(l)
      report.push(
        still.length > 0
          ? `Still to be mended before anything is made from ${file}:\n${still.map((x) => `- [${x.weight}] ${x.mend}`).join('\n')}`
          : `Nothing severe is left of it. ${file} is used as it is, and what is major is shown to the user with it.`,
      )
      const directed = still.length === 0 && l.look ? await directorLooks(root, studio, l.look, asActor) : ''
      return [...report, ...(directed ? [directed] : [])].join('\n\n')
    },
  )
