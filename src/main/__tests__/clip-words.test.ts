import { describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import { neverShown, roomFor, unnamedReferences } from '../clip-input.js'
import { whoIsWhichColor } from '../scene-words.js'

const input = {
  prompt: 'The blue pillar in {{ref:videos:1}} is Lin in {{ref:images:1}}.',
  images: ['generated/lin.png', 'generated/letter.png'],
  videos: ['renders/s1/cut-white.mp4'],
  duration: 8,
}

describe('what goes with a clip', () => {
  it('names the files the prompt says nothing about', () => {
    expect(unnamedReferences(input)).toEqual(['{{ref:images:2}} (generated/letter.png)'])
    expect(unnamedReferences({ images: ['a.png'] })).toEqual([])
    expect(unnamedReferences({ prompt: 'a cat', image: 'a.png' })).toEqual([])
  })
  it('says which colour each person and thing has', () => {
    const b = readingSample()
    expect(whoIsWhichColor(b).split('; ')).toHaveLength(Object.keys(b.scene.entities).length)
    // People have the first colours, and keep them when something is put before them.
    const people = (x: typeof b): string[] =>
      whoIsWhichColor(x)
        .split('; ')
        .filter((l) => l.includes(' pillar: '))
    expect(people(b)[0]).toMatch(/^blue pillar: /)
    const more = structuredClone(b)
    const shelf = Object.values(b.scene.entities).find((e) => e.kind !== 'character')!
    more.scene.entities = { shelf, ...more.scene.entities }
    expect(people(more)).toEqual(people(b))
  })
})

describe('the room for the words of a clip', () => {
  it('counts a Chinese character as one and two English words as one, without spoken lines and file marks', () => {
    expect(roomFor('{{ref:images:1}}回头挥手。她说："慢点骑。"', 6)).toEqual({ is: 6, most: 500 })
    expect(roomFor('Lin looks back over her left shoulder: "Ride slowly."', 6)).toEqual({ is: 4, most: 500 })
  })
  it('gives more room to a longer clip', () => {
    expect(roomFor('', 10).most).toBe(500)
    expect(roomFor('', 15).most).toBe(750)
  })
})

describe('words that mean nothing to a model', () => {
  it('names other scenes, colour codes and camera figures', () => {
    expect(neverShown('Warm light, 2700K, wall #a1b2c3, f/2.8, ISO 800, the coat as in scene 2.')).toEqual(['#a1b2c3', '2700K', 'f/2.8', 'ISO 800', 'scene 2'])
    expect(neverShown('他穿着跟上一场一样的外套，灯跟第2场相同')).toEqual(['上一场', '第2场'])
  })
  it('leaves alone what is spoken or read, file marks, and words that only look alike', () => {
    expect(neverShown('He says: "See you in scene 2." The sign reads “第3场”. {{ref:images:1}} 下了一场雨，第一场雪')).toEqual([])
    expect(neverShown('A 4K monitor in the scene; the shot before shows 2 people.')).toEqual([])
  })
})
