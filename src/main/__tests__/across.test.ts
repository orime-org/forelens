import { describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import { colorsOf } from '../../shared/entity-colors.js'
import { acrossOf } from '../across.js'
import { changesOf } from '../scene-review.js'
import { strangers, whoIsWhichColor } from '../scene-words.js'

const places = (at: Record<string, [number, number]>) => ({
  seen: () => Object.fromEntries(Object.keys(at).map((id) => [id, 50])),
  place: (_: number, id: string) => ({ across: at[id]![0], deep: at[id]![1], faces: '' }),
})
const told = (at: Record<string, [number, number]>, extras: string[] = []): string => {
  const b = readingSample()
  return acrossOf({ ...b, names: {} }, Object.keys(at), (id) => extras.includes(id), places(at))[0] ?? ''
}

describe('who is where from left to right', () => {
  it('goes by the picture, and tells who is behind whom when neither is left of the other', () => {
    expect(told({ lin: [70, 2], mei: [20, 3], tao: [71, 5] })).toBe('shot 1, from the left edge of the picture to the right: mei, tao behind lin.')
  })
  it('tells extras as one, where they are', () => {
    expect(told({ lin: [10, 2], mei: [90, 2], a: [40, 5], c: [46, 5], d: [52, 5] }, ['a', 'c', 'd'])).toBe(
      'shot 1, from the left edge of the picture to the right: lin, extras, mei.',
    )
  })
  it('says nothing of one alone', () => {
    expect(told({ lin: [10, 2] })).toBe('')
  })
})

describe('the colours of extras', () => {
  it('is grey for all of them and for nobody else', () => {
    const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`p${i}`, { kind: 'character', ...(i % 2 ? { extra: true as const } : {}) }]))
    const colors = colorsOf({ ...many, table: { kind: 'prop' }, chair: { kind: 'prop' }, bench: { kind: 'prop' }, lamp: { kind: 'prop' } })
    const grey = colors['p1']
    for (const [id, c] of Object.entries(colors)) expect(c === grey, id).toBe(many[id]?.extra === true)
    expect(new Set(Object.values(colors)).size).toBe(6 + 4 + 1)
  })
})

describe('a scene with an extra in it', () => {
  const b = readingSample()
  b.scene.entities['lin']!.extra = true

  it('tells of the extra together with the others only, and by name for the pictures they are painted into', () => {
    const { framed, relations } = changesOf(b)
    expect([...framed.filter((c) => !c.includes('from the left edge')), ...relations.filter((c) => /: [^,]*\(lin\)/.test(c))].join()).not.toContain('(lin)')
    expect(framed.join()).toContain('(mei)')
  })
  it('calls them the grey pillars and misses no actor for them', () => {
    expect(whoIsWhichColor(b)).toMatch(/; 1 grey pillars: the extras$/)
    expect(strangers(b, { agents: [{ boundEntityId: 'mei' }] })).not.toContain('lin')
  })
})
