import { describe, expect, it } from 'vitest'
import { measuredWords, unevenIn, type Measured } from '../frames-measured.js'

const FPS = 24
// The picture after a cut is as far from the one before the cut as the cut's own.
const film = (steps: Record<number, [number, number]>, frames = 72): Measured =>
  Array.from({ length: frames }, (_, i) => ({ at: (i + 1) / FPS, step: steps[i + 1]?.[0] ?? 1, over: steps[i + 1]?.[1] ?? 1.5 }))

describe('what the program measures in a clip', () => {
  it('finds a cut, and neither a lamp going out nor a stretch in which everything moves fast', () => {
    const fast = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [50 + i, [24, 30] as [number, number]]))
    expect(unevenIn(film({ 24: [60, 60], 25: [1, 60], 40: [15, 16], ...fast })).cuts).toEqual([1])
  })

  it('tells a picture that flashes up from a cut', () => {
    expect(unevenIn(film({ 24: [60, 60], 25: [60, 1], 26: [1, 60] }))).toEqual({ cuts: [], flashes: [1], still: [] })
  })

  it('finds where the picture stands still, and not a drawing held for two frames', () => {
    const held = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [25 + i, [0, 0] as [number, number]]))
    expect(unevenIn(film({ ...held, 60: [0, 1] })).still).toEqual([[1, 1.5]])
  })

  it('says which cut nobody asked for and which one is missing', () => {
    const words = measuredWords(film({ 24: [60, 60], 25: [1, 60], 48: [50, 50], 49: [1, 50] }), [1.1, 2.6])
    expect(words).toContain('it cuts at 1.00, 2.00 s, the white model at 1.10, 2.60 s')
    expect(words).toContain('Nothing asked for a cut at 2.00 s')
    expect(words).toContain('None was found near 2.60 s')
    expect(measuredWords(film({}), null)).toBe('Measured by the program, not guessed from pictures: it has no cut.')
  })
})
