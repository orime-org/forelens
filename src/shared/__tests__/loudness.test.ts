import { describe, expect, it } from 'vitest'
import { duckOf, levelOf, levelsAmong, limit, loudnessOf, peakOf, ratio, saidIn, spokenSpans, together } from '../loudness.js'

const RATE = 48000
// A tone of these decibels below the loudest a file holds, for each stretch of seconds one level.
const tone = (...stretches: [seconds: number, decibels: number][]): Float32Array => {
  const levels = stretches.flatMap(([s, d]) => Array.from({ length: Math.round(s * RATE) }, () => ratio(d)))
  return Float32Array.from(levels, (l, i) => l * Math.sin((2 * Math.PI * 997 * i) / RATE))
}

describe('how loud a sound is', () => {
  it('reads the tones of the standard as the standard does', () => {
    const quiet = tone([5, -23])
    expect(loudnessOf([quiet, quiet], RATE)).toBeCloseTo(-23, 1)
    expect(loudnessOf([tone([5, 0])], RATE)).toBeCloseTo(-3.01, 1)
    expect(loudnessOf([quiet, quiet], RATE, [{ from: 1, to: 3 }])).toBeCloseTo(-23, 1)
  })
  it('leaves pauses out, and hears nothing in silence or in too short a sound', () => {
    const t = tone([5, -23], [5, -60], [5, -23])
    expect(loudnessOf([t, t], RATE)).toBeCloseTo(-23, 0)
    expect(loudnessOf([new Float32Array(RATE * 2)], RATE)).toBeNull()
    expect(loudnessOf([tone([0.2, -20])], RATE)).toBeNull()
  })
  it('gives the same at another sample rate', () => {
    const t = Float32Array.from({ length: 44100 * 3 }, (_, i) => ratio(-20) * Math.sin((2 * Math.PI * 997 * i) / 44100))
    expect(loudnessOf([t, t], 44100)).toBeCloseTo(-20, 1)
  })
})

describe('how high a sound goes', () => {
  it('leaves out a click, not what lasts', () => {
    const sound = new Float32Array(48_000).fill(0.25)
    sound[100] = 1
    expect(peakOf([sound])).toBe(0.25)
    sound.fill(-0.75, 200, 300)
    expect(peakOf([sound])).toBe(0.75)
    expect(peakOf([new Float32Array(100)])).toBe(0)
  })
})

describe('the level of a film', () => {
  const both = (t: Float32Array): Float32Array[] => [t, t]
  it('brings its voices to one loudness, whatever is louder or quieter around them', () => {
    const quiet = levelOf(both(tone([2, -50], [3, -28], [2, -50])), RATE, [{ from: 2, to: 5 }])!
    expect(quiet).toBeCloseTo(10, 0)
    expect(levelOf(both(tone([5, -12])), RATE, [{ from: 1, to: 4 }])).toBeCloseTo(-6, 0)
  })
  it('moves a film no further than twelve decibels, and not by a line that is said elsewhere than planned', () => {
    expect(levelOf(both(tone([5, -45])), RATE, [{ from: 1, to: 4 }])).toBe(12)
    expect(levelOf(both(tone([3, -20], [3, -50])), RATE, [{ from: 3, to: 6 }])).toBeCloseTo(2, 0)
  })
  it('says nothing of a film nobody speaks in, which then goes with the others', () => {
    expect(levelOf(both(tone([5, -20])), RATE, [])).toBeNull()
    expect(levelsAmong([4, null, -2, 1])).toEqual([4, 1, -2, 1])
    expect(levelsAmong([null, null])).toEqual([0, 0])
  })
  it('turns music down under a voice only as far as it has to go', () => {
    expect(duckOf(both(tone([5, -18])), RATE, 0)).toBeCloseTo(-10, 0)
    expect(duckOf(both(tone([5, -18])), RATE, -20)).toBe(0)
  })
})

describe('the seconds in which somebody speaks', () => {
  it('takes each line as long as saying it takes, and lets music rest between two that follow each other', () => {
    const line = (id: string, startFrame: number, text: string) => ({ id, track: 'dialogue' as const, text, startFrame })
    const spans = spokenSpans([line('b', 96, '好的好的'), { id: 'm', track: 'music', file: 'm.wav', startFrame: 0 }, line('a', 24, '你先把门关上吧')], 24)
    expect(spans.map((s) => [s.from.toFixed(2), s.to.toFixed(2)])).toEqual([
      ['0.70', '3.25'],
      ['3.70', '5.50'],
    ])
    expect(together(spans)).toEqual([{ from: spans[0]!.from, to: spans[1]!.to }])
    expect(together([spans[0]!, { from: 9, to: 10 }])).toHaveLength(2)
  })
})

it('finds the stretch of a voice in which something is said, and nothing in silence', () => {
  const t = tone([1, -90], [0.5, -20], [1, -90])
  const said = saidIn([t], RATE, { from: 0.2, to: 2.5 })!
  expect(said.from).toBeCloseTo(0.85, 1)
  expect(said.to).toBeCloseTo(1.65, 1)
  expect(saidIn([t], RATE, { from: 1.6, to: 2.5 })).toBeNull()
})

it('holds a sound that would be too loud under what a file can take and leaves the rest of it alone', () => {
  const t = tone([1, -20], [0.5, 6], [1, -20])
  const before = t.slice()
  limit([t], RATE)
  expect(t.reduce((m, x) => Math.max(m, Math.abs(x)), 0)).toBeLessThanOrEqual(ratio(-1.5) + 1e-6)
  expect(t.subarray(0, RATE * 0.9)).toEqual(before.subarray(0, RATE * 0.9))
  expect(t.subarray(RATE * 1.7)).toEqual(before.subarray(RATE * 1.7))
})
