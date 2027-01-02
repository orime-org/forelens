import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { ReviewRecordSchema, THINGS, type Proposal, type Stage } from '../shared/review.js'
import { loadRecords } from './chat-log.js'
import { readLibrary } from '../shared/workspace/pictures.js'
import { folder, hash, reviewsOf } from './film-review.js'
import { proposalLines, told } from './judging.js'
import { weighed, type Studio } from './studio.js'
import type { ToolAnswer } from './agent-tools.js'

// What an actor says of themself, as they say it in their own chat and in a report.
export const inOwnWords = (found: string[], proposed: Proposal[], text: Studio['text']): string =>
  [
    weighed(found.filter(Boolean).join('\n'), text) || text('own.right'),
    ...(proposed.length > 0 ? [`${text('own.proposes')}\n${proposalLines(proposed)}`] : []),
  ].join('\n\n')

// What the actors propose for how they are filmed and nobody has answered yet, for the director; empty when there is none.
export function proposalsOpen(root: string): string {
  const open = reviewsOf(root).flatMap((r) => r.proposals.flatMap((p) => (p.taken === undefined ? [`${proposalLines([p])} (${r.by}, ${r.title})`] : [])))
  return open.length === 0
    ? ''
    : `The actors propose this for how they are filmed. Nothing waits for it, but each of them gets your word on it: hold it as the director against what the shot is there to tell, the shots beside it and the other people in it, and answer with answer_actors, each with its reason. What you take you write into the plan or hand out in the same turn:\n${open.join('\n')}`
}

const AnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        id: z.string().describe('What stands in the brackets before the proposal'),
        taken: z.boolean(),
        why: z
          .string()
          .trim()
          .min(1)
          .describe('In a sentence, for the actor and the user, in the language the film is written in: what the film gains by it, or what it would lose'),
      }),
    )
    .min(1),
})
export const ANSWER_TOOL = {
  name: 'answer_actors',
  description:
    'Your word as the director on what the actors propose for how they are filmed: taken or not, and why. The user reads it beside the proposal. It changes nothing by itself: what you take you write into the plan, or hand to the agent who builds the scene.',
  inputSchema: z.toJSONSchema(AnswersSchema, { io: 'input' }),
}
export function answerActors(root: string, raw: unknown): ToolAnswer {
  const args = AnswersSchema.safeParse(raw)
  if (!args.success) return { text: z.prettifyError(args.error), error: true }
  const left = new Map(args.data.answers.map((a) => [a.id, a]))
  const known = reviewsOf(root).flatMap((r) => r.proposals.map((p) => p.id))
  const strange = [...left.keys()].filter((id) => !known.includes(id))
  if (strange.length > 0) return { text: `Nothing was put down: there is no proposal ${strange.join(', ')}. ${proposalsOpen(root)}`, error: true }
  for (const name of readdirSync(folder(root))) {
    const file = join(folder(root), name)
    const kept: unknown = JSON.parse(readFileSync(file, 'utf8'))
    const read = ReviewRecordSchema.safeParse(kept)
    if (!read.success || !read.data.proposals.some((p) => left.has(p.id))) continue
    const proposals = read.data.proposals.map((p) => {
      const answer = left.get(p.id)
      return answer ? { ...p, taken: answer.taken, why: answer.why } : p
    })
    writeFileSync(file, JSON.stringify({ ...(kept as object), proposals }, null, 1))
  }
  return { text: `Put down; the user reads it in the task table. ${proposalsOpen(root)}`.trim() }
}

// What each actor last found of their way through the plan, and the audiovisual agent of its places, things and sounds, by
// the agent whose it is. Looked at before the plan is in
// the project, when there may be no agent of theirs yet.
export function saidOfPlan(root: string, text: Studio['text']): { agentId: string; by: string; stage: Stage; at: string; said: string }[] {
  const { agents } = readLibrary(loadRecords(root))
  return agents.flatMap((a) => {
    const by = a.template === 'audiovisual' ? THINGS : a.boundEntityId
    if (!by || !a.id) return []
    return [`plan-own-${hash(by)}`, ...(by === THINGS ? ['look-own'] : [])].flatMap((name) => {
      try {
        const r = ReviewRecordSchema.parse(JSON.parse(readFileSync(join(folder(root), `${name}.json`), 'utf8')))
        const last = r.history.at(-1)
        const found = told(r.left.map((x) => ({ ...x, text: r.title })))
        return last ? [{ agentId: a.id!, by, stage: r.stage, at: last.at, said: inOwnWords([found], r.proposals, text) }] : []
      } catch {
        return [] // nobody looked
      }
    })
  })
}
