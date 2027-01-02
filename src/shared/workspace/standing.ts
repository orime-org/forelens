import type { SceneData } from '../operations.js'
import { baseOf, fileOf, givenImages, isPlace, picturesOf, type Library, type Made, type Stands } from './pictures.js'

// Where the furniture of a set stands. The picture of a place is painted over a still of its set, and what a picture
// shows comes into every clip made with it: once a chair has been moved, the old picture puts it back.

// What stands on the floor by itself as the scene begins.
// ponytail: things on a table are not held to their place; add them when a clip has one on the wrong side.
export function standsIn({ scene, names }: { scene: SceneData; names: Record<string, string> }): Stands {
  const stands: Stands = {}
  for (const [id, { position, yawDeg }] of Object.entries(scene.startState.transforms))
    if (scene.entities[id]?.kind !== 'character' && !scene.startState.attachments[id] && Math.abs(position[1]) < 0.05)
      stands[id] = { name: names[id] ?? id, at: [position[0], position[2], yawDeg] }
  return stands
}

// What a picture painted over the set as it was then shows elsewhere than it is now, in words.
export function movedSince(then: Stands, now: Stands): string[] {
  return Object.entries(then).flatMap(([id, { name, at }]) => {
    const is = now[id]?.at
    if (!is) return [`${name} is gone`]
    const far = Math.hypot(is[0] - at[0], is[1] - at[1])
    const turned = Math.abs(((((is[2] - at[2]) % 360) + 540) % 360) - 180)
    return far > 0.2 ? [`${name} is ${far.toFixed(1)} m from where the picture has it`] : turned > 20 ? [`${name} is turned by ${Math.round(turned)}°`] : []
  })
}

// How the set stood that a picture was painted over: the still nearest behind it. Null when that was not noted.
export function standsBehind(made: Made[], file: string): Stands | null {
  const seen = new Set<string>()
  for (let files = [file]; files.length > 0;) {
    const records = files.flatMap((f) => (seen.has(f) ? [] : (seen.add(f), made.findLast((m) => m.file.normalize() === f.normalize()) ?? [])))
    const still = records.find((m) => m.stands)
    if (still) return still.stands!
    files = records.flatMap((m) => m.from ?? [])
  }
  return null
}

// A scene with its place, as its set is now.
export interface Placed {
  id: string
  title: string
  place: string
  stands: Stands
}

// The pictures in use that have a place of these scenes as its set is now: as good for a clip as its base picture.
export const viewsAsNow = (library: Library, made: Made[], scenes: Placed[]): string[] =>
  scenes.flatMap((s) =>
    picturesOf(library, s.place)
      .filter((a) => a.step === 'ready')
      .map((a) => fileOf(a.url!))
      .filter((file) => {
        const then = standsBehind(made, file)
        return then !== null && movedSince(then, s.stands).length === 0
      }),
  )

// Why a picture of a place cannot go into what is made of these scenes: furniture stands elsewhere in it than in the set.
export function standingProblem(library: Library, made: Made[], scenes: Placed[], input: Record<string, unknown>): string | null {
  const given = givenImages(input)
  const fits = viewsAsNow(library, made, scenes)
  const wrong = scenes.flatMap((s) => {
    if (scenes.some((x) => x.place === s.place && x.id < s.id)) return []
    const own = given.filter((f) => picturesOf(library, s.place).some((a) => fileOf(a.url!) === f))
    const base = baseOf(library, s.place)
    return (own.length > 0 ? own : base ? [base] : []).flatMap((file) => {
      const then = standsBehind(made, file)
      const here = scenes.filter((x) => x.place === s.place)
      if (!then || here.some((x) => movedSince(then, x.stands).length === 0)) return []
      const instead = picturesOf(library, s.place)
        .map((a) => fileOf(a.url!))
        .filter((f) => fits.includes(f))
      return [
        `- ${file}, a picture of ${s.place}: in "${s.title}" ${movedSince(then, s.stands).join('; ')}. ${
          instead.length > 0
            ? `Give ${instead.join(' or ')} in its place.`
            : `Make one as it stands now: photograph_set of ${s.id}, then generate with \`shows\` "${s.place}", painted over the still that sees what this clip sees, with ${base} in \`images\` for what everything looks like. Look at it, put it in use, and give it in place of this one.`
        }`,
      ]
    })
  })
  return wrong.length > 0
    ? `The furniture stands elsewhere in these pictures than in the white model, and what a picture shows comes into the clip whatever the words say:\n${wrong.join('\n')}\nThe base picture stays the base picture, and nothing that was made from it is made again for this.`
    : null
}

// A view of a place is painted over a still of its set, or of a shot without its people, and is told by that still whatever
// each try is called: it is not counted with the other views.
export const SET = /^renders\/[^/]+\/(set-[^/]*|[^/]+-frame-\d+(-[0-9a-f]{6})?-empty)\.jpg$/

// Why a further view of a place cannot be drawn: over a drawing of the agent's own, nobody can tell which view it is, how
// often it was painted and where the furniture stood.
export function viewProblem(library: Library, made: Made[], shows: string, input: Record<string, unknown>): string | null {
  const base = isPlace(library, shows) ? baseOf(library, shows) : undefined
  if (!base || !standsBehind(made, base) || givenImages(input).some((f) => SET.test(f))) return null
  return `A view of ${shows} is painted over a still of its set: photograph_shot with everybody and what they carry in \`without\` when it is for one shot, else photograph_set. Put that still itself into \`images\`, and not a crop or a drawing made from it: it is black and white, and by it ForeLens knows which view this is and where everything stood.`
}
