import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lackingOf, readRegister, keepRegister } from '../register.js'
import { asksOf, thingsWay } from '../owners.js'
import { clipStates } from '../clip-states.js'
import { THINGS, DIRECTOR } from '../../shared/review.js'

const piece = (name: string, state?: string) => ({
  name,
  ...(state ? { state } : {}),
  colour: 'deep blue',
  material: 'cloth',
  size: '0.5 x 1 x 0.5 m',
  from: 'generated/room.png',
  picture: `renders/register/${name}.jpg`,
})

describe('the register of places and things', () => {
  it('names what a clip shows and nobody has registered, state by state', () => {
    const root = mkdtempSync(join(tmpdir(), 'register-'))
    expect(readRegister(root).pieces).toEqual([])
    keepRegister(root, { pieces: [piece('Chair')], places: [{ name: 'Study', light: 'from the window', ambience: 'rain' }] })
    const state = { name: 'Lamp', state: 'on', changes: 'it shines', stays: 'its shade', shots: undefined, of: undefined, pictured: undefined }
    const library = { assets: [], scenes: [{ id: 'one', states: [state] }] } as never
    expect(lackingOf(library, readRegister(root), ['Chair'], ['one'])).toEqual([])
    expect(lackingOf(library, readRegister(root), ['Chair', 'Desk'], ['one']).join()).toContain('Desk')
    expect(lackingOf(library, { pieces: [piece('Lamp')], places: [] }, ['Lamp'], ['one']).join()).toContain('on')
    expect(lackingOf(library, { pieces: [piece('Lamp'), piece('Lamp', 'on')], places: [] }, ['Lamp'], ['one'])).toEqual([])
    // Two states that only place it somewhere else are the one thing to register.
    const moved = (at: string) => ({ ...state, name: 'Cup', state: at, pictured: false })
    const twice = { assets: [], scenes: [{ id: 'one', states: [moved('on the desk'), moved('on the floor')] }] } as never
    expect(lackingOf(twice, { pieces: [], places: [] }, ['Cup'], ['one'])).toEqual(['Cup'])
  })
  it('asks everybody about what is theirs, and nothing about the sound of a silent clip', () => {
    expect(asksOf({ name: THINGS, of: 'clip' }).length - asksOf({ name: THINGS, of: 'clip' }, false).length).toBe(1)
    expect(asksOf({ name: 'Mei', of: 'clip' }).length - asksOf({ name: 'Mei', of: 'clip' }, false).length).toBe(1)
    expect(asksOf({ name: DIRECTOR, of: 'clip' }, false)).toEqual(asksOf({ name: DIRECTOR, of: 'clip' }))
    expect(asksOf({ name: THINGS, of: 'clip', also: ['The chair'] })).toContain('The chair')
    for (const of of ['look', 'way', 'picture', 'white', 'words', 'film'] as const) expect(asksOf({ name: THINGS, of }).length).toBeGreaterThan(2)
  })
  it('tells the one who has the things their way through the film, without the states of people', () => {
    const state = (name: string) => ({ name, state: 'wet', changes: 'dark with water', stays: 'its cut' })
    const scene = {
      title: 'One',
      place: 'Study',
      light: 'dusk',
      music: '',
      shots: [{ acting: [{ name: 'Mei' }] }],
      states: [state('Mei'), state('Coat')],
      things: null,
    }
    const way = thingsWay({ scenes: [scene] } as never)
    expect(way).toContain('Coat is "wet"')
    expect(way).not.toContain('Mei')
  })
  it('says of a finished clip whether it is looked at or wrong, and nothing of one that passed', () => {
    const root = mkdtempSync(join(tmpdir(), 'clip-states-'))
    mkdirSync(join(root, '.forelens/reviews'), { recursive: true })
    const clip = (n: number) => ({ videoUrl: `forelens-file://project/generated/${n}.mp4` })
    writeFileSync(join(root, '.forelens/records.json'), JSON.stringify({ generations: [clip(1), clip(2), clip(3)] }))
    writeFileSync(
      join(root, '.forelens/generating.json'),
      JSON.stringify([{ id: 't', title: 'x', agentId: 'filming', got: { report: '', files: ['generated/1.mp4'] } }]),
    )
    const fault = { text: 'The chair', found: 'green', weight: 'severe', mend: 'blue' }
    const review = { stage: 'clip', title: 'x', history: [], left: [fault], rounds: 1, verdicts: {}, by: THINGS, files: ['generated/2.mp4'] }
    writeFileSync(join(root, '.forelens/reviews/made-a.json'), JSON.stringify(review))
    expect(clipStates(root)).toEqual([
      { file: 'generated/1.mp4', state: 'judging' },
      { file: 'generated/2.mp4', state: 'wrong' },
    ])
  })
})
