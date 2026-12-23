import { describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import { generationDetail, unnamedReferences, whoIsWhichColor } from '../film-tools.js'

const input = { prompt: 'The blue pillar in {{ref:videos:1}} is Lin in {{ref:images:1}}.', images: ['generated/lin.png', 'generated/letter.png'], videos: ['renders/s1/cut-white.mp4'], duration: 8 }
const text = (key: string, values: Record<string, string | number> = {}): string => `${key} ${values['n'] ?? ''}`.trim()

describe('the generation card', () => {
  it('names the files the prompt says nothing about', () => {
    expect(unnamedReferences(input)).toEqual(['{{ref:images:2}} (generated/letter.png)'])
    expect(unnamedReferences({ images: ['a.png'] })).toEqual([])
    expect(unnamedReferences({ prompt: 'a cat', image: 'a.png' })).toEqual([])
  })
  it('shows the whole prompt with the files by name, and the other parameters', () => {
    const shown = generationDetail(input, text)
    expect(shown).toContain('The blue pillar in [gen.ref.videos 1] is Lin in [gen.ref.images 1].')
    expect(shown).toContain('- gen.ref.images 2: [letter.png](generated/letter.png)')
    expect(shown).toContain('- duration: 8')
  })
  it('says which colour each person and thing has', () => {
    const b = readingSample()
    expect(whoIsWhichColor(b).split('; ')).toHaveLength(Object.keys(b.scene.entities).length)
    expect(whoIsWhichColor(b)).toMatch(/^blue (pillar|box): /)
  })
})
