import { z } from 'zod'
import { ratio, together, type Span } from './loudness.js'
import type { ClipPart, LaidSound } from './window-request.js'

// The film as an editing program has it: clips on tracks, each from a file of its own that can be pulled longer. One
// plan is made, and every program's file is written from it (src/main/edit-files).

// The programs a film can be taken to.
export const EDITORS = ['jianying', 'capcut', 'premiere', 'resolve', 'finalcut', 'otio'] as const
export type Editor = (typeof EDITORS)[number]
// The two whose projects lie in a folder of their own; the others open a file.
export const DRAFT_EDITORS = ['jianying', 'capcut'] as const
export type DraftEditor = (typeof DRAFT_EDITORS)[number]
export const isDraftEditor = (editor: Editor): editor is DraftEditor => (DRAFT_EDITORS as readonly Editor[]).includes(editor)

const frames = z.number().int().nonnegative()
const EditMediaSchema = z.object({
  id: z.string().min(1),
  // What it is called in the folder.
  name: z.string().regex(/^[^./\\][^/\\]*$/),
  // A file of the project, or what was made for the export.
  file: z.string().optional(),
  bytes: z.custom<Uint8Array>((v) => v instanceof Uint8Array).optional(),
  seconds: z.number().positive(),
  video: z.object({ width: z.number().positive(), height: z.number().positive(), fps: z.number().positive() }).optional(),
  audio: z.object({ channels: z.number().int().positive(), rate: z.number().positive() }).optional(),
})
const EditClipSchema = z.object({
  media: z.string(),
  name: z.string(),
  // Frames of the film.
  start: frames,
  end: frames,
  // The second of its file it begins at.
  from: z.number().nonnegative(),
  // How loud it is heard, 1 as it is; left out of a picture whose own sound is not used.
  volume: z.number().nonnegative().optional(),
  // How loud from which of its frames on, in straight lines: music that goes down under the voices.
  turns: z.array(z.object({ frame: frames, volume: z.number().nonnegative() })).optional(),
})
export const EditPlanSchema = z.object({
  title: z.string(),
  fps: z.number().positive(),
  width: z.number().positive(),
  height: z.number().positive(),
  media: z.array(EditMediaSchema).min(1),
  // A JPEG of its first picture, for where a program lists its projects.
  cover: z.custom<Uint8Array>((v) => v instanceof Uint8Array).optional(),
  // One after another without a gap.
  pictures: z.array(EditClipSchema).min(1),
  sounds: z.array(z.object({ name: z.string(), clips: z.array(EditClipSchema).min(1) })),
  subtitles: z.array(z.object({ start: frames, end: frames, text: z.string().min(1) })),
  // The same subtitles as a file, and what it is called.
  srt: z.object({ name: EditMediaSchema.shape.name, text: z.string() }).nullable(),
})
export type EditPlan = z.infer<typeof EditPlanSchema>
export type EditMedia = EditPlan['media'][number]
export type EditClip = EditPlan['pictures'][number]

export const lengthOf = (plan: EditPlan): number => plan.pictures.at(-1)!.end

// The files a clip's sound was taken apart into. `rest`: everything but the voice, when somebody speaks in it; `effects`:
// that without the music too, when there is some.
export interface SoundApart {
  voice: string | null
  rest: string | null
  effects: string | null
  music: string | null
}

// How a finished video was put together by place_real_video.
export interface Joined {
  clips: ClipPart[]
  ownSound: boolean
  sounds: LaidSound[]
}
// A stretch of a file at a second of the finished video.
export interface Piece {
  file: string
  at: number
  from: number
  to: number
  // Whether its own sound is heard.
  heard: boolean
}
export type LaidPiece = Omit<Piece, 'heard'> & Pick<LaidSound, 'volume' | 'music' | 'voice'>
export interface Parts {
  pieces: Piece[]
  laid: LaidPiece[]
}

const taken = <T extends { at: number; from: number; to: number }>(all: T[], from: number, to: number): T[] =>
  all.flatMap((p) => {
    const begins = Math.max(p.at, from)
    const ends = Math.min(p.at + p.to - p.from, to)
    return ends - begins > 1e-3 ? [{ ...p, at: begins - from, from: p.from + begins - p.at, to: p.from + ends - p.at }] : []
  })

// The files a finished video was put together from, down to those that were not put together themselves.
export async function partsOf(
  file: string,
  joined: Record<string, Joined>,
  secondsOf: (file: string) => Promise<number>,
  from = 0,
  to = Infinity,
): Promise<Parts> {
  const whole = joined[file]
  if (!whole) return { pieces: [{ file, at: 0, from, to: Math.min(to, await secondsOf(file)), heard: true }], laid: [] }
  const all: Parts = { pieces: [], laid: [] }
  let at = 0
  for (const clip of whole.clips) {
    const own = await partsOf(clip.file, joined, secondsOf, clip.from, clip.to)
    const heard = whole.ownSound && !clip.silent
    all.pieces.push(...own.pieces.map((p) => ({ ...p, at: p.at + at, heard: p.heard && heard })))
    if (heard) all.laid.push(...own.laid.map((l) => ({ ...l, at: l.at + at })))
    const last = own.pieces.at(-1)!
    at += last.at + last.to - last.from
  }
  for (const { file: sound, at: begins, ...how } of whole.sounds) all.laid.push({ file: sound, at: begins, from: 0, to: await secondsOf(sound), ...how })
  const end = Math.min(at, to)
  return { pieces: taken(all.pieces, from, end), laid: taken(all.laid, from, end) }
}

// The pieces of one scene as clips from frame `begins` on, cut again wherever the picture cuts (`cuts`, in seconds of
// the scene), so that each shot can be moved by itself. Of a file that ends within a frame that frame is not used.
export function shotClips(
  pieces: (Piece & { media: string; seconds: number; name: string; volume: number | undefined })[],
  cuts: number[],
  begins: number,
  fps: number,
): EditClip[] {
  const clips: EditClip[] = []
  let start = begins
  for (const { at, from, to, media, seconds, name, volume } of pieces) {
    const most = start + Math.max(1, Math.floor((seconds - from) * fps + 0.05))
    const end = Math.max(start + 1, Math.min(begins + Math.round((at + to - from) * fps), most))
    const inside = cuts.map((c) => begins + Math.round(c * fps)).filter((f) => f > start + 2 && f < end - 2)
    const edges = [start, ...inside, end]
    for (const [i, edge] of edges.slice(0, -1).entries())
      clips.push({ media, name, start: edge, end: edges[i + 1]!, from: from + (edge - start) / fps, ...(volume === undefined ? {} : { volume }) })
    start = end
  }
  return clips
}

// How loud a sound is over its clip when it goes down by `duck` decibels wherever somebody speaks; `spoken` and `at`, where it begins, in
// seconds of the scene, as encode-pictures.ts does it.
export function turnsUnder(volume: number, duck: number, spoken: Span[], at: number, length: number, fps: number): EditClip['turns'] {
  if (duck >= 0) return undefined
  const points: { at: number; volume: number }[] = [{ at: -Infinity, volume }]
  const go = (from: number, to: number, decibels: number): void => {
    points.push({ at: from, volume: points.at(-1)!.volume }, { at: to, volume: volume * ratio(decibels) })
  }
  const spans = together(spoken)
  for (const [i, s] of spans.entries()) {
    go(s.from - 0.3, s.from, duck)
    go(s.to, s.to + 0.6, i === spans.length - 1 ? 0 : duck / 2)
  }
  const loud = (second: number): number => {
    const next = points.findIndex((p) => p.at > second)
    const [a, b] = [points.at(next === -1 ? -1 : next - 1)!, points[next]]
    return b && a.volume !== b.volume ? a.volume + ((b.volume - a.volume) * (second - a.at)) / (b.at - a.at) : a.volume
  }
  const inside = points.map((p) => Math.round((p.at - at) * fps)).filter((f) => f > 0 && f < length)
  return [...new Set([0, ...inside, length])].map((frame) => ({ frame, volume: loud(at + frame / fps) }))
}

// Clips that play at the same time, on tracks of their own.
export function lanesOf<T extends { start: number; end: number }>(clips: T[]): T[][] {
  const lanes: T[][] = []
  for (const clip of [...clips].sort((a, b) => a.start - b.start)) {
    const free = lanes.find((l) => l.at(-1)!.end <= clip.start)
    if (free) free.push(clip)
    else lanes.push([clip])
  }
  return lanes
}
