import { describe, expect, it } from 'vitest'
import { lackingIn, orderText } from '../scene-order.js'
import type { Library } from '../../shared/workspace/pictures.js'

const file = (name: string, media: 'image' | 'audio', kind: 'location' | 'reference' = 'reference'): Library['assets'][number] => ({
  id: `${name}-${media}`,
  kind,
  owner: null,
  label: name,
  name,
  url: `forelens-file://project/generated/${name}.${media === 'image' ? 'png' : 'mp3'}`,
  media,
  source: 'generated',
  step: 'ready',
  trial: false,
})
const scene = (id: string, place: string, who: string[]): Library['scenes'][number] => ({
  id,
  title: id,
  set: { name: place },
  acting: who.map((name) => ({ shot: 1, name, does: '', feels: '' })),
})
const says = (sceneId: string, name: string): unknown => ({
  id: sceneId,
  sceneId,
  heading: sceneId,
  blocks: [
    { id: 'c', type: 'character', text: name },
    { id: 'd', type: 'dialogue', text: 'Here.' },
  ],
})
const library = (...assets: Library['assets']): Library => ({
  scenes: [scene('one', 'Yard', ['Mei']), scene('two', 'Yard', []), scene('five', 'Shop', ['Mei', 'Bo'])],
  script: { sections: [says('one', 'Mei'), says('five', 'Mei')] } as unknown as Library['script'],
  assets,
  agents: [{ boundEntityId: 'Mei' }, { boundEntityId: 'Bo' }],
})

describe('the order of the scenes', () => {
  const lacks = (l: Library, usable = (_: string): boolean => true): string[][] => l.scenes.map((s) => lackingIn(l, s.id, [], usable))
  it('has a scene wait for who and what is in it, and for nothing of the others', () => {
    const [mei, voice, bo, yard, shop] = [
      file('Mei', 'image'),
      file('Mei', 'audio'),
      file('Bo', 'image'),
      file('Yard', 'image', 'location'),
      file('Shop', 'image', 'location'),
    ]
    expect(lacks(library(yard, shop))).toEqual([
      ['the picture of Mei', 'the voice of Mei'],
      [],
      ['the picture of Mei', 'the picture of Bo', 'the voice of Mei'],
    ])
    // Made once, for the first and the last alike; the last waits on for somebody who is only in it.
    expect(lacks(library(yard, shop, mei, voice))).toEqual([[], [], ['the picture of Bo']])
    expect(lacks(library(yard, shop, mei, voice, bo))).toEqual([[], [], []])
    expect(lacks(library(yard, shop, mei, voice, bo), (f) => f !== 'generated/Mei.mp3')).toEqual([['the voice of Mei'], [], ['the voice of Mei']])
  })
  it('names what can go now, whatever its place in the film, and what holds up most scenes first', () => {
    const text = orderText([
      { title: 'One', lacks: ['the voice of Mei'], whiteModel: true },
      { title: 'Two', lacks: [], whiteModel: true },
      { title: 'Three', lacks: [], whiteModel: false },
      { title: 'Five', lacks: ['the picture of Bo', 'the voice of Mei'], whiteModel: true },
    ])
    expect(text).toContain('now, side by side: Two.')
    expect(text).toContain('- Three: its own white model')
    expect(text).toContain('come first: the voice of Mei (One, Five).\n')
    expect(orderText([])).toBe('')
  })
})
