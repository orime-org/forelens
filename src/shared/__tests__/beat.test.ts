import { describe, expect, it } from 'vitest'
import { BEAT_RATE, beatIn } from '../../renderer/src/engine/beat.js'
import { onBeat } from '../beat.js'

// Twenty seconds of soft noise with a stroke at each of these seconds.
let seed = 1
const noise = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
const sound = (strokes: number[]): Float32Array => {
  const out = Float32Array.from({ length: 20 * BEAT_RATE }, () => 0.01 * noise())
  for (const s of strokes) for (let i = 0; i < 2000; i++) out[Math.round(s * BEAT_RATE) + i]! += 0.6 * Math.exp(-i / 400) * noise()
  return out
}
const every = Array.from({ length: 38 }, (_, i) => 0.3 + i * 0.5)

describe('cuts and the beat under them', () => {
  const beat = beatIn(sound(every))!
  it('belong together when they fall on it, and not when they fall anywhere', () => {
    expect(beat.perMinute).toBeCloseTo(120, 0)
    const on = onBeat([1.3, 2.8, 4.3, 6.3, 7.8, 9.3, 11.3, 13.3], beat)
    expect(on).toMatchObject({ kind: 'on', on: 8, cuts: 8 })
    expect(onBeat([1.5, 2.8, 4.0, 6.5, 7.6, 9.3, 11.0, 13.1], beat).kind).toBe('off')
  })
  it('are not judged where there are few of them or no clear beat', () => {
    expect(onBeat([1.3, 2.8], beat).kind).toBe('few')
    expect(onBeat([1.3, 2.8, 4.3, 6.3, 7.8, 9.3], beatIn(sound([0.4, 1.9, 2.2, 4.7, 5.1, 7.9, 8.6, 9.1, 12.8, 13.3, 17.2]))).kind).toBe('unclear')
    expect(beatIn(new Float32Array(5 * BEAT_RATE))).toBeNull()
  })
})
