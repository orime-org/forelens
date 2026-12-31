import { z } from 'zod'
import type { Span } from './loudness.js'
import { spokenSeconds, type Sound } from './sound.js'

// What was written for one line of a scene: how its words are broken into subtitles, a second language, and times moved
// by hand. A line nobody touched has none: its words are the script's, and its times come from the voice.
export const SubtitleLineSchema = z.object({
  // The line's id in the scene file, and its words when this was written: once they change, this no longer counts.
  line: z.string().min(1),
  of: z.string(),
  parts: z.array(z.object({ text: z.string(), second: z.string().optional() })).min(1),
  // One for every part, in seconds of `film`, the address of a finished video or 'preview'; another video has its own voice.
  times: z.object({ film: z.string().min(1), spans: z.array(z.object({ from: z.number().nonnegative(), to: z.number().nonnegative() })) }).optional(),
})
export type SubtitleLine = z.infer<typeof SubtitleLineSchema>

export interface Cue extends Span {
  line: string
  // Which of the line's parts it is.
  part: number
  text: string
  second?: string | undefined
}

// Which of the two languages stand in the picture or the file.
export const LANGUAGES = ['first', 'both', 'second'] as const
export type Languages = (typeof LANGUAGES)[number]

export type SpokenLine = Sound & { text: string }
export const spokenLines = (sounds: Sound[]): SpokenLine[] =>
  sounds.filter((s): s is SpokenLine => (s.track === 'dialogue' || s.track === 'narration') && !!s.text).sort((a, b) => a.startFrame - b.startFrame)

const WIDE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u
// How much of a line's width words take: a Chinese character one, a letter half.
const widthOf = (text: string): number => [...text].reduce((n, c) => n + (WIDE.test(c) ? 1 : 0.5), 0)
const MOST = 20
const BREATH = /[,.!?;:，。！？；：、…—]["”’」』)）]*\s*$/u
const CLOSING = /^\s*[\p{Pe}\p{Pf}\p{Po}—]/u

// The words of a line as subtitles, broken where the sentence breathes, or between two words when it does not.
export function broken(text: string): string[] {
  const rest = text.trim()
  if (widthOf(rest) <= MOST) return [rest]
  let word = 0
  let breath = 0
  for (const { segment, index } of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(rest)) {
    const end = index + segment.length
    const wide = widthOf(rest.slice(0, end).trim())
    if (wide > MOST && word > 0) break
    if (end === rest.length || CLOSING.test(rest.slice(end))) continue
    word = end
    if (wide >= MOST / 3 && BREATH.test(rest.slice(0, end))) breath = end
  }
  const at = breath || word
  return at === 0 ? [rest] : [rest.slice(0, at).trim(), ...broken(rest.slice(at))]
}

const partsOf = (line: SpokenLine, kept: SubtitleLine | undefined): SubtitleLine['parts'] => kept?.parts ?? broken(line.text).map((text) => ({ text }))

const keptFor = (line: SpokenLine, kept: SubtitleLine[] = []): SubtitleLine | undefined => kept.find((k) => k.line === line.id && k.of === line.text)

// The lines of a scene as they are planned, each as long as its recording or as saying it takes.
export const plannedSpans = (sounds: Sound[], fps: number, seconds: Record<string, number> = {}): Record<string, Span> =>
  Object.fromEntries(
    spokenLines(sounds).map((s) => {
      const from = s.startFrame / fps
      return [s.id, { from, to: from + (seconds[s.id] ?? spokenSeconds(s.text)) }]
    }),
  )

// A subtitle stands a little longer than its words are heard, and long enough to be read.
const AFTER = 0.4
const LEAST = 1

// The subtitles of a scene. `film`: which video they lie over, 'preview' for none; `said`: when each line is said in it.
export function cuesOf(sounds: Sound[], kept: SubtitleLine[] | undefined, film: string, said: Record<string, Span>): Cue[] {
  const cues = spokenLines(sounds).flatMap((line): (Cue & { byHand: boolean })[] => {
    const own = keptFor(line, kept)
    const parts = partsOf(line, own)
    const spans = own?.times?.film === film && own.times.spans.length === parts.length ? own.times.spans : null
    const whole = said[line.id] ?? { from: 0, to: 0 }
    const lengths = parts.map((p) => spokenSeconds(p.text))
    const all = lengths.reduce((a, b) => a + b, 0)
    let done = 0
    return parts.map((p, part) => {
      const from = whole.from + ((whole.to - whole.from) * done) / all
      done += lengths[part]!
      const span = spans?.[part] ?? { from, to: whole.from + ((whole.to - whole.from) * done) / all }
      return { ...span, line: line.id, part, text: p.text, second: p.second, byHand: spans !== null }
    })
  })
  return cues.map(({ byHand, ...cue }, i) => {
    if (byHand) return cue
    const next = cues[i + 1]
    const last = !next || next.from < cue.to ? Infinity : next.from
    return { ...cue, to: Math.min(last, Math.max(cue.to + AFTER, cue.from + LEAST)) }
  })
}

// How many subtitles of a scene have no second language yet.
export const untranslated = (sounds: Sound[], kept: SubtitleLine[] | undefined): number =>
  spokenLines(sounds)
    .flatMap((line) => partsOf(line, keptFor(line, kept)))
    .filter((p) => p.text.trim() && !p.second?.trim()).length

// A line as it is kept once one of its subtitles was changed: its words, or when it stands over `film`.
export function changed(
  sounds: Sound[],
  cues: Cue[],
  cue: Cue,
  film: string,
  to: { words: Pick<Cue, 'text' | 'second'> } | { span: Span },
  moved: boolean,
): SubtitleLine {
  const own = cues.filter((c) => c.line === cue.line)
  return {
    line: cue.line,
    of: sounds.find((s) => s.id === cue.line)?.text ?? '',
    parts: own.map((c) => {
      const { text, second } = 'words' in to && c.part === cue.part ? to.words : c
      return { text, ...(second?.trim() ? { second } : {}) }
    }),
    ...(moved || 'span' in to ? { times: { film, spans: own.map((c) => ('span' in to && c.part === cue.part ? to.span : { from: c.from, to: c.to })) } } : {}),
  }
}

// The words of a subtitle one below the other, in the languages asked for; a word without a translation stands as it is.
export function wordsOf({ text, second }: Pick<Cue, 'text' | 'second'>, languages: Languages): { text: string; under: boolean }[] {
  const other = second?.trim()
  const lines = languages === 'second' ? [other || text] : languages === 'both' && other ? [text, other] : [text]
  return lines.map((l, i) => ({ text: l.trim(), under: i > 0 })).filter((l) => l.text)
}

const stamp = (seconds: number): string => {
  const ms = Math.max(0, Math.round(seconds * 1000))
  const two = (n: number): string => String(Math.floor(n)).padStart(2, '0')
  return `${two(ms / 3600000)}:${two((ms / 60000) % 60)}:${two((ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`
}
export const srtOf = (cues: Cue[], languages: Languages): string =>
  cues
    .map((c) => ({ ...c, words: wordsOf(c, languages) }))
    .filter((c) => c.words.length > 0)
    .sort((a, b) => a.from - b.from)
    .map((c, i) => `${i + 1}\n${stamp(c.from)} --> ${stamp(c.to)}\n${c.words.map((w) => w.text).join('\n')}\n`)
    .join('\n')

const STEP = 0.05
// How loud each twentieth of a second is where voices lie, between 130 and 700 Hz, in decibels.
function voiceLevels(channels: Float32Array[], rate: number): number[] {
  const pass = (hz: number, high: boolean): number[] => {
    const w = (2 * Math.PI * hz) / rate
    const [cos, alpha] = [Math.cos(w), Math.sin(w) / Math.SQRT2]
    const b1 = high ? -(1 + cos) : 1 - cos
    return [Math.abs(b1) / 2, b1, Math.abs(b1) / 2, -2 * cos, 1 - alpha].map((v) => v / (1 + alpha))
  }
  const hop = Math.round(STEP * rate)
  const sums = Array.from({ length: Math.floor(channels[0]!.length / hop) }, () => 0)
  const filters = [pass(130, true), pass(700, false)].map((f) => ({ f, x1: 0, x2: 0, y1: 0, y2: 0 }))
  for (let i = 0; i < sums.length * hop; i++) {
    let v = channels.reduce((n, c) => n + c[i]!, 0) / channels.length
    for (const s of filters) {
      const y = s.f[0]! * v + s.f[1]! * s.x1 + s.f[2]! * s.x2 - s.f[3]! * s.y1 - s.f[4]! * s.y2
      s.x2 = s.x1
      s.x1 = v
      s.y2 = s.y1
      s.y1 = y
      v = y
    }
    sums[Math.floor(i / hop)]! += (v * v) / hop
  }
  return sums.map((e) => Math.max(-70, 10 * Math.log10(e + 1e-12)))
}

// The stretches in which a voice stands out of the room.
function voiced(levels: number[]): Span[] {
  const sorted = [...levels].sort((a, b) => a - b)
  const room = sorted[Math.floor(sorted.length * 0.3)] ?? 0
  const gate = Math.max(room + 8, (sorted.at(-1) ?? 0) - 25)
  const runs = levels.reduce<Span[]>((all, level, i) => {
    if (level < gate) return all
    const [from, to, last] = [i * STEP, (i + 1) * STEP, all.at(-1)]
    if (last && from - last.to <= 0.3) last.to = to
    else all.push({ from, to })
    return all
  }, [])
  return runs.filter((r) => r.to - r.from >= 0.2)
}

// When each line is really said in a finished video: a model says them near where they were planned, seldom on the frame.
// The lines are laid over the stretches where a voice is heard, in their order, as near as can be to when and how long
// each was planned; one that is not found, as under loud music, stays where it was planned.
// ponytail: loudness alone, which takes a shout or a clang for a voice where a line is due; the times can be moved by
// hand, and recognizing the words is the way up.
export function saidIn(channels: Float32Array[], rate: number, planned: Record<string, Span>): Record<string, Span> {
  const lines = Object.entries(planned).sort((a, b) => a[1].from - b[1].from)
  const heard = voiced(voiceLevels(channels, rate))
  // best[i][j]: the cheapest way to lay the first i lines over the first j stretches.
  const best: { cost: number; from: [number, number] | null }[][] = Array.from({ length: lines.length + 1 }, () =>
    Array.from({ length: heard.length + 1 }, () => ({ cost: Infinity, from: null })),
  )
  best[0]![0]!.cost = 0
  const reach = (i: number, j: number, cost: number, from: [number, number]): void => {
    if (cost < best[i]![j]!.cost) best[i]![j] = { cost, from }
  }
  for (let i = 0; i <= lines.length; i++)
    for (let j = 0; j <= heard.length; j++) {
      const { cost } = best[i]![j]!
      if (cost === Infinity) continue
      if (j < heard.length) reach(i, j + 1, cost + (heard[j]!.to - heard[j]!.from) / 2, [i, j])
      const line = lines[i]?.[1]
      if (!line) continue
      reach(i + 1, j, cost + 1.5 + (line.to - line.from) / 2, [i, j])
      for (let k = j; k < heard.length; k++) {
        const { from, to } = { from: heard[j]!.from, to: heard[k]!.to }
        reach(i + 1, k + 1, cost + Math.abs(from - line.from) / 2 + Math.abs(to - from - (line.to - line.from)), [i, j])
      }
    }
  const said = { ...planned }
  for (let at: [number, number] | null = [lines.length, heard.length]; at; at = best[at[0]]![at[1]]!.from) {
    const before = best[at[0]]![at[1]]!.from
    if (before && before[0] < at[0] && before[1] < at[1]) said[lines[before[0]]![0]] = { from: heard[before[1]]!.from, to: heard[at[1] - 1]!.to }
  }
  return said
}
