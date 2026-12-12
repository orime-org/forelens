import { scheduleSounds, type Sound } from '../../../shared/sound.js'
import { playbackFrame } from '../../../shared/timeline.js'

export type SoundBuffers = Record<string, AudioBuffer>

export async function loadSoundBuffers(ctx: BaseAudioContext, sounds: Sound[], read: (file: string) => Promise<Uint8Array>): Promise<SoundBuffers> {
  const entries = await Promise.all(sounds.map(async (s) => [s.id, await ctx.decodeAudioData((await read(s.file)).slice().buffer)] as const))
  return Object.fromEntries(entries)
}

export const durationsOf = (buffers: SoundBuffers): Record<string, number> =>
  Object.fromEntries(Object.entries(buffers).map(([id, b]) => [id, b.duration]))

// Starts every clip for playback from `fromFrame`, with `fromFrame` sounding at audio-clock time `at`.
// Returns a function that stops them all.
export function startSounds(ctx: BaseAudioContext, destination: AudioNode, sounds: Sound[], buffers: SoundBuffers, fps: number, fromFrame: number, at: number): () => void {
  const sources = scheduleSounds(sounds, durationsOf(buffers), fromFrame, fps).map((s) => {
    const source = ctx.createBufferSource()
    source.buffer = buffers[s.id]!
    source.connect(destination)
    source.start(at + s.delaySec, s.offsetSec)
    return source
  })
  return () => {
    for (const source of sources) {
      source.stop()
      source.disconnect()
    }
  }
}

// The frame to show now. The picture follows the audio clock minus the time sound takes to reach the speakers
// (design 6.6), so what is seen and what is heard line up.
export function audioClockFrame(ctx: AudioContext, startTime: number, fromFrame: number, fps: number, lengthFrames: number): { frame: number; ended: boolean } {
  const heard = Math.max(startTime, ctx.currentTime - (ctx.outputLatency || 0))
  return playbackFrame({ fromFrame, startedAtMs: startTime * 1000, nowMs: heard * 1000, fps, lengthFrames })
}

// All three tracks mixed into one stereo buffer as long as the scene, for export.
export async function mixSounds(sounds: Sound[], buffers: SoundBuffers, fps: number, lengthFrames: number, sampleRate: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.round((lengthFrames / fps) * sampleRate), sampleRate)
  startSounds(ctx, ctx.destination, sounds, buffers, fps, 0, 0)
  return ctx.startRendering()
}
