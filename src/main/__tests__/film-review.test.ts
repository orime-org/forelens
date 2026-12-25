import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BreakdownSchema, unreadIn } from '../../shared/workspace/breakdown.js'
import { planOf, reviewPlan, reviewWords, type Plan } from '../film-review.js'
import type { Judge } from '../judging.js'

let root: string
let asked: number[][]
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'film-review-'))
  asked = []
})
afterEach(() => rmSync(root, { recursive: true }))

const shot = (title: string, feels = 'calm'): object => ({ title, description: 'a table', acting: [{ name: 'Mei', does: 'sits', feels }] })
const plan = (...shots: object[]): Plan => planOf(BreakdownSchema.parse({ style: 'ink', scenes: [{ title: 'One', shots }] }))
// Finds what `open` names not settled, and everything else settled by `words`.
const judge = (open: RegExp | null, words: string[] = []): Judge => async (_, message, { take }) => {
  const questions = [...message.matchAll(/^(\d+)\. (.*)$/gm)].map((m) => ({ n: Number(m[1]), text: m[2]! }))
  asked.push(questions.map((q) => q.n))
  take({ verdicts: questions.map(({ n, text }) => (open?.test(text) ? { n, found: 'nothing', holds: false, mend: 'which hand' } : { n, found: 'the words', words, holds: true })) })
}

describe('judging a plan', () => {
  it('asks about every part of every shot, and afterwards only about what changed or was open', async () => {
    expect((await reviewPlan(root, plan(shot('Wide'), shot('Close')), judge(/^Shot 2\. Bodies/))).open).toMatch(/Scene "One":\n- Shot 2\. Bodies.*\n +which hand/)
    expect(asked[0]).toHaveLength(2 * 8 + 1)
    expect((await reviewPlan(root, plan(shot('Wide'), shot('Close')), judge(null))).open).toBe('')
    expect(asked[1]).toEqual([10])
    await reviewPlan(root, plan(shot('Wide'), shot('Close')), judge(null))
    expect(asked).toHaveLength(2)
    await reviewPlan(root, plan(shot('Wide'), shot('Close', 'afraid')), judge(null))
    expect(asked[2]).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17])
  })
  it('goes on after three rounds, also when every round opened something else, and names what is still open', async () => {
    const look = (title: string, by = judge(/Camera/)): ReturnType<typeof reviewPlan> => reviewPlan(root, plan(shot(title)), by)
    expect((await look('Wide 1')).open).not.toBe('')
    expect((await look('Wide 2', judge(/Light/))).open).not.toBe('')
    const last = await look('Wide 3')
    expect(last.open).toBe('')
    expect(last.left).toContain('which hand')
    // What went on is not asked about again, and what is written anew is.
    expect(await look('Wide 3')).toEqual(last)
    expect(asked).toHaveLength(3)
    expect((await look('Wide 4')).open).not.toBe('')
  })
  it('asks what someone looks like only as long as there is no picture', async () => {
    const mei = (picture?: string): Plan => ({ ...plan(), shared: [{ name: 'Mei', words: 'a cook', picture }] })
    await reviewPlan(root, mei('generated/mei.png'), judge(null))
    expect(asked).toHaveLength(0)
    await reviewPlan(root, mei(), judge(null))
    expect(asked).toHaveLength(1)
  })
})

describe('judging the words for a model', () => {
  const review = (prompt: string, by: Judge): ReturnType<typeof reviewWords> => reviewWords(root, { title: 'Mei', modality: 'image', input: { prompt }, files: [], pictures: [], plan: plan(), whole: false, causes: [] }, by)
  it('keeps what a piece of the prompt settled as long as that piece is in it', async () => {
    expect((await review('Mei sits, calm', judge(/Light/, ['Mei sits']))).open).toContain('which hand')
    await review('Mei sits, calm, a lamp from the left', judge(null, ['a lamp from the left']))
    expect(asked[1]).toEqual([5, 7])
    await review('Mei stands, a lamp from the left', judge(null, ['Mei stands']))
    expect(asked[2]).toEqual([1, 2, 3, 4, 6, 7])
  })
  it('takes no piece that is not in the prompt', async () => {
    await expect(review('Mei sits', judge(null, ['Mei stands']))).rejects.toThrow(/does not stand in the words/)
  })
})

describe('a breakdown as it is written', () => {
  it('names what nothing reads', () => {
    const raw = { scenes: [{ title: 'One', acting: [{ shot: 1 }], shots: [{ title: 'Wide', acting: [{ who: 'Mei' }] }, shot('Close')] }] }
    expect(unreadIn(raw, BreakdownSchema.parse(raw))).toEqual(['scenes[0].acting', 'scenes[0].shots[0].acting'])
  })
})
