import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BreakdownSchema, unreadIn } from '../../shared/workspace/breakdown.js'
import {
  askBeforeNext,
  letGo,
  letGoInWords,
  lookAt,
  lookAtDrawn,
  notedBefore,
  reviewPlan,
  reviewScript,
  reviewsOf,
  reviewWords,
  wrongWith,
} from '../film-review.js'
import { filmHolds, reviewFilm } from '../whole-film.js'
import { planIn, planOf, type Plan } from '../plan.js'
import { appendChat } from '../chat-log.js'
import { noteMaker } from '../made-by.js'
import { readLibrary } from '../../shared/workspace/pictures.js'
import { wayOf } from '../own-look.js'
import { answerActors, proposalsOpen } from '../actors.js'
import { besideMoment, notForUse, playersIn, scenesOfStills, stillsBehind, subjectOfMade, tryBefore } from '../look-at-made.js'
import { type Judge, PANEL } from '../judging.js'
import type { Studio } from '../studio.js'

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
const DOUBTS = 'You judge whether faults'
// Finds what `open` names not settled, and everything else settled by `words`.
const judge =
  (open: RegExp | null, words: string[] = [], weight = 'major'): Judge =>
  async (instructions, message, { take }) => {
    // Who doubts a fault says nothing here, so it stands.
    if (instructions.startsWith(DOUBTS)) return
    const questions = [...message.matchAll(/^(\d+)\. (.*)$/gm)].map((m) => ({ n: Number(m[1]), text: m[2]! }))
    // The one who only watches and tells is asked nothing by number.
    if (questions.length === 0) return
    asked.push(questions.map((q) => q.n))
    told.push(message)
    take({
      verdicts: questions.map(({ n, text }) =>
        open?.test(text)
          ? { n, found: 'nothing', holds: false, weight, ...(weight === 'minor' ? {} : { noticed: 'She does it with no hand.' }), mend: 'which hand' }
          : { n, found: 'the words', words, holds: true },
      ),
    })
  }

describe('judging a plan', () => {
  it('sends back only what is severe, and looks once: what was changed goes on, what comes again as it was is judged again', async () => {
    const two = plan(shot('Wide'), shot('Close'))
    expect((await reviewPlan(root, two, judge(/^Shot 2\. Bodies/, [], 'severe'))).open).toMatch(
      /Scene "One":\n- \[severe\] Shot 2\. Bodies.*\n +She does it with no hand\. which hand/,
    )
    expect(asked[0]).toHaveLength(2 * 8 + 3)
    expect((await reviewPlan(root, two, judge(/^Shot 2\. Bodies/, [], 'severe'))).open).toContain('which hand')
    expect(asked[1]).toEqual([10])
    // Whoever judges the second time knows what did not hold the first time.
    expect(told[0]).not.toContain('judged before')
    expect(told[1]).toMatch(/judged before.*\[severe\] She does it with no hand\. which hand/s)
    expect((await reviewPlan(root, plan(shot('Wide'), shot('Close', 'afraid')), judge(/./, [], 'severe'))).open).toBe('')
    expect(asked).toHaveLength(2)
    // A shot there was not before is looked at.
    await reviewPlan(root, plan(shot('Wide'), shot('Close', 'afraid'), shot('Out')), judge(null))
    expect(asked[2]).toEqual([17, 18, 19, 20, 21, 22, 23, 24])
  })
  it('holds back only what a second judge calls as heavy too', async () => {
    const first = judge(/^Shot 1\. (Bodies|Camera)/, [], 'severe')
    const heard: string[] = []
    const doubted: Judge = async (instructions, message, answer) => {
      if (!instructions.startsWith(DOUBTS)) return first(instructions, message, answer)
      heard.push(message)
      const [a, b] = [...message.matchAll(/^Fault (\d+) \[severe\]/gm)].map((m) => Number(m[1]))
      expect(() => answer.take({ verdicts: [{ n: 99, found: 'new', holds: true }] })).toThrow('no fault 99')
      answer.take({
        verdicts: [
          { n: a, found: 'nobody would notice', holds: false, weight: 'minor', mend: 'which hand' },
          { n: b, found: 'so it is', holds: false, weight: 'severe', noticed: 'It jumps.', mend: 'where from' },
        ],
      })
    }
    const { open, left } = await reviewPlan(root, plan(shot('Wide')), doubted)
    expect(heard).toHaveLength(1)
    expect(open.match(/\[severe\]/g)).toHaveLength(1)
    expect(left).toContain('[minor]')
  })
  it('holds the scenes of a whole film against each other', async () => {
    const two = {
      ...plan(shot('He pushes the door into the shop')),
      scenes: ['One', 'Two'].flatMap((title) =>
        plan(shot(title === 'One' ? 'He pushes the door into the shop' : 'The door opens to the street')).scenes.map((s) => ({ ...s, title })),
      ),
    }
    expect((await reviewPlan(root, two, judge(/^From scene to scene/, [], 'severe'))).open).toMatch(/^From scene to scene:\n- \[severe\]/)
    expect(told.find((m) => m.includes('From scene to scene'))).toMatch(/into the shop.*to the street/s)
    asked = []
    await reviewPlan(root, two, judge(null), [], undefined, true)
    expect(asked).toHaveLength(0)
  })
  it('notes what is major and goes on, and asks the user when the same severe thing came three times', async () => {
    const look = (title: string, by: Judge): ReturnType<typeof reviewPlan> => reviewPlan(root, plan(shot(title)), by)
    expect(await look('Wide', judge(/Camera/))).toMatchObject({ open: '', left: expect.stringContaining('[major]') as string })
    expect(notedBefore(root, 'One')).toContain('which hand')
    rmSync(join(root, '.forelens'), { recursive: true })
    asked = []
    expect((await look('Wide', judge(/Camera/, [], 'severe'))).open).not.toContain('user')
    await look('Wide', judge(/Camera/, [], 'severe'))
    // Nothing goes on by itself, and a job in the background, which cannot ask, says that the user has to be.
    expect((await look('Wide', judge(/Camera/, [], 'severe'))).open).toMatch(/round 3/)
    // Once there is a chat to ask in, what nobody changed is put to the user without another judgement.
    const said: Judge = Object.assign(judge(/Camera/, [], 'severe'), { user: async () => ({ goOn: false, said: 'closer' }) })
    expect((await look('Wide', said)).open).toContain('"closer"')
    expect(asked).toHaveLength(3)
    const goesOn: Judge = Object.assign(judge(/Camera/, [], 'severe'), { user: async () => ({ goOn: true, said: '' }) })
    await look('Wide', judge(/Camera/, [], 'severe'))
    await look('Wide', judge(/Camera/, [], 'severe'))
    expect(await look('Wide', goesOn)).toMatchObject({ open: '', left: expect.stringContaining('which hand') as string })
    expect((await look('Wide', judge(/Camera/, [], 'severe'))).open).toBe('')
    expect(asked).toHaveLength(6)
    expect(reviewsOf(root)[0]).toMatchObject({ stage: 'shots', title: 'One', left: [{ accepted: true }] })
  })
  it('asks what someone looks like only as long as there is no picture', async () => {
    const mei = (picture?: string): Plan => ({ ...plan(), shared: [{ name: 'Mei', words: 'a cook', picture }] })
    await reviewPlan(root, mei('generated/mei.png'), judge(null))
    expect(asked).toHaveLength(0)
    await reviewPlan(root, mei(), judge(null))
    expect(asked).toHaveLength(1)
  })
  it('takes what an actor proposes, never asks the user about them, and has the director answer it once', async () => {
    const mei = (by: Judge, feels = 'calm'): ReturnType<typeof reviewPlan> =>
      reviewPlan(
        root,
        planOf(BreakdownSchema.parse({ style: 'ink', characters: [{ name: 'Mei' }], scenes: [{ title: 'One', shots: [shot('Wide', feels)] }] })),
        by,
      )
    const acting =
      (proposals: string[], weight?: string): Judge =>
      async (instructions, message, answer) => {
        if (!instructions.includes('You judge yourself')) return judge(null)(instructions, message, answer)
        if (instructions.startsWith(DOUBTS)) return
        told.push(message)
        await judge(weight ? /^How you are seen/ : null, [], weight)(instructions, message, {
          ...answer,
          take: (raw) => answer.take({ ...(raw as object), proposals }),
        })
      }
    // Three times severe: the director decides then, and no card comes up.
    const user = vi.fn()
    for (const open of [true, true, false]) expect(!!(await mei(Object.assign(acting(['Nearer'], 'severe'), { user }))).open).toBe(open)
    expect(user).not.toHaveBeenCalled()
    expect(told.at(-1)).toContain('propose none of it again:\n- Nearer')
    const waiting = proposalsOpen(root)
    expect(waiting.match(/Nearer \(Mei, Mei\)/g)).toHaveLength(1)
    const id = /\[([0-9a-f]{6})\]/.exec(waiting)![1]!
    expect(answerActors(root, { answers: [{ id: 'nobody', taken: true, why: 'x' }] })).toMatchObject({ error: true })
    answerActors(root, { answers: [{ id, taken: false, why: 'We have to see the door.' }] })
    expect(proposalsOpen(root)).toBe('')
    expect(reviewsOf(root).find((r) => r.by)).toMatchObject({ proposals: [{ what: 'Nearer', taken: false, why: 'We have to see the door.' }] })
    // Somebody who is no actor proposes nothing.
    await expect(reviewPlan(root, plan(shot('Close')), acting(['Nearer']))).resolves.toMatchObject({ open: '' })
  })
  it('follows each thing and place through the film, and again when it comes into another scene', async () => {
    const film = (more: string): Plan =>
      planOf(
        BreakdownSchema.parse({
          characters: [{ name: 'Mei' }],
          props: [{ name: 'book' }, { name: 'cup' }],
          places: [{ name: 'shop' }],
          scenes: [
            { title: 'One', place: 'shop', shots: [{ title: 'Wide', acting: [{ name: 'Mei', does: `throws the book${more} to Tom`, feels: 'glad' }] }] },
            { title: 'Two', shots: [{ title: 'The cup' }] },
          ],
        }),
      )
    const through = (): string[] => told.filter((m) => /follow it (from|through)/.test(m)).flatMap((m) => m.match(/^\d+\. \w+: follow it \w+/gm) ?? [])
    await reviewPlan(root, film(''), judge(null))
    expect(through()).toEqual(['1. shop: follow it through', '2. book: follow it from', '3. cup: follow it from'])
    told.length = 0
    await reviewPlan(root, film(' and the cup'), judge(null))
    expect(through()).toEqual(['3. cup: follow it from'])
  })
})

describe('the plan as the project keeps it', () => {
  const kept = {
    look: { style: 'ink', music: 'none' },
    scenes: [{ id: 'a', title: 'One', summary: '1. Table. Mei sits.', acting: [{ shot: 1, name: 'Mei', does: 'sits', feels: 'calm' }] }],
    script: { sections: [] },
  }
  it('is read with its style, its scenes and their shots', () => {
    const read = planIn(kept)
    expect(read).toMatchObject({ style: 'ink', music: 'none', scenes: [{ title: 'One' }] })
    expect(read.scenes[0]!.shots).toHaveLength(1)
  })
  it('stops the work when it cannot be read, since against an empty plan everything holds', () => {
    expect(() => planIn({ ...kept, script: undefined })).toThrow()
    expect(planIn(null).scenes).toEqual([])
  })
})

describe('judging the words for a model', () => {
  const review = (prompt: string, by: Judge): ReturnType<typeof reviewWords> =>
    reviewWords(root, { title: 'Mei', input: { prompt }, files: [], pictures: [], plan: plan(), whole: false, causes: [] }, by)
  it('judges what was changed in them again, and what still stands as it was only once', async () => {
    const wrong = judge(/Light/, ['Mei sits'], 'severe')
    expect((await review('Mei sits, calm', wrong)).open).toContain('which hand')
    const light = Number(/^(\d+)\. Light/m.exec(told[0]!)![1])
    expect((await review('Mei sits, calm', wrong)).open).toContain('which hand')
    expect(asked[1]).toEqual([light])
    // Written anew, the light is judged again, and with it what goes through the whole clip.
    expect((await review('Mei sits, a lamp from the left', judge(null, ['Mei sits']))).open).toBe('')
    const [carried, held, body, whole] = [
      /^(\d+)\. What does not belong in it/m,
      /^(\d+)\. What holds each thing/m,
      /^(\d+)\. Each person as one body/m,
      /^(\d+)\. All of it together/m,
    ].map((q) => Number(q.exec(told[0]!)![1]))
    expect(asked[2]).toEqual([light, carried, held, body, whole])
  })
  it('asks the user at the next call from a chat, without judging the same words again, and keeps what they take', async () => {
    const wrong = judge(/Light/, undefined, 'severe')
    for (let i = 0; i < 3; i++) await review('Mei sits, calm', wrong)
    expect((await review('Mei sits, calm', Object.assign(judge(/Light/, undefined, 'severe'), { user: async () => ({ goOn: true, said: '' }) }))).open).toBe('')
    expect(asked).toHaveLength(3)
    // Other words are judged anew, by somebody who is told what the user takes.
    await review('Mei stands', judge(null))
    expect(told.at(-1)).toMatch(/takes them as they are:\n- .*which hand/)
    expect(letGoInWords(root, 'Mei', 'the bell on the lintel')).toBe(true)
    expect(letGoInWords(root, 'Tom', 'the bell')).toBe(false)
    await review('Mei stands up', judge(null))
    expect(told.at(-1)).toContain('- the bell on the lintel')
  })
  it('holds the first clip of a scene back three times at the most, and tells with it what is still wrong', async () => {
    const wrong = Object.assign(judge(/Light/, undefined, 'severe'), { user: vi.fn() })
    const first = (prompt: string, yet = true): ReturnType<typeof reviewWords> =>
      reviewWords(root, { title: 'One', first: yet, input: { prompt }, files: [], pictures: [], plan: plan(), whole: true, causes: [] }, wrong)
    for (const n of ['a', 'b']) expect((await first(n)).open).toContain('which hand')
    expect(await first('c')).toMatchObject({ open: '', left: expect.stringContaining('which hand') as string })
    expect(wrong.user).not.toHaveBeenCalled()
    expect(notedBefore(root, 'One')).toContain('which hand')
    // The gateway failed it, so the scene still has no clip: it is not held back anew.
    expect((await first('c2')).open).toBe('')
    // The next version is mended again, and is not let through at once.
    expect((await first('d', false)).open).toContain('which hand')
    expect(wrong.user).not.toHaveBeenCalled()
  })
  it('looks in the words for a picture only for what does not belong in it', async () => {
    const still = (by: Judge, prompt = 'Mei in an office'): ReturnType<typeof reviewWords> =>
      reviewWords(root, { title: 'Mei, alone', still: true, input: { prompt }, files: [], pictures: [], plan: plan(), whole: false, causes: [] }, by)
    expect((await still(judge(/^What does not belong/, [], 'severe'))).open).toContain('which hand')
    expect(asked).toEqual([[1]])
    // Looked at once it is there, so it is not held back for ever, and is no row of the reviews.
    await still(judge(/^What does not belong/, [], 'severe'))
    expect((await still(judge(/^What does not belong/, [], 'severe'))).open).toBe('')
    expect(reviewsOf(root)).toEqual([])
    // What the user takes in it is known to whoever reads it next.
    expect(letGoInWords(root, 'Mei, alone', 'the lamp in the second picture')).toBe(true)
    await still(judge(null), 'Mei in a shop')
    expect(told.at(-1)).toContain('- the lamp in the second picture')
  })
  it('is told what the user has pinned on the film, on whichever scene, and asks again when more is pinned', async () => {
    const pinned = (...texts: string[]): void => {
      mkdirSync(join(root, '.forelens'), { recursive: true })
      const on = { kind: 'timeline', sceneId: 'two', row: 'cut', startFrame: 0, endFrame: 9, label: 'street' }
      const script = { id: 's', taskId: 't', text: 'a better title', on: { kind: 'script', quote: 'One' } }
      const notes = texts.map((text, i) => ({ id: `n${i}`, taskId: 't', text, on }))
      writeFileSync(join(root, '.forelens/records.json'), JSON.stringify({ scenes: [{ id: 'two', title: 'Two' }], annotations: [script, ...notes] }))
    }
    pinned('no footprints in the snow')
    await review('Mei walks', judge(null, ['Mei walks']))
    expect(told.at(-1)).toContain('- "Two", street: no footprints in the snow')
    expect(told.at(-1)).not.toContain('a better title')
    pinned('no footprints in the snow', 'no snow on the lever')
    await review('Mei walks', judge(null, ['Mei walks']))
    expect(asked[1]).toHaveLength(1)
    expect(told.at(-1)).toContain('no snow on the lever')
  })
  it('takes no piece that is not in the prompt', async () => {
    await expect(review('Mei sits', judge(null, ['Mei stands']))).rejects.toThrow(/does not stand in the words/)
  })
})

describe('actors', () => {
  const library = readLibrary({
    scenes: [{ id: 'a', title: 'One', set: null }],
    script: { sections: [{ sceneId: 'a', blocks: [{ type: 'character', text: 'Tom' }] }] },
    assets: [],
    agents: [
      { id: '1', boundEntityId: 'Mei' },
      { id: '2', boundEntityId: 'Tom' },
    ],
  })
  it('look at their own pictures and at the scenes they are in, and at no thing', () => {
    const who = (made: object, media: string): string[] => playersIn(library, { scenes: [], prompt: '', from: [], ...made }, media, ['Mei'])
    expect(who({ shows: 'Mei' }, 'image')).toEqual(['Mei'])
    expect(who({ shows: 'bag' }, 'image')).toEqual([])
    expect(who({ scene: 'a', scenes: ['a'] }, 'video')).toEqual(['Tom', 'Mei'])
    expect(who({ scenes: ['a'], prompt: 'Tom waits' }, 'video')).toEqual(['Tom'])
    expect(who({ scenes: ['a'], prompt: 'Tom waits' }, 'image')).toEqual([])
  })
  it('follow themselves and their things through the film, and nobody else', () => {
    const film = planOf(
      BreakdownSchema.parse({
        characters: [{ name: 'Mei' }],
        props: [{ name: 'bag' }],
        scenes: [
          {
            title: 'One',
            shots: [
              {
                title: 'Wide',
                acting: [
                  { name: 'Mei', does: 'sits with the bag', feels: 'calm' },
                  { name: 'Tom', does: 'waits', feels: 'cross' },
                ],
              },
            ],
            states: [{ name: 'bag', state: 'open', changes: 'the flap is up', stays: 'the strap' }],
            script: [
              { type: 'character', text: 'Mei' },
              { type: 'dialogue', text: 'Hello' },
              { type: 'character', text: 'Tom' },
              { type: 'dialogue', text: 'Go away' },
            ],
          },
          { title: 'Two', shots: [{ title: 'Wide', acting: [{ name: 'Tom', does: 'leaves', feels: 'glad' }] }] },
        ],
      }),
    )
    const way = wayOf(film, 'Mei')
    expect(way).toMatch(/you do: sits with the bag \| you feel: calm/)
    expect(way).toContain('the bag you handle is "open"')
    // Tom does nothing with it.
    expect(wayOf(film, 'Tom')).not.toContain('bag')
    expect(way).toContain('you say: "Hello"')
    expect(way).not.toMatch(/Tom|cross|Go away|Two/)
  })
})

describe('judging the script and the whole film', () => {
  it('asks about each scene and the whole story once, and about a scene that is new', async () => {
    const script = (...lines: string[]): Plan => ({
      ...plan(),
      scenes: lines.map((line, i) => ({
        title: `Scene ${i + 1}`,
        about: '',
        place: '',
        light: '',
        music: '',
        shots: [],
        states: [],
        things: null,
        script: line,
      })),
    })
    expect((await reviewScript(root, script('A door', 'Hello'), judge(/every line/, [], 'severe'))).open).toContain('which hand')
    expect(asked[0]).toHaveLength(9)
    expect((await reviewScript(root, script('A gate', 'Hi'), judge(null))).open).toBe('')
    expect(asked).toHaveLength(1)
    // The new scene, and the whole story with it.
    await reviewScript(root, script('A gate', 'Hi', 'Good night'), judge(null))
    expect(asked[1]).toEqual([7, 8, 9, 10, 11, 12])
  })
  it('stands as judged only with the same videos', async () => {
    const film = (file: string): ReturnType<typeof reviewFilm> =>
      reviewFilm(root, plan(), [{ title: 'One', file, seconds: 5, pictures: [], heard: null, script: '', beside: ['a.jpg'] }], judge(null))
    expect(filmHolds(root, ['a.mp4'])).toBe(false)
    await film('a.mp4')
    expect(filmHolds(root, ['a.mp4'])).toBe(true)
    expect(filmHolds(root, ['b.mp4'])).toBe(false)
    writeFileSync(join(root, 'a.mp4'), 'another film, saved over under the same name')
    expect(filmHolds(root, ['a.mp4'])).toBe(false)
  })
  it('has the film told by somebody who is shown nothing of the plan, and holds what they told against it', async () => {
    const blind: string[] = []
    const watch: Judge = async (instructions, message, answer) => {
      if (!instructions.includes('You know nothing about it')) return judge(null)(instructions, message, answer)
      blind.push(message)
      answer.take({ story: 'Somebody sits at a table.', unclear: ['who she is'] })
    }
    const film = [{ title: 'The Letter', file: 'a.mp4', seconds: 5, pictures: ['a.jpg'], heard: 'Hello', script: 'She waits for Tom.', beside: [] }]
    const first = await reviewFilm(root, plan(shot('Wide')), film, watch)
    expect(first.seen).toBe('Somebody sits at a table.\n- not clear: who she is')
    expect(blind[0]).toContain('Hello')
    expect(blind[0]).not.toMatch(/Tom|Letter|ink|Wide/)
    expect(told[0]).toContain('Somebody sits at a table.')
    // The same film again: everything is settled, and nobody has to watch it.
    expect((await reviewFilm(root, plan(shot('Wide')), film, watch)).seen).toBe('')
    expect(blind).toHaveLength(1)
  })
})

describe('judging a shot drawn by code', () => {
  const look = (mark: string, by: Judge): ReturnType<typeof lookAtDrawn> =>
    lookAtDrawn(root, { title: 'One · s1', file: 's1-code.mp4', mark, shot: 'shot 1.', pictures: ['a.jpg'], beside: [], plan: plan(shot('Map')) }, by)
  it('judges each rendering whole, and one that is the same picture no second time', async () => {
    expect((await look('a', judge(/^Movement/, [], 'severe'))).open).toContain('which hand')
    expect(wrongWith(root, 's1-code.mp4')).toContain('which hand')
    expect((await look('b', judge(null))).open).toBe('')
    expect(asked[PANEL]).toHaveLength(4)
    expect(told[PANEL]).toContain('judged before')
    expect(wrongWith(root, 's1-code.mp4')).toBeNull()
    await look('b', judge(null))
    expect(asked).toHaveLength(2 * PANEL)
  })
})

describe('judging what was made', () => {
  const made = (file: string, by: Judge): ReturnType<typeof lookAt> =>
    lookAt(
      root,
      {
        subject: 'image Mei',
        cast: true,
        title: 'Mei',
        prompt: 'Mei',
        files: [file],
        pictures: [file],
        heard: null,
        given: [],
        plan: plan(),
        shots: [],
        causes: [],
      },
      by,
    )
  it('is judged by several, each alone, and one more goes over all they found, also what only one of them saw', async () => {
    const claims: string[] = []
    const ways: string[] = []
    const panel: Judge = async (instructions, message, answer) => {
      if (instructions.startsWith(DOUBTS)) {
        claims.push(message.slice(message.indexOf('The faults, by')))
        const [hand, light] = [...message.matchAll(/^Fault (\d+), found by/gm)].map((m) => Number(m[1]))
        answer.take({
          verdicts: [
            { n: hand, found: 'six fingers', holds: false, weight: 'severe', noticed: 'She has six fingers.', mend: 'five fingers' },
            { n: light, found: 'the lamp is out', holds: true },
          ],
        })
        return
      }
      const me = ways.push(instructions)
      const verdict = (n: number): object => ({
        n,
        found: 'seen',
        holds: false,
        weight: me === 1 ? 'severe' : 'major',
        noticed: `Number ${me} says so.`,
        mend: 'that',
      })
      answer.take({
        verdicts: [...message.matchAll(/^(\d+)\. /gm)].map(([, n]) =>
          n === '1' || (n === '2' && me === 3) ? verdict(Number(n)) : { n: Number(n), found: 'well', holds: true },
        ),
      })
    }
    const { open, left } = await made('1.png', panel)
    expect(new Set(ways).size).toBe(PANEL)
    expect(claims).toHaveLength(1)
    expect(claims[0]).toMatch(/Fault 1, found by 3 of 3:(\n.*){9}\nFault 2, found by 1 of 3:/)
    expect(open).toContain('She has six fingers. five fingers')
    expect(open + left).not.toContain('says so')
  })
  it('goes on when one of several did not come through', async () => {
    let calls = 0
    const two: Judge = (...given) => (calls++ === 0 ? Promise.reject(new Error('gone')) : judge(/Light/, [], 'severe')(...given))
    expect((await made('1.png', two)).open).toContain('[severe]')
    expect(calls).toBe(PANEL + 1)
  })
  it('holds a wrong picture back until a right one is there or the user takes it', async () => {
    await made('1.png', judge(/Light/, [], 'severe'))
    expect(wrongWith(root, '1.png')).toContain('which hand')
    expect(letGo(root, '1.png')).toBe(true)
    expect(wrongWith(root, '1.png')).toBeNull()
    // What is major is shown to the user, and keeps only the full size waiting, until they take it as it is.
    await made('2.png', judge(/Light/))
    expect(wrongWith(root, '2.png')).toBeNull()
    expect(wrongWith(root, '2.png', true)).toContain('which hand')
    expect(letGo(root, '2.png')).toBe(true)
    expect(wrongWith(root, '2.png', true)).toBeNull()
    await made('3.png', judge(/Light/, [], 'minor'))
    expect(wrongWith(root, '3.png', true)).toBeNull()
  })
  it('holds a picture back for what the one who plays them found, until the director decides or it was turned down three times', async () => {
    const own = (file: string, by: Judge): ReturnType<typeof lookAt> =>
      lookAt(
        root,
        {
          subject: 'own Mei image Mei',
          cast: true,
          title: 'Mei',
          prompt: 'Mei',
          files: [file],
          pictures: [file],
          heard: null,
          given: [],
          plan: plan(),
          shots: [],
          causes: [],
          own: { name: 'Mei', about: 'You play Mei', of: 'picture' },
        },
        by,
      )
    await own('1.png', judge(/^My hair/, [], 'severe'))
    expect(told[0]).toContain('You play Mei')
    expect(wrongWith(root, '1.png')).toContain('which hand')
    expect(reviewsOf(root)).toMatchObject([{ title: 'Mei', by: 'Mei' }])
    expect(letGo(root, '1.png', true)).toBe(true)
    expect(wrongWith(root, '1.png')).toBeNull()
    await made('2.png', judge(/Light/, [], 'severe'))
    expect(letGo(root, '2.png', true)).toBe(false)
    for (const file of ['3.png', '4.png', '5.png']) await own(file, judge(/^My hair/, [], 'severe'))
    expect(wrongWith(root, '5.png')).toBeNull()
  })
  it('shows the judge of the words how the same pictures came out in clips made before', async () => {
    const looks = { cast: false, title: 'One', prompt: 'Mei', pictures: [], heard: null, given: [], plan: plan(), shots: [], causes: [] }
    await lookAt(root, { ...looks, subject: 'video s1', files: ['generated/a.mp4'] }, judge(null))
    noteMaker(root, 'generated/a.mp4', 'filming', ['bowl.png', 'renders/s1/cut-white-1.mp4'])
    mkdirSync(join(root, 'renders/looked'), { recursive: true })
    writeFileSync(join(root, 'renders/looked/a-1.jpg'), '')
    const seen = tryBefore(root, 'video s1', ['bowl.png', 'door.png'])
    expect(seen.files[0]).toMatch(/generated\/a\.mp4, .* made from bowl\.png too/)
    expect(seen.pictures).toEqual([expect.stringContaining('renders/looked/a-1.jpg')])
    // One that was made from other pictures says nothing about these.
    expect(tryBefore(root, 'video s1', ['door.png'])).toEqual({ files: [], pictures: [] })
    // Another scene made from the same picture shows what it brings as well.
    expect(tryBefore(root, 'video s2', ['bowl.png']).files).toEqual([expect.stringMatching(/a clip of this film, was made from bowl\.png too/)])
  })
  it('asks the user before a fourth try', async () => {
    const user = (goOn: boolean, said = ''): Judge => Object.assign(judge(null), { user: async () => ({ goOn, said }) })
    for (const file of ['1.png', '2.png']) await made(file, judge(/Light/, [], 'severe'))
    expect(await askBeforeNext(root, 'image Mei', user(true))).toBeNull()
    await made('3.png', judge(/Light/, [], 'severe'))
    expect(await askBeforeNext(root, 'image Mei', user(false, 'shorter hair'))).toContain('"shorter hair"')
    // Asked once, the next try is free.
    expect(await askBeforeNext(root, 'image Mei', user(false))).toBeNull()
    for (const file of ['4.png', '5.png', '6.png']) await made(file, judge(/Light/, [], 'severe'))
    expect(await askBeforeNext(root, 'image Mei', user(true))).toContain('takes 6.png as it is')
    expect(wrongWith(root, '6.png')).toBeNull()
  })
  it('has the director give another way before the user is asked, once, and tells the user what they advise', async () => {
    const user = vi.fn(async () => ({ goOn: true, said: '' }))
    const director = vi.fn(async ({ tried }: { tried?: string | undefined }) => (tried ? { advice: 'keep it' } : { way: 'film it from behind', advice: 'try' }))
    const asks: Judge = Object.assign(judge(null), { user, director })
    for (const file of ['1.png', '2.png', '3.png']) await made(file, judge(/Light/, [], 'severe'))
    expect(await askBeforeNext(root, 'image Mei', asks)).toContain('"film it from behind"')
    expect(user).not.toHaveBeenCalled()
    // The way is tried without anybody being asked again.
    expect(await askBeforeNext(root, 'image Mei', asks)).toBeNull()
    await made('4.png', judge(/Light/, [], 'severe'))
    expect(await askBeforeNext(root, 'image Mei', asks)).toContain('takes 4.png as it is')
    expect(director).toHaveBeenLastCalledWith(expect.objectContaining({ tried: 'film it from behind' }), undefined)
    expect(user).toHaveBeenCalledWith(expect.objectContaining({ advice: 'keep it' }), undefined)
    // The same for what is written: brought again unchanged, it is sent back with the same way.
    const bad = (): Judge => Object.assign(judge(/Camera/, [], 'severe'), { user, director })
    user.mockClear()
    for (const _ of [1, 2]) await reviewPlan(root, plan(shot('Wide')), bad())
    for (const _ of [1, 2]) expect((await reviewPlan(root, plan(shot('Wide')), bad())).open).toContain('film it from behind')
    expect(user).not.toHaveBeenCalled()
  })
  it('does not ask a user who has said what is wrong since the third try', async () => {
    const asked = vi.fn(async () => ({ goOn: false, said: '' }))
    const asks: Judge = Object.assign(judge(null), { user: asked })
    const say = (id: string, at: string): void =>
      appendChat(root, { id, agentId: 'director', from: 'user', text: 'The bag falls by itself.', attachments: [], at })
    say('before', '2026-01-01T00:00:00.000Z')
    const thrice = async (): Promise<void> => {
      for (const file of ['1.png', '2.png', '3.png']) await made(file, judge(/Light/, [], 'severe'))
    }
    await thrice()
    expect(await askBeforeNext(root, 'image Mei', asks)).toBeNull()
    expect(asked).toHaveBeenCalledTimes(1)
    await thrice()
    say('after', new Date(Date.now() + 1000).toISOString())
    expect(await askBeforeNext(root, 'image Mei', asks)).toBeNull()
    expect(asked).toHaveBeenCalledTimes(1)
  })
  it('counts the tries of one moment whatever each is called, and ends them once nothing severe is left', async () => {
    const still = 'renders/one/cam-c-frame-212.jpg'
    mkdirSync(join(root, 'renders/one'), { recursive: true })
    writeFileSync(join(root, still), 'as it is')
    const subject = (title: string): string => subjectOfMade(root, { title, from: ['generated/mei.png', still] }, 'image')
    const first = subject('Mei at the table')
    expect(subject('Mei at the table, bag mended')).toBe(first)
    const paint = (file: string, by: Judge): ReturnType<typeof lookAt> =>
      lookAt(
        root,
        {
          subject: first,
          cast: false,
          title: file,
          prompt: 'Mei',
          files: [file],
          pictures: [file],
          heard: null,
          given: [],
          plan: plan(),
          shots: [],
          causes: [],
        },
        by,
      )
    await paint('1.png', judge(/Light/))
    expect(await askBeforeNext(root, first, judge(null))).toBeNull()
    await paint('2.png', judge(/Light/))
    expect(await askBeforeNext(root, first, judge(null))).toContain('nothing severe is wrong with 2.png')
    // A new base picture is mended as long as something major is wrong with it, up to four in all.
    expect(await askBeforeNext(root, first, judge(null), undefined, undefined, true)).toBeNull()
    // What its review left is no reason; a clip made from it is, and so is the user having spoken.
    const again = (): ReturnType<typeof askBeforeNext> => askBeforeNext(root, first, judge(null), undefined, 'The lamp hangs too high')
    expect(await again()).toContain('nothing severe is wrong with 2.png')
    noteMaker(root, 'generated/Clip-1.mp4', 'filming', ['2.png'])
    expect(await again()).toBeNull()
    rmSync(join(root, '.forelens/made-by.jsonl'))
    expect(await again()).toContain('nothing severe is wrong with 2.png')
    appendChat(root, { id: 'u', agentId: 'filming', from: 'user', text: 'Lower the lamp.', attachments: [], at: new Date(Date.now() + 1000).toISOString() })
    expect(await again()).toBeNull()
    await paint('3.png', judge(/Light/, [], 'severe'))
    expect(await askBeforeNext(root, first, judge(null))).toContain('Leave 3.png out')
    writeFileSync(join(root, still), 'the camera moved')
    expect(subject('Mei at the table')).not.toBe(first)
  })
  it('has a picture drawn by code held against the set and the place before it goes into use', async () => {
    const at = (file: string): string => {
      mkdirSync(join(root, file, '..'), { recursive: true })
      writeFileSync(join(root, file), 'x')
      return file
    }
    const [still, door] = [at('renders/one/set-1-15259ce9.jpg'), at('renders/door.png')]
    noteMaker(root, still, 'filming')
    at('.forelens/x')
    const shop = { id: 'a', kind: 'location', label: 'Shop', name: 'Shop', media: 'image', step: 'ready', source: 'generated', trial: false, owner: null }
    writeFileSync(
      join(root, '.forelens/records.json'),
      JSON.stringify({
        scenes: [{ id: 'one', title: 'One', set: { name: 'Shop' } }],
        script: { sections: [] },
        assets: [
          { ...shop, url: 'forelens-file://project/generated/shop.png' },
          { ...shop, id: 'b', kind: 'reference', label: 'Door', name: 'Door', step: 'verifying', url: 'forelens-file://project/renders/door.png' },
        ],
        agents: [],
      }),
    )
    const studio = {
      text: (key: string) => key,
      bundle: () => ({ scene: { entities: { d: { kind: 'prop' } } }, names: { d: 'Door' }, shapes: { d: { size: [0.9, 2.1, 0.05] } } }),
    } as unknown as Studio
    const use = (by: Judge, file = door, more: object = {}): ReturnType<typeof notForUse> =>
      notForUse(root, studio, by, file, { title: 'Door', shows: 'Door', ...more }, 'filming')
    expect(await use(judge(/Light/, [], 'severe'))).toContain('severe')
    for (const given of [`The white model of "Shop": ${still}`, 'In use beside it: generated/shop.png', 'Door 0.9 x 2.1 x 0.05'])
      expect(told[0]).toContain(given)
    // Not looked at again until it is drawn again; what generate made was looked at when it came.
    expect(await use(judge(null))).toContain('severe')
    noteMaker(root, 'generated/door.png', 'filming', [])
    expect(await use(judge(null), 'generated/door.png')).toBeNull()
    expect(asked).toHaveLength(PANEL)
    // One an agent made itself and saved beside those is looked at too.
    expect(await use(judge(/Light/, [], 'severe'), at('generated/own.png'))).toContain('severe')
    expect(asked).toHaveLength(2 * PANEL)
    utimesSync(join(root, door), new Date(), new Date(Date.now() + 2000))
    expect(await use(judge(null))).toBeNull()
    expect(asked).toHaveLength(3 * PANEL)
    // Something major keeps it from taking the place of one that clips were made from, unless that one is worse.
    const larger = at('generated/larger.png')
    expect(await use(judge(/Light/), larger, { over: true })).toContain('major')
    expect(await use(judge(null), larger, { over: true, because: 'the one in use has two handles' })).toBeNull()
    expect(await use(judge(null), larger)).toBeNull()
    // What came from generate is held back by what was found then.
    writeFileSync(join(root, 'generated/came.png'), 'x')
    noteMaker(root, 'generated/came.png', 'filming', [])
    await lookAt(
      root,
      {
        subject: 'image Came',
        cast: true,
        title: 'Door',
        prompt: 'a door',
        files: ['generated/came.png'],
        pictures: ['generated/came.png'],
        heard: null,
        given: [],
        plan: plan(),
        shots: [],
        causes: [],
      },
      judge(/Light/, [], 'severe'),
    )
    expect(await use(judge(null), 'generated/came.png')).toContain('severe')
  })
  it('counts the views of a place painted over one still of its set, and takes the second when nothing severe is wrong with it', async () => {
    const still = 'renders/one/set-1-15259ce9.jpg'
    mkdirSync(join(root, 'renders/one'), { recursive: true })
    writeFileSync(join(root, still), 'the set')
    mkdirSync(join(root, '.forelens'), { recursive: true })
    writeFileSync(
      join(root, '.forelens/records.json'),
      JSON.stringify({ scenes: [{ id: 'one', title: 'One', set: { name: 'Shop' } }], script: { sections: [] }, assets: [], agents: [] }),
    )
    const from = [still, 'generated/shop.png']
    const view = subjectOfMade(root, { title: 'The shop', shows: 'Shop', from }, 'image')
    expect(subjectOfMade(root, { title: 'The floor of the shop', from }, 'image')).toBe(view)
    // So is one over a still of a shot without its people.
    const empty = 'renders/one/cut-frame-279-empty.jpg'
    writeFileSync(join(root, empty), 'the shot')
    expect(subjectOfMade(root, { title: 'The shop', shows: 'Shop', from: [empty] }, 'image')).toMatch(/^view renders\/one\/cut-frame-279-empty/)
    expect(subjectOfMade(root, { title: 'The shop', shows: 'Shop', from: [] }, 'image')).not.toBe(view)
    // The door drawn beside that still is no view of the shop.
    expect(subjectOfMade(root, { title: 'The door', shows: 'Door', from }, 'image')).toBe('image Door')
    const paint = (file: string, by: Judge): ReturnType<typeof lookAt> =>
      lookAt(
        root,
        {
          subject: view,
          cast: true,
          title: 'Shop',
          prompt: 'the shop',
          files: [file],
          pictures: [file],
          heard: null,
          given: [],
          plan: plan(),
          shots: [],
          causes: [],
        },
        by,
      )
    await paint('1.png', judge(/Light/))
    expect(await askBeforeNext(root, view, judge(null))).toBeNull()
    // Something severe is mended first.
    await paint('2.png', judge(/Light/, [], 'severe'))
    expect(await askBeforeNext(root, view, judge(null))).toBeNull()
    await paint('3.png', judge(/Light/))
    expect(await askBeforeNext(root, view, judge(null))).toContain('put the one that is more like it in use')
  })
  it('holds a moment against the place, the people and the other cameras of its scene, also when nobody names the scene', () => {
    const picture = (name: string, file: string, more: object = {}): object => ({
      id: file,
      kind: 'reference',
      label: name,
      source: 'generated',
      owner: null,
      step: 'ready',
      trial: false,
      media: 'image',
      name,
      url: `forelens-file://project/generated/${file}`,
      ...more,
    })
    const library = readLibrary({
      scenes: [
        { id: 'one', title: 'One', summary: 'Mei puts the bag down', set: { name: 'Shop' }, states: [] },
        { id: 'two', title: 'Two', set: { name: 'Yard' } },
      ],
      script: { sections: [] },
      assets: [
        picture('Shop', 'shop.png', { kind: 'location', base: true }),
        picture('Mei', 'mei.png', { base: true }),
        picture('bag', 'bag.png', { base: true }),
      ],
      agents: [{ boundEntityId: 'Mei' }],
    })
    expect(library.assets).toHaveLength(3)
    const from = ['renders/one/cam-c-frame-212.jpg', 'generated/mei.png']
    expect(scenesOfStills(library, from)).toEqual(['one'])
    mkdirSync(join(root, 'generated'), { recursive: true })
    const painted = (file: string, still: string): void => {
      writeFileSync(join(root, 'generated', file), '')
      noteMaker(root, `generated/${file}`, 'filming', [still])
    }
    painted('c-before.png', 'renders/one/cam-c-frame-200.jpg')
    // Mended on itself, it is still held against the still it was painted over.
    mkdirSync(join(root, 'renders/one'), { recursive: true })
    writeFileSync(join(root, 'renders/one/cam-c-frame-200.jpg'), '')
    expect(stillsBehind(root, ['generated/c-before.png'])).toEqual(['renders/one/cam-c-frame-200.jpg'])
    expect(stillsBehind(root, ['generated/c-before.png', 'renders/one/cam-c-frame-200.jpg'])).toEqual([])
    painted('d-1.png', 'renders/one/cam-d-frame-279.jpg')
    painted('d-2.png', 'renders/one/cam-d-frame-280.jpg')
    painted('yard.png', 'renders/two/cam-a-frame-0.jpg')
    expect(besideMoment(root, library, ['one'], ['Mei'], 'She lets go.', from).map((x) => x.file)).toEqual([
      'generated/mei.png',
      'generated/shop.png',
      'generated/bag.png',
      'generated/d-2.png',
    ])
  })
})

describe('a breakdown as it is written', () => {
  it('names what nothing reads', () => {
    const raw = { scenes: [{ title: 'One', acting: [{ shot: 1 }], shots: [{ title: 'Wide', acting: [{ who: 'Mei' }] }, shot('Close')] }] }
    expect(unreadIn(raw, BreakdownSchema.parse(raw))).toEqual(['scenes[0].acting', 'scenes[0].shots[0].acting'])
  })
})
