import type { SceneBundle } from '../../../shared/scene-file.js'
import { scheduleSounds, type Sound } from '../../../shared/sound.js'

export type SoundBuffers = Record<string, AudioBuffer>

// A clip that cannot be read or decoded is left out; the scene still opens without it, and the timeline marks it.
export async function loadSoundBuffers(ctx: BaseAudioContext, sounds: Sound[], read: (file: string) => Promise<Uint8Array>): Promise<SoundBuffers> {
  const results = await Promise.allSettled(sounds.map(async (s) => ctx.decodeAudioData((await read(s.file)).slice().buffer)))
  const buffers: SoundBuffers = {}
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') buffers[sounds[i]!.id] = r.value
  })
  return buffers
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
  const frame = fromFrame + Math.floor((heard - startTime) * fps)
  return frame >= lengthFrames ? { frame: lengthFrames - 1, ended: true } : { frame, ended: false }
}

// Sounds start a little after the press, so the first scheduled sample is never already in the past.
const START_LEAD_SEC = 0.05

export interface Playback {
  // Audio-clock time at which `fromFrame` sounds.
  startTime: number
  stop(): void
}

// Plays from `fromFrame`: every clip goes to `destination`, and on each displayed frame `onFrame` gets the frame the
// audio clock says is being heard. The app and the S3 measurement both play through here.
export function startPlayback(
  ctx: AudioContext,
  destination: AudioNode,
  bundle: Pick<SceneBundle, 'sounds' | 'fps' | 'scene'>,
  buffers: SoundBuffers,
  fromFrame: number,
  onFrame: (p: { frame: number; ended: boolean }) => void,
): Playback {
  const startTime = ctx.currentTime + START_LEAD_SEC
  const stopSounds = startSounds(ctx, destination, bundle.sounds, buffers, bundle.fps, fromFrame, startTime)
  let id = requestAnimationFrame(function tick() {
    const p = audioClockFrame(ctx, startTime, fromFrame, bundle.fps, bundle.scene.lengthFrames)
    onFrame(p)
    if (!p.ended) id = requestAnimationFrame(tick)
  })
  return {
    startTime,
    stop() {
      cancelAnimationFrame(id)
      stopSounds()
    },
  }
}

// All three tracks mixed into one stereo buffer as long as the scene, for export.
export async function mixSounds(sounds: Sound[], buffers: SoundBuffers, fps: number, lengthFrames: number, sampleRate: number): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.round((lengthFrames / fps) * sampleRate), sampleRate)
  startSounds(ctx, ctx.destination, sounds, buffers, fps, 0, 0)
  return ctx.startRendering()
}
