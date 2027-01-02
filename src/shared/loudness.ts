import { spokenSeconds, type Sound } from './sound.js'

// How loud a sound is to the ear, in LUFS, measured as ITU-R BS.1770 does. A film is levelled by its voices, as
// streaming services measure it, and only ever a whole clip at once: what a model mixed under the voices stays as it is.

// Where the voices of a finished film stand (AES TD1008 for spoken word and drama), and how much a clip may be moved.
export const VOICE = -18
const MOST = 12
// How far below the voice music lies at least while somebody speaks. Listeners prefer it 0 to 13 below, 7 on average.
const UNDER_VOICE = 10

export interface Span {
  from: number
  to: number
}

// The seconds in which the lines of a scene are said, about: each line as long as saying it takes, and a little more on
// both sides, since a model does not start it on the frame.
export const spokenSpans = (sounds: Sound[], fps: number): Span[] =>
  sounds
    .filter((s) => s.track === 'dialogue' || s.track === 'narration')
    .map((s) => ({ from: Math.max(0, s.startFrame / fps - 0.3), to: s.startFrame / fps + (s.text ? spokenSeconds(s.text) : 3) + 0.5 }))
    .sort((a, b) => a.from - b.from)

type Biquad = [b0: number, b1: number, b2: number, a1: number, a2: number]
// The two filters of the standard, a shelf for the head and a cut of the lows, for any sample rate.
function weighting(rate: number): Biquad[] {
  const k = Math.tan((Math.PI * 1681.974450955533) / rate)
  const q = 0.7071752369554196
  const high = 10 ** (3.999843853973347 / 20)
  const band = high ** 0.4996667741545416
  const a = 1 + k / q + k * k
  const low = Math.tan((Math.PI * 38.13547087602444) / rate)
  const lowQ = 0.5003270373238773
  const c = 1 + low / lowQ + low * low
  return [
    [(high + (band * k) / q + k * k) / a, (2 * (k * k - high)) / a, (high - (band * k) / q + k * k) / a, (2 * (k * k - 1)) / a, (1 - k / q + k * k) / a],
    [1, -2, 1, (2 * (low * low - 1)) / c, (1 - low / lowQ + low * low) / c],
  ]
}

// Below this nothing is heard under a film, in decibels of full scale.
const NOTHING = -50
const STEP = 0.05
// The stretch of a voice by itself in which something is heard, with a little room at both ends.
export function saidIn(channels: Float32Array[], rate: number, { from, to }: Span): Span | null {
  const size = Math.round(STEP * rate)
  const last = Math.min(channels[0]!.length, Math.round(to * rate))
  const at: number[] = []
  for (let i = Math.round(from * rate); i < last; i += size) {
    const parts = channels.map((c) => c.subarray(i, Math.min(last, i + size)))
    const sum = parts.reduce((n, p) => p.reduce((m, v) => m + v * v, n), 0)
    if (10 * Math.log10(sum / (parts[0]!.length * parts.length)) > NOTHING) at.push(i / rate)
  }
  return at.length === 0 ? null : { from: Math.max(from, at[0]! - 0.15), to: Math.min(to, at.at(-1)! + STEP + 0.15) }
}

const HOP = 0.1
// The energy of each 0.4 s of a sound, a tenth of a second apart, all channels together.
function energies(channels: Float32Array[], rate: number): number[] {
  const hop = Math.round(HOP * rate)
  const tenths = Array.from({ length: Math.floor(channels[0]!.length / hop) }, () => 0)
  for (const channel of channels) {
    const filters = weighting(rate).map((f) => ({ f, x1: 0, x2: 0, y1: 0, y2: 0 }))
    for (let i = 0; i < tenths.length * hop; i++) {
      let v = channel[i]!
      for (const s of filters) {
        const y = s.f[0] * v + s.f[1] * s.x1 + s.f[2] * s.x2 - s.f[3] * s.y1 - s.f[4] * s.y2
        s.x2 = s.x1
        s.x1 = v
        s.y2 = s.y1
        s.y1 = y
        v = y
      }
      tenths[Math.floor(i / hop)]! += (v * v) / hop
    }
  }
  return tenths.length < 4 ? [] : tenths.slice(3).map((_, i) => (tenths[i]! + tenths[i + 1]! + tenths[i + 2]! + tenths[i + 3]!) / 4)
}

const mean = (all: number[]): number => all.reduce((sum, e) => sum + e, 0) / all.length
const lufs = (energy: number): number => 10 * Math.log10(energy) - 0.691
// Of these pieces the ones that count: neither silent nor far below the rest.
function gated(all: number[]): number | null {
  const heard = all.filter((e) => e > 0 && lufs(e) > -70)
  if (heard.length === 0) return null
  const gate = mean(heard) / 10
  return lufs(mean(heard.filter((e) => e > gate)))
}

// How loud a sound is as a whole, or in these seconds of it; null when nothing is heard.
export function loudnessOf(channels: Float32Array[], rate: number, spans?: Span[]): number | null {
  const all = energies(channels, rate)
  return gated(spans ? all.filter((_, i) => spans.some((s) => i * HOP >= s.from && i * HOP + 0.4 <= s.to)) : all)
}

// By how many decibels a clip is moved so that its voices stand where those of the whole film do; null when nobody
// speaks in it. A line said elsewhere than planned leaves a quiet stretch there, so it counts no less than the whole.
export function levelOf(channels: Float32Array[], rate: number, spoken: Span[]): number | null {
  if (spoken.length === 0) return null
  const voices = loudnessOf(channels, rate, spoken)
  if (voices === null) return null
  return Math.max(-MOST, Math.min(MOST, VOICE - Math.max(voices, loudnessOf(channels, rate) ?? voices)))
}

// A clip without a voice goes with the ones it stands among.
export function levelsAmong(levels: (number | null)[]): number[] {
  const known = levels.filter((l) => l !== null).sort((a, b) => a - b)
  const middle = known[Math.floor((known.length - 1) / 2)] ?? 0
  return levels.map((l) => l ?? middle)
}

// How far music is turned down while somebody speaks, in decibels; nothing when it lies low enough as it is.
export const duckFrom = (loudness: number | null, level: number): number => Math.min(0, VOICE - UNDER_VOICE - ((loudness ?? -70) + level))
export const duckOf = (channels: Float32Array[], rate: number, level: number): number => duckFrom(loudnessOf(channels, rate), level)

// Stretches with less than a second and a half between them as one, so that music does not come and go between two lines.
export const together = (spans: Span[]): Span[] =>
  spans.reduce<Span[]>((all, s) => {
    const last = all.at(-1)
    if (last && s.from - last.to < 1.5) last.to = Math.max(last.to, s.to)
    else all.push({ ...s })
    return all
  }, [])

export const ratio = (decibels: number): number => 10 ** (decibels / 20)

// How high a sound goes, but for one sample in ten thousand: a click of a millisecond does not count.
export function peakOf(channels: Float32Array[]): number {
  const steps = 1000
  const counts = Array.from({ length: steps + 1 }, () => 0)
  for (const c of channels) for (const v of c) counts[Math.min(steps, Math.ceil(Math.abs(v) * steps))]!++
  let left = (channels.length * channels[0]!.length) / 10_000
  for (let i = steps; i > 0; i--) if ((left -= counts[i]!) < 0) return i / steps
  return 0
}

// As loud as a film goes at most.
export const LOUDEST = ratio(-1.5)
// Turns down the moments that would be louder than a file can hold, smoothly into them and out again, in place;
// everything else stays as it is.
export function limit(channels: Float32Array[], rate: number, loudest = LOUDEST): void {
  const gain = channels[0]!.map((_, i) => loudest / Math.max(loudest, ...channels.map((c) => Math.abs(c[i]!))))
  if (gain.every((g) => g === 1)) return
  const [into, out] = [1 / (0.005 * rate), 1 / (0.1 * rate)]
  for (let i = 1; i < gain.length; i++) gain[i] = Math.min(gain[i]!, gain[i - 1]! + out)
  for (let i = gain.length - 2; i >= 0; i--) gain[i] = Math.min(gain[i]!, gain[i + 1]! + into)
  for (const c of channels) for (let i = 0; i < c.length; i++) c[i] = c[i]! * gain[i]!
}
