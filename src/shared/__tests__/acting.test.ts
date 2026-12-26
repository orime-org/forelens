import { describe, expect, it } from 'vitest'
import { actingGaps, feelingProblem } from '../workspace/acting.js'
import type { Script } from '../workspace/records.js'

const scene = (acting: { shot: number; name: string; does: string; feels: string }[], more = {}) => ({
  id: 's1',
  title: 'Letter',
  summary: 'She waits.\n1. Wide\n2. Hand',
  acting,
  set: null,
  ...more,
})
const script = { sections: [{ sceneId: 's1', blocks: [{ type: 'character', text: 'Mei' }] }] } as Script
const cast = [{ boundEntityId: 'Mei' }, { boundEntityId: '林' }, {}]

describe('what everyone feels', () => {
  it('lists what the plan leaves open, and nothing for a shot said to be empty of people', () => {
    expect(actingGaps([scene([{ shot: 1, name: 'Mei', does: 'sits', feels: ' ' }])], script)).toEqual([
      'Scene 1 "Letter": shot 1: what Mei feels; shot 2: who is seen, what they do and feel',
    ])
    expect(actingGaps([scene([{ shot: 1, name: 'Mei', does: 'sits', feels: 'calm' }], { nobodyIn: [2] })], script)).toEqual([])
    expect(actingGaps([scene([], { summary: 'She waits.' })], script)[0]).toContain('no shots are planned yet')
    expect(actingGaps([scene([], { summary: 'Rain.' })], { sections: [] })).toEqual([])
  })

  const library = {
    scenes: [
      scene([
        { shot: 1, name: 'Mei', does: 'sits', feels: 'calm' },
        { shot: 2, name: 'Mei', does: 'reads', feels: 'afraid' },
      ]),
    ],
    agents: cast,
  }
  const clip = { scenes: ['s1'], people: ['Mei', 'Attic'], absent: [] as string[], whole: true }
  const prompt = 'Mei, calm,  her shoulders low.\nThen fear: her eyes stop.'

  it('turns down a clip until each shot of each person has its feeling in the words of the prompt', () => {
    expect(feelingProblem(library, clip, { prompt }, undefined)).toContain('Say in `feelings`')
    expect(feelingProblem(library, clip, { prompt }, [{ name: 'Mei', shot: 1, words: 'calm' }])).toContain('Mei in shot 2 ("afraid")')
    expect(
      feelingProblem(library, clip, { prompt }, [
        { name: 'Mei', shot: 1, words: 'calm' },
        { name: 'Mei', shot: 2, words: 'terror' },
      ]),
    ).toContain('not in the prompt: "terror"')
    expect(
      feelingProblem(library, clip, { prompt }, [
        { name: 'Mei', shot: 1, words: 'calm, her shoulders low. Then' },
        { name: 'Mei', shot: 2, words: 'fear' },
      ]),
    ).toBeNull()
    expect(feelingProblem({ ...library, scenes: [scene([])] }, clip, { prompt }, [])).toContain('does not say what they feel: Mei in s1')
  })

  it('counts whoever a picture or a sound names, unless they are only spoken of', () => {
    const one = { scenes: [], people: [], absent: [] as string[], whole: false }
    expect(feelingProblem(library, one, { prompt: '桌边的林看着信' }, [])).toContain('leaves out: 林')
    expect(feelingProblem(library, { ...one, absent: ['林'] }, { prompt: '给林的信' }, [])).toBeNull()
    expect(feelingProblem(library, one, { text: 'Meiling waits' }, [])).toBeNull()
    expect(feelingProblem(library, one, { audio: 'a.wav' }, undefined)).toBeNull()
  })
})
