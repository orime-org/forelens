import { z } from 'zod'
import { timedStart } from './operations.js'

export const SOUND_TRACKS = ['dialogue', 'narration', 'sfx', 'music'] as const
export type SoundTrack = (typeof SOUND_TRACKS)[number]

// A clip placed on one of the sound tracks; the file lives in the project's audio/ folder. A line of dialogue or
// narration has its words, and is read out by the computer's voice until it has a file.
export const SoundSchema = z.object({
  id: z.string().min(1),
  track: z.enum(SOUND_TRACKS),
  file: z
    .string()
    .regex(/^[A-Za-z0-9_-]+\.(wav|mp3|m4a|flac|ogg)$/, 'must be a plain .wav, .mp3, .m4a, .flac or .ogg file name')
    .optional(),
  text: z.string().min(1).optional(),
  // Who says it, named as in the script.
  speaker: z.string().min(1).optional(),
  // Which of the computer's voices reads it.
  voice: z.enum(['female', 'male']).optional(),
  startFrame: z.number().int().nonnegative(),
})
export type Sound = z.infer<typeof SoundSchema>
// A clip as it is written: it may start with or after an action, so a line or a rustle follows what it goes with.
export const WrittenSoundSchema = SoundSchema.extend({ startFrame: SoundSchema.shape.startFrame.optional(), ...timedStart })
export type WrittenSound = z.infer<typeof WrittenSoundSchema>

export interface ScheduledSound {
  id: string
  delaySec: number
  offsetSec: number
}

// What to start when playback begins at `frame`: clips ahead start after a delay, a clip already playing starts
// from its middle, finished clips and clips whose length is unknown are left out.
export function scheduleSounds(sounds: Sound[], durationsSec: Record<string, number>, frame: number, fps: number): ScheduledSound[] {
  return sounds.flatMap((s) => {
    const duration = durationsSec[s.id]
    if (duration === undefined) return []
    const offsetSec = Math.max(0, (frame - s.startFrame) / fps)
    if (offsetSec >= duration) return []
    return [{ id: s.id, delaySec: Math.max(0, (s.startFrame - frame) / fps), offsetSec }]
  })
}

// About how long saying a line takes: some four characters a second in Chinese, Japanese and Korean, fifteen letters in others.
export const spokenSeconds = (text: string): number =>
  Math.max(
    0.5,
    [...text].reduce((n, c) => n + (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(c) ? 1 / 4 : 1 / 15), 0),
  )

export interface SoundRow {
  track: SoundTrack
  // Who says the lines of a dialogue or narration row; null when nobody is named, and for sounds.
  speaker: string | null
  // A clip whose file could not be read is drawn one second wide and marked missing; a line that has no voice yet, as
  // long as saying it takes.
  blocks: { label: string; startFrame: number; endFrame: number; missing?: true }[]
}

// A row for every speaker's dialogue, one for their narration, and one for each kind of sound.
export function soundRows(sounds: Sound[], durationsSec: Record<string, number>, fps: number, lengthFrames: number): SoundRow[] {
  const speakerOf = (s: Sound): string | null => (s.track === 'dialogue' || s.track === 'narration' ? (s.speaker ?? null) : null)
  return SOUND_TRACKS.flatMap((track) =>
    [...new Set(sounds.filter((s) => s.track === track).map(speakerOf))].map((speaker) => ({
      track,
      speaker,
      blocks: sounds
        .filter((s) => s.track === track && speakerOf(s) === speaker)
        .map((s) => {
          const duration = durationsSec[s.id]
          const label = s.text ?? s.id
          const end = (seconds: number): number => Math.min(lengthFrames, s.startFrame + Math.round(seconds * fps))
          if (duration !== undefined) return { label, startFrame: s.startFrame, endFrame: end(duration) }
          return s.text && !s.file
            ? { label, startFrame: s.startFrame, endFrame: end(spokenSeconds(s.text)) }
            : { label, startFrame: s.startFrame, endFrame: end(1), missing: true as const }
        }),
    })),
  )
}

// 16-bit PCM WAV, mono or with these channels.
export function encodeWav(sound: Float32Array | Float32Array[], sampleRate: number): Uint8Array {
  const channels = Array.isArray(sound) ? sound : [sound]
  const length = channels[0]!.length
  const size = length * channels.length * 2
  const bytes = new Uint8Array(44 + size)
  const v = new DataView(bytes.buffer)
  const ascii = (at: number, s: string): void => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  ascii(0, 'RIFF')
  v.setUint32(4, 36 + size, true)
  ascii(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, channels.length, true)
  v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * channels.length * 2, true)
  v.setUint16(32, channels.length * 2, true)
  v.setUint16(34, 16, true)
  ascii(36, 'data')
  v.setUint32(40, size, true)
  for (const [c, samples] of channels.entries())
    samples.forEach((x, i) => v.setInt16(44 + (i * channels.length + c) * 2, Math.round(Math.max(-1, Math.min(1, x)) * 32767), true))
  return bytes
}

export function decodeWav(bytes: Uint8Array): { sampleRate: number; channel: Float32Array } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const tag = (at: number): string => String.fromCharCode(...bytes.slice(at, at + 4))
  if (
    bytes.length < 44 ||
    tag(0) !== 'RIFF' ||
    tag(8) !== 'WAVE' ||
    v.getUint16(20, true) !== 1 ||
    v.getUint16(22, true) !== 1 ||
    v.getUint16(34, true) !== 16
  ) {
    throw new Error('not a WAV file this app writes (16-bit PCM mono)')
  }
  const length = Math.min(v.getUint32(40, true), bytes.length - 44) / 2
  const channel = new Float32Array(length)
  for (let i = 0; i < length; i++) channel[i] = v.getInt16(44 + i * 2, true) / 32767
  return { sampleRate: v.getUint32(24, true), channel }
}

// Sample clip for measuring sync (design 6.6): a 5 ms, 1 kHz square burst marks the clip start (and, with
// `everySeconds`, each period after it), over a quiet tone.
// 1 kHz survives AAC encoding, so the burst can be found again in an exported file.
export function pulseClip(sampleRate: number, seconds: number, toneHz: number, everySeconds?: number): Float32Array {
  const clip = new Float32Array(Math.round(sampleRate * seconds))
  const pulse = Math.round(sampleRate * 0.005)
  const period = everySeconds ? Math.round(sampleRate * everySeconds) : clip.length
  for (let i = 0; i < clip.length; i++) {
    const t = i / sampleRate
    clip[i] = i % period < pulse ? (Math.cos(2 * Math.PI * 1000 * t) >= 0 ? 0.9 : -0.9) : 0.1 * Math.sin(2 * Math.PI * toneHz * t)
  }
  return clip
}
