import { z } from 'zod'
import { ASPECTS } from '../picture.js'
import { ActingSchema, ScriptFormatSchema, StateSchema } from './records.js'
import { MovingSchema, StandingSchema, thingsProblem, type ListedScene, type PlaceThings } from './things.js'

// What the director sends back after reading the user's material: the scenes with their shots and script, and the
// people, places and props the film needs. It comes as a fenced block at the end of a reply.
const Item = z.object({ name: z.string().min(1), description: z.string().default('') })
export const BreakdownSchema = z.object({
  // The file the film is made from; can come alone, and the rest of the film then stays as it is.
  original: z.string().optional().catch(undefined),
  format: ScriptFormatSchema.optional().catch(undefined),
  // The film's plan the user agreed on; what a reply leaves out stays as it was.
  style: z.string().optional(),
  aspect: z.enum(ASPECTS).optional().catch(undefined),
  music: z.string().optional(),
  scenes: z
    .array(
      z.object({
        title: z.string().min(1),
        summary: z.string().default(''),
        place: z.string().default(''),
        light: z.string().optional(),
        music: z.string().optional(),
        states: z.array(StateSchema).optional().catch(undefined),
        comes: z.array(MovingSchema).optional().catch(undefined),
        goes: z.array(MovingSchema).optional().catch(undefined),
        shots: z
          .array(
            z.object({
              title: z.string().min(1),
              description: z.string().default(''),
              acting: z
                .array(ActingSchema.omit({ shot: true }))
                .optional()
                .catch(undefined),
            }),
          )
          .default([]),
        script: z.array(z.object({ type: z.enum(['sceneHeading', 'action', 'character', 'dialogue']), text: z.string() })).default([]),
      }),
    )
    .default([]),
  characters: z.array(Item).default([]),
  places: z.array(Item.extend({ stands: z.array(StandingSchema).optional().catch(undefined) })).default([]),
  props: z.array(Item).default([]),
  missing: z.array(z.string()).default([]),
})
export type Breakdown = z.infer<typeof BreakdownSchema>

// What was written into a breakdown and is not read from it, by where it stands: a field of another name, or in another
// place, or of another shape. The writer is told, since what goes unread is missing from the film.
export function unreadIn(raw: unknown, read: unknown, at = ''): string[] {
  if (Array.isArray(raw)) return raw.flatMap((x, i) => unreadIn(x, Array.isArray(read) ? read[i] : undefined, `${at}[${i}]`))
  if (raw === null || typeof raw !== 'object') return []
  const known = (read ?? {}) as Record<string, unknown>
  return Object.entries(raw).flatMap(([k, v]) =>
    v === null || v === undefined ? [] : known[k] === undefined ? [`${at}.${k}`.replace(/^\./, '')] : unreadIn(v, known[k], `${at}.${k}`),
  )
}

// A scene's summary as the project keeps it: what happens in it, then a numbered line for each planned shot.
export const summaryOf = (s: Pick<Breakdown['scenes'][number], 'summary' | 'shots'>): string =>
  [s.summary, ...s.shots.map((shot, n) => `${n + 1}. ${shot.title}${shot.description ? `: ${shot.description}` : ''}`)].filter(Boolean).join('\n')

export const BREAKDOWN_FENCE = 'forelens-breakdown'
const BLOCK = new RegExp('```' + BREAKDOWN_FENCE + '\\s*([\\s\\S]*?)```')

// The reply as the user reads it, and the breakdown in it if there is a well-formed one.
export function splitReply(text: string): { text: string; breakdown: Breakdown | null } {
  const match = BLOCK.exec(text)
  if (!match) return { text, breakdown: null }
  const shown = text.replace(match[0], '').trim()
  try {
    const parsed = BreakdownSchema.safeParse(JSON.parse(match[1]!))
    return { text: shown, breakdown: parsed.success ? parsed.data : null }
  } catch {
    return { text: shown, breakdown: null }
  }
}

// What does not add up in the states of a plan: a state is the same words wherever it is named, belongs to somebody or
// something of the film, and goes back to the base picture in one step or two.
export function statesProblem(b: Breakdown): string | null {
  const all = b.scenes.flatMap((s) => (s.states ?? []).map((x) => ({ ...x, scene: s.title, last: s.shots.length })))
  const names = new Set([...b.characters, ...b.places, ...b.props].map((x) => x.name).concat(b.scenes.map((s) => s.place)))
  const first = (name: string, state: string): (typeof all)[number] | undefined => all.find((x) => x.name === name && x.state === state)
  const wrong = all.flatMap((x) => {
    const one = first(x.name, x.state)!
    const of = x.of === undefined ? undefined : first(x.name, x.of)
    return [
      ...(names.has(x.name) ? [] : [`"${x.name}" in ${x.scene} is no character, place or prop of the breakdown`]),
      ...(one.changes === x.changes && one.stays === x.stays && one.of === x.of && (one.pictured ?? true) === (x.pictured ?? true)
        ? []
        : [
            `${x.name} as "${x.state}" is described otherwise in ${x.scene} than in ${one.scene}: one state is one look, so give it the same words, or another name when it differs`,
          ]),
      ...(x.of === undefined || (of && of.of === undefined && x.of !== x.state)
        ? []
        : [
            `${x.name} as "${x.state}" is a change of "${x.of}", which ${of ? 'is itself a change of another state' : 'no scene names'}: "of" names a state drawn from the base picture, such as an age, or is left out`,
          ]),
      ...(x.shots?.some((n) => n > x.last) ? [`${x.scene} has no shot ${x.shots.find((n) => n > x.last)}`] : []),
    ]
  })
  return wrong.length > 0 ? `The states do not add up: ${[...new Set(wrong)].join('; ')}.` : null
}

// The lists of things of a breakdown, as they are followed from scene to scene.
export const standsOf = (b: Breakdown): PlaceThings[] => b.places.flatMap((p) => (p.stands ? [{ place: p.name, things: p.stands }] : []))
export const listedScenes = (b: Breakdown): ListedScene[] =>
  b.scenes.map((s) => ({ title: s.title, place: s.place, shots: s.shots.length, comes: s.comes ?? [], goes: s.goes ?? [] }))
export const listProblem = (b: Breakdown): string | null =>
  thingsProblem(
    listedScenes(b),
    standsOf(b),
    b.characters.map((c) => c.name),
  )
