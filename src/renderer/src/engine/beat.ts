import MusicTempo from 'music-tempo'
import type { Beat } from '../../../shared/beat.js'

// The rate the sound is given at, and how far apart it is looked at: about a hundred times a second.
export const BEAT_RATE = 22050
const HOP = 220

// The beat of a sound; null when it is too short or nothing in it sets in. The library answers with its best guess for speech and noise as
// well, so how clear it is, is weighed here: how much of its strokes comes back after one beat, beyond what does after any other time.
export function beatIn(mono: Float32Array): Beat | null {
  // Too short to hear a beat in.
  if (mono.length < 4 * BEAT_RATE) return null
  let found: MusicTempo
  try {
    found = new MusicTempo(mono, { bufferSize: 1024, hopSize: HOP, timeStep: HOP / BEAT_RATE })
  } catch (e) {
    // It throws a sentence where it finds no strokes, or none that come back.
    if (typeof e === 'string') return null
    throw e
  }
  const flux = found.spectralFlux
  const sums = [0]
  for (const v of flux) sums.push(sums.at(-1)! + v)
  const strokes = flux.map((v, i) => {
    const [a, b] = [Math.max(0, i - 40), Math.min(flux.length, i + 40)]
    return Math.max(0, v - (sums[b]! - sums[a]!) / (b - a))
  })
  const returns = (lag: number): number => {
    let sum = 0
    for (let i = 0; i + lag < strokes.length; i++) sum += strokes[i]! * strokes[i + lag]!
    return sum / (strokes.length - lag)
  }
  const perMinute = Number(found.tempo)
  const beat = Math.round((60 * BEAT_RATE) / HOP / perMinute)
  // From 60 to 180 a minute.
  const every = Array.from({ length: 68 }, (_, i) => returns(33 + i))
  const usual = every.sort((a, b) => a - b)[every.length >> 1]!
  return { perMinute, clear: (Math.max(returns(beat - 1), returns(beat), returns(beat + 1)) - usual) / returns(0), at: found.beats }
}
