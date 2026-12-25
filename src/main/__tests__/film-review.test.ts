import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BreakdownSchema, unreadIn } from '../../shared/workspace/breakdown.js'
import { askBeforeNext, filmHolds, letGo, lookAt, planOf, reviewFilm, reviewPlan, reviewScript, reviewsOf, reviewWords, wrongWith, type Plan } from '../film-review.js'
import type { Judge } from '../judging.js'

let root: string
let asked: number[][]
let told: string[]
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'film-review-'))
  asked = []
  told = []
})
afterEach(() => rmSync(root, { recursive: true }))

const shot = (title: string, feels = 'calm'): object => ({ title, description: 'a table', acting: [{ name: 'Mei', does: 'sits', feels }] })
const plan = (...shots: object[]): Plan => planOf(BreakdownSchema.parse({ style: 'ink', scenes: [{ title: 'One', shots }] }))
// Finds what `open` names not settled, and everything else settled by `words`.
const judge = (open: RegExp | null, words: string[] = [], weight = 'major'): Judge => async (_, message, { take }) => {
  const questions = [...message.matchAll(/^(\d+)\. (.*)$/gm)].map((m) => ({ n: Number(m[1]), text: m[2]! }))
  asked.push(questions.map((q) => q.n))
  told.push(message)
  take({ verdicts: questions.map(({ n, text }) => (open?.test(text) ? { n, found: 'nothing', holds: false, weight, ...(weight === 'minor' ? {} : { noticed: 'She does it with no hand.' }), mend: 'which hand' } : { n, found: 'the words', words, holds: true })) })
}

describe('judging a plan', () => {
  it('asks about every part of every shot, and afterwards only about what changed or was open', async () => {
    expect((await reviewPlan(root, plan(shot('Wide'), shot('Close')), judge(/^Shot 2\. Bodies/))).open).toMatch(/Scene "One":\n- \[major\] Shot 2\. Bodies.*\n +She does it with no hand\. which hand/)
    expect(asked[0]).toHaveLength(2 * 8 + 1)
    expect((await reviewPlan(root, plan(shot('Wide'), shot('Close')), judge(null))).open).toBe('')
    expect(asked[1]).toEqual([10])
    // Whoever judges the second time knows what did not hold the first time.
    expect(told[0]).not.toContain('judged before')
    expect(told[1]).toMatch(/judged before.*\[major\] She does it with no hand\. which hand/s)
    await reviewPlan(root, plan(shot('Wide'), shot('Close')), judge(null))
    expect(asked).toHaveLength(2)
    await reviewPlan(root, plan(shot('Wide'), shot('Close', 'afraid')), judge(null))
    expect(asked[2]).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17])
  })
  it('holds the scenes of a whole film against each other', async () => {
    const two = { ...plan(shot('He pushes the door into the shop')), scenes: ['One', 'Two'].flatMap((title) => plan(shot(title === 'One' ? 'He pushes the door into the shop' : 'The door opens to the street')).scenes.map((s) => ({ ...s, title }))) }
    expect((await reviewPlan(root, two, judge(/^From scene to scene/))).open).toMatch(/^From scene to scene:\n- \[major\]/)
    expect(told.find((m) => m.includes('From scene to scene'))).toMatch(/into the shop.*to the street/s)
    asked = []
    await reviewPlan(root, two, judge(null), [], undefined, true)
    expect(asked).toHaveLength(0)
  })
  it('lets small things go on, and asks the user after three rounds, also when every round opened something else', async () => {
    const look = (title: string, by: Judge): ReturnType<typeof reviewPlan> => reviewPlan(root, plan(shot(title)), by)
    const small = await look('Wide 0', judge(/Camera/, [], 'minor'))
    expect(small.open).toBe('')
    expect(small.left).toContain('[minor]')
    expect((await look('Wide 1', judge(/Camera/))).open).not.toContain('user')
    await look('Wide 2', judge(/Light/))
    // Nothing goes on by itself, and a job in the background, which cannot ask, says that the user has to be.
    expect((await look('Wide 3', judge(/Camera/))).open).toMatch(/round 3.*asks the user/s)
    // Once there is a chat to ask in, what nobody changed is put to the user without another judgement.
    const said: Judge = Object.assign(judge(/Camera/), { user: async () => ({ goOn: false, said: 'closer' }) })
    expect(asked).toHaveLength(4)
    expect((await look('Wide 3', said)).open).toContain('"closer"')
    expect(asked).toHaveLength(4)
    // Their word begins the count anew.
    expect((await look('Wide 4', judge(/Camera/))).open).not.toContain('user')
    await look('Wide 5', judge(/Camera/))
    const goesOn: Judge = Object.assign(judge(/Camera/), { user: async () => ({ goOn: true, said: '' }) })
    expect(await look('Wide 6', goesOn)).toMatchObject({ open: '', left: expect.stringContaining('which hand') as string })
    expect((await look('Wide 6', judge(/Camera/))).open).toBe('')
    expect(asked).toHaveLength(7)
    expect(reviewsOf(root)[0]).toMatchObject({ stage: 'shots', title: 'One', left: [{ accepted: true }] })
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

describe('judging the script and the whole film', () => {
  it('asks about each scene and the whole story, and anew only about what was rewritten', async () => {
    const script = (line: string): Plan => ({ ...plan(), scenes: ['One', 'Two'].map((title) => ({ title, about: '', place: '', light: '', music: '', shots: [], script: title === 'Two' ? line : 'A door' })) })
    expect((await reviewScript(root, script('Hello'), judge(/every line/))).open).toContain('which hand')
    expect(asked[0]).toHaveLength(9)
    await reviewScript(root, script('Hi'), judge(null))
    expect(asked[1]).toEqual([3, 4, 5, 6, 7, 8, 9])
  })
  it('stands as judged only with the same videos', async () => {
    const film = (file: string): ReturnType<typeof reviewFilm> => reviewFilm(root, plan(), [{ title: 'One', file, seconds: 5, pictures: [], heard: null, script: '' }], judge(null))
    expect(filmHolds(root, ['a.mp4'])).toBe(false)
    await film('a.mp4')
    expect(filmHolds(root, ['a.mp4'])).toBe(true)
    expect(filmHolds(root, ['b.mp4'])).toBe(false)
  })
})

describe('judging what was made', () => {
  const made = (file: string, by: Judge): ReturnType<typeof lookAt> => lookAt(root, { subject: 'image Mei', cast: true, title: 'Mei', prompt: 'Mei', files: [file], pictures: [file], heard: null, given: [], plan: plan(), shots: [], causes: [] }, by)
  it('holds a wrong picture back until a right one is there or the user takes it', async () => {
    await made('1.png', judge(/Light/))
    expect(wrongWith(root, '1.png')).toContain('which hand')
    expect(letGo(root, '1.png')).toBe(true)
    expect(wrongWith(root, '1.png')).toBeNull()
    await made('2.png', judge(/Light/, [], 'minor'))
    expect(wrongWith(root, '2.png')).toBeNull()
  })
  it('asks the user before a fourth try', async () => {
    const user = (goOn: boolean, said = ''): Judge => Object.assign(judge(null), { user: async () => ({ goOn, said }) })
    for (const file of ['1.png', '2.png']) await made(file, judge(/Light/))
    expect(await askBeforeNext(root, 'image Mei', user(true))).toBeNull()
    await made('3.png', judge(/Light/))
    expect(await askBeforeNext(root, 'image Mei', user(false, 'shorter hair'))).toContain('"shorter hair"')
    // Asked once, the next try is free.
    expect(await askBeforeNext(root, 'image Mei', user(false))).toBeNull()
    for (const file of ['4.png', '5.png', '6.png']) await made(file, judge(/Light/))
    expect(await askBeforeNext(root, 'image Mei', user(true))).toContain('takes 6.png as it is')
    expect(wrongWith(root, '6.png')).toBeNull()
  })
})

describe('a breakdown as it is written', () => {
  it('names what nothing reads', () => {
    const raw = { scenes: [{ title: 'One', acting: [{ shot: 1 }], shots: [{ title: 'Wide', acting: [{ who: 'Mei' }] }, shot('Close')] }] }
    expect(unreadIn(raw, BreakdownSchema.parse(raw))).toEqual(['scenes[0].acting', 'scenes[0].shots[0].acting'])
  })
})
