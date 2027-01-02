import { existsSync, statSync } from 'node:fs'
import { basename, join, parse } from 'node:path'
import { z } from 'zod'
import { BeatSchema, beatWords, onBeat, type OnBeat } from '../shared/beat.js'
import { cutsOf, movesIn, movesWords, StepSchema } from '../shared/camera-moves.js'
import { mediaOf } from '../shared/made-files.js'
import { MeasuredSchema, unevenIn } from '../shared/uneven.js'
import type { Tool } from './agent-tools.js'
import { tool, type Keep, type Studio } from './studio.js'

// A film the user gives to go by, taken apart into its shots: how long each is and how its camera moves is measured, how
// near it is and what it is there for is seen by the agent, and both go on a page for the user.

// What the window answers to measureShots.
const FilmSchema = z.object({
  seconds: z.number(),
  width: z.number(),
  height: z.number(),
  frames: MeasuredSchema,
  steps: z.array(StepSchema),
  beat: BeatSchema.nullable(),
})

// ponytail: ten minutes at a time, since every picture is held against the last one in the window; a longer film in parts.
const MOST = 600
const ROWS = 5
const SHORTEST = 0.15

export interface Part {
  from: number
  to: number
}
export function shotsOf(cuts: number[], from: number, to: number, more: number[] = [], none: number[] = []): Part[] {
  const kept = [...cuts.filter((c) => !none.some((n) => Math.abs(n - c) <= 0.15)), ...more].sort((a, b) => a - b)
  const edges = [from]
  for (const c of kept) if (c - edges.at(-1)! >= SHORTEST && to - c >= SHORTEST) edges.push(c)
  return edges.map((s, i) => ({ from: s, to: edges[i + 1] ?? to }))
}

const long = (p: Part): number => p.to - p.from
const mean = (shots: Part[]): number => shots.reduce((a, p) => a + long(p), 0) / shots.length
// How the lengths go through the film: its rhythm is not in the average.
export function rhythmWords(shots: Part[]): string {
  const lengths = shots.map(long).sort((a, b) => a - b)
  const third = Math.ceil(shots.length / 3)
  const parts = [shots.slice(0, third), shots.slice(third, 2 * third), shots.slice(2 * third)]
  return `${shots.length} shots, ${mean(shots).toFixed(1)} s each on average; half of them are shorter than ${lengths[lengths.length >> 1]!.toFixed(1)} s, the shortest is ${lengths[0]!.toFixed(1)} s, the longest ${lengths.at(-1)!.toFixed(1)} s.${shots.length >= 6 ? ` From one third of them to the next they are ${parts.map((p) => mean(p).toFixed(1)).join(', ')} s on average.` : ''}`
}

const Seen = z.object({
  n: z.number().int().positive().describe('Its number'),
  size: z.string().min(1).describe('How near it is and from where, such as "close-up, a little from below"'),
  camera: z.string().min(1).describe('How the camera moves and why then, in words a viewer uses; that it stands still, when it does'),
  moves: z
    .string()
    .min(1)
    .describe('What the viewer sees moving: the people and things in it, the camera, both or neither; and which of them carries the shot'),
  made: z
    .string()
    .min(1)
    .describe(
      'How its picture was made, as far as it shows: filmed, drawn, a 3D scene, a recorded screen, a still picture moved by a program, letters and shapes drawn by code',
    ),
  over: z
    .string()
    .min(1)
    .describe('What was laid over it afterwards, such as subtitles, a title, arrows, a frame, a second picture; that there is nothing, when there is nothing'),
  shows: z.string().min(1).describe('What happens in it, in a sentence'),
  why: z.string().min(1).describe('What this shot does for the viewer that the ones beside it do not, and how it is joined to the next'),
})
type Seen = z.infer<typeof Seen>

const safe = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const clock = (s: number): string => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

// What the user reads: each shot with its beginning, middle and end, taken out of the sheets they were photographed on.
export function pageOf(
  file: string,
  shots: Part[],
  seen: Seen[],
  lesson: string,
  sheets: { file: string; rows: number }[],
  shape: { width: number; height: number },
  beat: OnBeat,
  text: Studio['text'],
): string {
  const seconds = (s: number): string => text('apart.seconds', { n: s.toFixed(1) })
  const lengths = shots.map(long)
  const number = (value: string | number, key: string): string => `<div><b>${value}</b>${text(key)}</div>`
  const row = (p: Part, i: number): string => {
    const sheet = sheets[Math.floor(i / ROWS)]!
    const s = seen.find((x) => x.n === i + 1)!
    const at = sheet.rows > 1 ? (100 * (i % ROWS)) / (sheet.rows - 1) : 0
    return `<section class="shot"><img src="/${encodeURI(sheet.file)}" alt="" style="aspect-ratio:${3 * shape.width}/${shape.height};object-fit:cover;object-position:0 ${at.toFixed(3)}%">
<p><b>${i + 1}</b> <span class="tag">${seconds(long(p))}</span> <small>${clock(p.from)}–${clock(p.to)}</small></p>
<p>${safe(s.shows)}</p>
<dl><dt>${text('apart.size')}</dt><dd>${safe(s.size)}</dd><dt>${text('apart.camera')}</dt><dd>${safe(s.camera)}</dd><dt>${text('apart.moves')}</dt><dd>${safe(s.moves)}</dd><dt>${text('apart.made')}</dt><dd>${safe(s.made)}</dd><dt>${text('apart.over')}</dt><dd>${safe(s.over)}</dd><dt>${text('apart.why')}</dt><dd>${safe(s.why)}</dd></dl></section>`
  }
  return `<style>
.rhythm{display:flex;gap:2px;height:36px;margin:20px 0 32px}
.rhythm i{min-width:2px;border-radius:3px;background:var(--color-primary);font:12px/36px system-ui;text-align:center;color:var(--color-on-primary);overflow:hidden}
.shot{margin:0 0 32px;padding-top:20px;border-top:1px solid var(--color-border)}
.shot img{margin-bottom:12px}.shot p{margin:0 0 6px}
.shot dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:8px 0 0}
.shot dt{color:var(--color-on-surface-muted)}.shot dd{margin:0}
</style>
<p class="lead">${safe(lesson)}</p>
<div class="numbers">${number(shots.length, 'apart.shots')}${number(seconds(mean(shots)), 'apart.average')}${number(seconds(Math.min(...lengths)), 'apart.shortest')}${number(seconds(Math.max(...lengths)), 'apart.longest')}</div>
<h2>${text('apart.rhythm')}</h2>
<div class="rhythm">${shots.map((p, i) => `<i style="flex:${long(p).toFixed(3)}">${long(p) / long({ from: shots[0]!.from, to: shots.at(-1)!.to }) > 0.02 ? i + 1 : ''}</i>`).join('')}</div>
${beat.kind === 'on' || beat.kind === 'off' ? `<p>${text(`apart.beat.${beat.kind}`, { on: beat.on, cuts: beat.cuts, beats: beat.perMinute.toFixed(0) })}</p>\n` : ''}<h2>${text('apart.each')}</h2>
${shots.map(row).join('\n')}
<h2>${text('apart.film')}</h2>
<video src="/${encodeURI(file)}" controls preload="metadata"></video>
`
}

// The one measured last, since it is asked for again with what was seen.
let last: { key: string; film: Promise<z.infer<typeof FilmSchema>> } | null = null
function measured(root: string, studio: Studio, file: string, from: number, to: number): Promise<z.infer<typeof FilmSchema>> {
  const key = [root, file, statSync(join(root, file)).mtimeMs, from, to].join('\n')
  if (last?.key !== key) {
    const film = studio.window({ kind: 'measureShots', root, file, from, to }).then((bytes) => FilmSchema.parse(JSON.parse(Buffer.from(bytes).toString())))
    last = { key, film }
    film.catch(() => (last = null))
  }
  return last.film
}

export const takeApart = (root: string, studio: Studio, keep: Keep): Tool =>
  tool(
    'take_apart',
    "Takes a film apart into its shots, for when the user gives one to go by: how it is shot, never its pictures. Called with the file alone, it measures where the film cuts, how long every shot is, how its camera moves, how much moves in the picture by itself, how the lengths go through the film and whether it cuts on the beat of its sound, and photographs every shot at its beginning, middle and end. Look at every sheet, and `listen` to the film. Then call it again with `shots`, all of them, and `lesson`: it writes a page for the user with the pictures, the figures and your words. The storyboard skill says what to do with it. The camera's move is measured from the pictures: a turn cannot be told from a walk to the side by it, nor a longer lens from a step nearer, so look which it is, by whether near things pass far ones; and something large that moves before a bare wall can pass for the camera: where the lines of walls and floor stay, it stood still.",
    z.object({
      file: z.string().describe('The video in the project folder'),
      from: z.number().nonnegative().default(0).describe('Seconds; only that part is taken apart'),
      to: z.number().positive().optional().describe(`Seconds; left out, to its end. At most ${MOST} seconds at a time`),
      cut_at: z.array(z.number()).default([]).describe('Seconds of cuts the measure missed, such as the middle of a dissolve or a cut in the dark'),
      no_cut_at: z.array(z.number()).default([]).describe('Seconds at which it found a cut and there is none, such as a flash'),
      shots: z.array(Seen).optional().describe("Every shot, in the user's language"),
      lesson: z
        .string()
        .min(1)
        .optional()
        .describe("In two or three sentences, in the user's language: what makes this film look the way it does, and what of it theirs takes over"),
    }),
    async ({ file: given, from, to, cut_at, no_cut_at, shots: seen, lesson }) => {
      const file = given.replace(/^\.?\//, '')
      if (mediaOf(file) !== 'video' || !existsSync(join(root, file))) throw new Error(`there is no video ${file} in the project folder.`)
      const film = await measured(root, studio, file, from, Math.min(to ?? Infinity, from + MOST))
      const end = Math.min(to ?? film.seconds, film.seconds)
      if (end <= from) throw new Error(`the film is ${film.seconds.toFixed(1)} s long.`)
      if (end - from > MOST)
        throw new Error(`The film is ${film.seconds.toFixed(0)} s long: take it apart in parts of at most ${MOST} s, with \`from\` and \`to\`.`)
      const { flashes } = unevenIn(film.frames)
      const shots = shotsOf(cutsOf(film.frames, film.steps), from, end, cut_at, no_cut_at)
      const beat = onBeat(
        shots.slice(1).map((p) => p.from),
        film.beat,
      )
      if (seen) {
        const missing = shots.flatMap((_, i) => (seen.filter((s) => s.n === i + 1).length === 1 ? [] : [i + 1]))
        if (missing.length > 0 || seen.length !== shots.length)
          throw new Error(
            `It has ${shots.length} shots, and each is told once${missing.length > 0 ? `; look at ${missing.join(', ')} again` : ''}. Give the same from, to, cut_at and no_cut_at as before.`,
          )
        if (!lesson) throw new Error('Say in `lesson` what the film of the user takes over from this one.')
      }
      const called = `${parse(basename(file)).name.replace(/-[0-9a-f]{8}$/, '')}${from > 0 || end < film.seconds ? `-${Math.round(from)}-${Math.round(end)}` : ''}`
      const sheets: { file: string; rows: number }[] = []
      for (let i = 0; i < shots.length; i += ROWS) {
        const rows = shots.slice(i, i + ROWS)
        // A little inside the shot: at its very ends a cut or a dissolve may still be seen.
        const at = rows.flatMap((p) => [p.from + Math.min(0.1, long(p) / 4), (p.from + p.to) / 2, p.to - Math.min(0.1, long(p) / 4)])
        sheets.push({
          file: keep(`renders/apart/${called}-${i / ROWS + 1}.jpg`, await studio.window({ kind: 'framesOf', root, file, at }), [file]),
          rows: rows.length,
        })
      }
      if (seen) {
        const page = keep(
          `pages/${studio.text('apart.title', { name: called })}.html`,
          Buffer.from(pageOf(file, shots, seen, lesson!, sheets, film, beat, studio.text)),
          [file],
        )
        return `The page is ${page}. Look at it with photograph_page, then, before you ask the user anything or write on, link it for them with what their film takes over. The storyboard goes by it.`
      }
      return [
        `${file}, ${from.toFixed(1)}-${end.toFixed(1)} s. ${rhythmWords(shots)}`,
        beatWords(beat),
        ...shots.map(
          (p, i) => `${i + 1}. ${p.from.toFixed(2)}-${p.to.toFixed(2)} s (${long(p).toFixed(1)} s): ${movesWords(movesIn(film.steps, p.from, p.to))}`,
        ),
        ...(flashes.length > 0 ? [`Something flashes up at ${flashes.map((s) => s.toFixed(2)).join(', ')} s; that is no cut.`] : []),
        `Each row of these pictures is one shot, its beginning, middle and end from left to right:\n${sheets.map((s, i) => `- shots ${i * ROWS + 1}-${i * ROWS + s.rows}: ${s.file}`).join('\n')}`,
        'Where a row shows two different views, one goes over into the other softly or in the dark, which is not measured as a cut: give its second in `cut_at`.',
      ].join('\n')
    },
  )
