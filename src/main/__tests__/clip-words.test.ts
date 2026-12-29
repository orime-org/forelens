import { describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import { roomFor, unnamedReferences } from '../clip-input.js'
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
