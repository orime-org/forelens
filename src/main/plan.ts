import { z } from 'zod'
import { plannedShots } from '../shared/workspace/acting.js'
import { listedScenes, standsOf, summaryOf, type Breakdown } from '../shared/workspace/breakdown.js'
import { ActingSchema, KeptLookSchema, ScriptSchema, StateSchema, type Acting, type State } from '../shared/workspace/records.js'
import { MovingSchema, numbered, pieceNames, piecesOf, type Piece, type ThingNumber } from '../shared/workspace/things.js'

// The plan of the film as those who judge the work, and those who build on it, read it.
export interface PlannedScene {
  title: string
  about: string
  place: string
  light: string
  music: string
  shots: { words: string; acting: Omit<Acting, 'shot'>[] }[]
  script: string
  // Who and what looks otherwise here than on their base picture.
  states: State[]
  // Everything there is to be seen in it, piece by piece; null when nobody has listed what stands in its place.
  things: Piece[] | null
}
export interface Plan {
  // The file the film is made from, when it is not made from a screenplay.
  original?: string | undefined
  style: string
  music: string
  scenes: PlannedScene[]
  // People, places and things that the scenes share, each with its description, and its picture once there is one, which
  // then settles what it looks like.
  shared: { name: string; words: string; picture?: string | undefined }[]
}

const lines = (blocks: { type: string; text: string }[]): string => blocks.map((b) => (b.type === 'dialogue' ? `  "${b.text}"` : b.text)).join('\n')

export function planOf(b: Breakdown, known: ThingNumber[] = []): Plan {
  const [listed, stands] = [listedScenes(b), standsOf(b)]
  const things = piecesOf(
    listed,
    stands,
    numbered(
      known,
      b.characters.map((c) => c.name),
      listed,
      stands,
    ),
  )
  return {
    original: b.original,
    style: b.style ?? '',
    music: b.music ?? '',
    scenes: b.scenes.map((s, n) => {
      const { about, shots } = plannedShots(summaryOf(s))
      return {
        title: s.title,
        about,
        place: s.place,
        light: s.light ?? '',
        music: s.music ?? '',
        script: lines(s.script),
        states: s.states ?? [],
        things: things[n]!,
        shots: shots.map((words, i) => ({ words, acting: s.shots[i]?.acting ?? [] })),
      }
    }),
    shared: [
      ...[...b.characters, ...b.places].map((x) => ({ name: x.name, words: x.description })),
      ...b.props.map((x) => ({ name: x.name, words: x.description })),
    ],
  }
}

const RecordsSchema = KeptLookSchema.extend({
  scenes: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      summary: z.string().default(''),
      acting: z.array(ActingSchema).default([]),
      states: z.array(StateSchema).default([]),
      comes: z.array(MovingSchema).default([]),
      goes: z.array(MovingSchema).default([]),
      light: z.string().default(''),
      music: z.string().default(''),
      set: z.object({ name: z.string() }).nullable().default(null),
    }),
  ),
  script: ScriptSchema,
})
// The plan as the project keeps it; `ids`: only these scenes. Records that cannot be read stop the work: judged against
// an empty plan, everything holds.
export function planIn(records: unknown, ids?: string[]): Plan {
  if (records === null) return { style: '', music: '', scenes: [], shared: [] }
  const { look, scenes, script } = RecordsSchema.parse(records)
  // Followed from the first scene on, also when only some are asked for.
  const listed = scenes.map((s) => ({ title: s.title, place: s.set?.name ?? '', shots: plannedShots(s.summary).shots.length, comes: s.comes, goes: s.goes }))
  const things = piecesOf(listed, look?.stands ?? [], look?.numbers ?? [])
  return {
    style: look?.style ?? '',
    music: look?.music ?? '',
    ...(look?.original ? { original: look.original } : {}),
    scenes: scenes
      .filter((s) => !ids || ids.includes(s.id))
      .map((s) => {
        const { about, shots } = plannedShots(s.summary)
        return {
          title: s.title,
          about,
          place: s.set?.name ?? '',
          light: s.light,
          music: s.music,
          script: lines(script.sections.find((x) => x.sceneId === s.id)?.blocks ?? []),
          states: s.states,
          things: things[scenes.indexOf(s)]!,
          shots: shots.map((words, i) => ({ words, acting: s.acting.flatMap(({ shot, ...a }) => (shot === i + 1 ? [a] : [])) })),
        }
      }),
    shared: [],
  }
}

const actingText = (acting: Omit<Acting, 'shot'>[]): string[] =>
  acting.map((a) => `    ${a.name} does: ${a.does || '(nothing said)'} | feels: ${a.feels || '(nothing said)'}`)
export const shotText = (shot: PlannedScene['shots'][number]): string => [shot.words, ...actingText(shot.acting)].join('\n')
export const sceneText = (s: PlannedScene): string =>
  [
    `Scene "${s.title}"${s.place ? `, at ${s.place}` : ''}`,
    s.about,
    s.light && `Light: ${s.light}`,
    s.music && `Music: ${s.music}`,
    ...s.states.map(
      (x) =>
        `Not as on the base picture${x.shots ? ` in shot ${x.shots.join(', ')}` : ''}: ${x.name}, as "${x.state}"${x.of ? `, a change of "${x.of}"` : ''}${x.pictured === false ? ' (no picture of its own: it looks as on that picture but for what Changes says)' : ''}. Changes: ${x.changes}. Stays: ${x.stays}`,
    ),
    s.things && `All there is to be seen in it besides its people, piece by piece: ${pieceNames(s.things, false)}`,
    ...s.shots.map((shot, i) => `- shot ${i + 1}: ${shotText(shot)}`),
    s.script && `Script:\n${s.script.replace(/^/gm, '  ')}`,
  ]
    .filter(Boolean)
    .join('\n')
export const filmText = (p: Plan): string => [p.style && `Style of the film: ${p.style}`, p.music && `Music of the film: ${p.music}`].filter(Boolean).join('\n')
