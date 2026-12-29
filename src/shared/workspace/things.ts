import { z } from 'zod'

// Everything there is to be seen in the film, piece by piece, each with a number of its own. The director says what
// stands in a place and what comes and goes in a scene; the number, and what is there in every shot, is worked out here.
// So scenes of one place cannot say another thing about what stands there: a later one goes on from the one before.
const Counted = {
  name: z.string().min(1),
  count: z.number().int().positive().default(1),
}
export const StandingSchema = z.object(Counted)
// `shot`: the first one it is there in, or the last.
export const MovingSchema = z.object({ ...Counted, shot: z.number().int().positive(), why: z.string().min(1) })
export const PlaceThingsSchema = z.object({ place: z.string().min(1), things: z.array(StandingSchema) })
// The number of a piece, kept for good: `nth` of those with this name.
export const NumberSchema = z.object({ no: z.number().int().positive(), name: z.string().min(1), nth: z.number().int().positive() })
export type Standing = z.infer<typeof StandingSchema>
export type Moving = z.infer<typeof MovingSchema>
export type PlaceThings = z.infer<typeof PlaceThingsSchema>
export type ThingNumber = z.infer<typeof NumberSchema>

export interface ListedScene {
  title: string
  place: string
  // How many shots are planned.
  shots: number
  comes: Moving[]
  goes: Moving[]
}
// A piece in one scene: in which of its shots it is there, counted from 1, and why it comes or goes.
export interface Piece {
  no: number
  name: string
  from: number
  until: number
  why?: string
}

type There = Omit<Piece, 'no'> & { nth: number }

// What is there in each scene, null for one whose place has no list; and what does not add up.
function follow(scenes: ListedScene[], places: PlaceThings[]): { there: (There[] | null)[]; wrong: string[] } {
  const wrong: string[] = []
  const now = new Map(places.map((p) => [p.place, p.things.flatMap((t) => Array.from({ length: t.count }, (_, i) => ({ name: t.name, nth: i + 1 })))] as const))
  const there = scenes.map((s): There[] | null => {
    const standing = now.get(s.place)
    if (!standing) return null
    const all: There[] = standing.map((x) => ({ ...x, from: 1, until: Infinity }))
    const last = Math.max(1, s.shots)
    for (const m of [...s.comes, ...s.goes]) if (m.shot > last) wrong.push(`${s.title}: "${m.name}" is told of shot ${m.shot}, and the scene has ${last}`)
    for (const m of s.comes)
      for (let i = 0; i < m.count; i++) {
        // What was taken away before is the same piece when it comes back.
        const nth = [...Array(all.length + 1).keys()].map((n) => n + 1).find((n) => !all.some((x) => x.name === m.name && x.nth === n))!
        all.push({ name: m.name, nth, from: m.shot, until: Infinity, why: m.why })
      }
    for (const m of s.goes) {
      const some = all.filter((x) => x.name === m.name && x.until === Infinity && x.from <= m.shot).sort((a, b) => b.nth - a.nth)
      if (some.length < m.count) wrong.push(`${s.title}: ${m.count} "${m.name}" go in shot ${m.shot}, and ${some.length} are there`)
      for (const x of some.slice(0, m.count)) Object.assign(x, { until: m.shot, why: x.why ? `${x.why}; ${m.why}` : m.why })
    }
    now.set(
      s.place,
      all.filter((x) => x.until === Infinity).map(({ name, nth }) => ({ name, nth })),
    )
    return all
  })
  return { there, wrong }
}

const same = (a: { name: string; nth: number }, b: { name: string; nth: number }): boolean => a.name === b.name && a.nth === b.nth

// The numbers there are, and one for each piece that has none yet. None is ever given twice, also when its piece is gone.
export function numbered(known: ThingNumber[], people: string[], scenes: ListedScene[], places: PlaceThings[]): ThingNumber[] {
  const all = [...known]
  let next = Math.max(0, ...known.map((n) => n.no)) + 1
  const pieces = [
    ...people.map((name) => ({ name, nth: 1 })),
    ...places.flatMap((p) => p.things.flatMap((t) => Array.from({ length: t.count }, (_, i) => ({ name: t.name, nth: i + 1 })))),
    ...follow(scenes, places).there.flatMap((x) => x ?? []),
  ]
  for (const p of pieces) if (!all.some((n) => same(n, p))) all.push({ no: next++, name: p.name, nth: p.nth })
  return all
}

// What is there in each scene, with its numbers; null for a scene whose place has no list yet.
export const piecesOf = (scenes: ListedScene[], places: PlaceThings[], numbers: ThingNumber[]): (Piece[] | null)[] =>
  follow(scenes, places).there.map(
    (all) => all?.map(({ nth, ...p }) => ({ ...p, no: numbers.find((n) => same(n, { name: p.name, nth }))?.no ?? 0 })).sort((a, b) => a.no - b.no) ?? null,
  )

// What does not add up in the lists of a plan. `people`: the characters, who are in the acting of the shots.
export function thingsProblem(scenes: ListedScene[], places: PlaceThings[], people: string[]): string | null {
  const bare = [...new Set(scenes.map((s) => s.place).filter((p) => p && !places.some((x) => x.place === p && x.things.length > 0)))]
  if (bare.length > 0)
    return `"stands" is missing for: ${bare.join('; ')}. For each place of the film, under "places", it names everything that is to be seen there before anybody comes in, down to the chopsticks on the table, with the walls, the ground, the roof and the sky, and how many there are of each.`
  const wrong = [
    ...follow(scenes, places).wrong,
    ...places.flatMap((p) =>
      p.things
        .filter((t, i) => p.things.findIndex((x) => x.name === t.name) !== i)
        .map((t) => `${p.place}: "${t.name}" stands there twice; give it once, with "count"`),
    ),
    ...[...places.flatMap((p) => p.things), ...scenes.flatMap((s) => [...s.comes, ...s.goes])]
      .filter((t) => people.includes(t.name))
      .map((t) => `"${t.name}" is a character: who is in a shot stands in its "acting"`),
  ]
  return wrong.length > 0 ? `The lists of things do not add up: ${[...new Set(wrong)].join('; ')}.` : null
}

// Pieces of one name together: "No 4, 5 chair ×2".
export function grouped(pieces: Piece[]): Piece[][] {
  const all: Piece[][] = []
  for (const p of pieces) {
    const like = all.find(([q]) => q!.name === p.name && q!.from === p.from && q!.until === p.until)
    if (like) like.push(p)
    else all.push([p])
  }
  return all
}
export const pieceNames = (pieces: Piece[], numbers = true): string =>
  grouped(pieces)
    .map((g) => `${numbers ? `No ${g.map((p) => p.no).join(', ')} ` : ''}${g[0]!.name}${g.length > 1 ? ` ×${g.length}` : ''}${whenThere(g[0]!)}`)
    .join('; ')
const whenThere = ({ from, until, why }: Piece): string => {
  const when = [from > 1 && `from shot ${from} on`, until < Infinity && `until shot ${until}`].filter(Boolean).join(' ')
  return why ? ` (${[when, why].filter(Boolean).join(': ')})` : ''
}
export const inShot = (pieces: Piece[], shot: number): Piece[] => pieces.filter((p) => p.from <= shot && shot <= p.until)

// The white model against the list: what is missing, what nobody listed. `built`: the numbers each thing of the scene
// stands for, by what it is called there; `not`: the numbers nothing was built for, which say what shows them instead.
export function countProblems(pieces: Piece[], built: { called: string; no: number[] }[], not: number[]): string[] {
  const listed = new Set(pieces.map((p) => p.no))
  const there = new Set([...built.flatMap((b) => b.no), ...not])
  const missing = pieces.filter((p) => !there.has(p.no))
  const bare = built.filter((b) => b.no.length === 0).map((b) => b.called)
  const beyond = built.filter((b) => b.no.length > 0 && b.no.some((n) => !listed.has(n)))
  return [
    ...(missing.length > 0 ? [`On the list and not in the scene: ${pieceNames(missing)}`] : []),
    ...(bare.length > 0 ? [`In the scene without a number: ${bare.join(', ')}`] : []),
    ...beyond.map((b) => `${b.called} has No ${b.no.filter((n) => !listed.has(n)).join(', ')}, which is not on the list of this scene`),
  ]
}
