import { describe, expect, it } from 'vitest'
import { readingPulseFrames } from '../samples/reading.js'
import { decodeWav, encodeWav, pulseClip, scheduleSounds, soundRows, type Sound } from '../sound.js'

const sounds: Sound[] = [
  { id: 'music', track: 'music', file: 'music.wav', startFrame: 0 },
  { id: 'rustle', track: 'sfx', file: 'rustle.wav', startFrame: 84 },
  { id: 'line', track: 'dialogue', file: 'line.wav', startFrame: 120 },
]
const durations = { music: 10, rustle: 0.5, line: 2 }

describe('scheduleSounds', () => {
  it('delays clips that start later and starts a playing clip from its middle', () => {
    expect(scheduleSounds(sounds, durations, 72, 24)).toEqual([
      { id: 'music', delaySec: 0, offsetSec: 3 },
      { id: 'rustle', delaySec: 0.5, offsetSec: 0 },
      { id: 'line', delaySec: 2, offsetSec: 0 },
    ])
  })

  it('starts a clip that began after frame 0 from how far into it playback begins', () => {
    const at = (frame: number) => Object.fromEntries(scheduleSounds(sounds, durations, frame, 24).map((s) => [s.id, s.offsetSec]))
    expect(at(90).rustle).toBeCloseTo(6 / 24, 9)
    expect(at(125).line).toBeCloseTo(5 / 24, 9)
  })

  it('leaves out clips that have already ended', () => {
    expect(scheduleSounds(sounds, durations, 100, 24).map((s) => s.id)).toEqual(['music', 'line'])
  })

  it('leaves out a clip whose duration is unknown', () => {
    expect(scheduleSounds(sounds, { music: 10 }, 0, 24).map((s) => s.id)).toEqual(['music'])
  })
})

describe('soundRows', () => {
  it('gives one row per track in a fixed order, clipped to the scene', () => {
    expect(soundRows(sounds, durations, 24, 240)).toEqual([
      { track: 'dialogue', speaker: null, blocks: [{ label: 'line', startFrame: 120, endFrame: 168 }] },
      { track: 'sfx', speaker: null, blocks: [{ label: 'rustle', startFrame: 84, endFrame: 96 }] },
      { track: 'music', speaker: null, blocks: [{ label: 'music', startFrame: 0, endFrame: 240 }] },
    ])
  })
})

describe('soundRows with a missing file', () => {
  it('marks a clip whose length is unknown, one second wide', () => {
    expect(soundRows(sounds, { music: 10, line: 2 }, 24, 240)[1]).toEqual({
      track: 'sfx',
      speaker: null,
      blocks: [{ label: 'rustle', startFrame: 84, endFrame: 108, missing: true }],
    })
  })
})

describe('WAV files', () => {
  it('round-trips 16-bit mono PCM', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1])
    const { sampleRate, channel } = decodeWav(encodeWav(samples, 8000))
    expect(sampleRate).toBe(8000)
    expect([...channel].map((v) => Math.round(v * 100) / 100)).toEqual([0, 0.5, -0.5, 1, -1])
  })

  it('refuses bytes that are not a WAV file', () => {
    expect(() => decodeWav(new Uint8Array(64))).toThrow(/not a WAV file/)
  })

  it('makes a clip that opens with a loud pulse over a quiet body', () => {
    const clip = pulseClip(48000, 1, 440)
    const peak = (from: number, to: number): number => Math.max(...clip.slice(from, to).map(Math.abs))
    expect(clip.length).toBe(48000)
    expect(peak(0, 240)).toBeGreaterThan(0.8)
    expect(peak(480, 48000)).toBeLessThan(0.2)
  })

  it('repeats the pulse at a fixed period when asked, so a clip joined part-way still carries a marker', () => {
    const clip = pulseClip(48000, 3, 440, 1)
    const peak = (from: number, to: number): number => Math.max(...clip.slice(from, to).map(Math.abs))
    for (const second of [0, 1, 2]) expect(peak(second * 48000, second * 48000 + 240)).toBeGreaterThan(0.8)
    expect(peak(480, 48000)).toBeLessThan(0.2)
    expect(peak(48480, 96000)).toBeLessThan(0.2)
  })

  it('lists every pulse frame of the reading sample: clip starts and the per-second markers of the room tone and the line', () => {
    // The rustle starts with the unfolding and the line 12 frames into the reading: 176 and 220.
    expect(readingPulseFrames()).toEqual([0, 24, 48, 72, 96, 120, 144, 168, 176, 192, 216, 220, 240, 244, 264])
  })
})
