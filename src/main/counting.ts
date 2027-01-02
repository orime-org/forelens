import { resolveSegments } from '../shared/edit-version.js'
import { isExtra, type SceneBundle } from '../shared/scene-file.js'
import { shotFrames } from '../shared/shot-page.js'
import { countProblems, inShot, pieceNames, type Piece } from '../shared/workspace/things.js'
import { loadRecords } from './chat-log.js'
import { planIn } from './plan.js'
import { SIZES } from './review-questions.js'
import type { Studio } from './studio.js'

// Holds a scene, and what is made from it, against the film's list of things: first how many of each are there, since
// nobody can say whether something is as it was that is not there at all.

const piecesIn = (root: string, scene: string): Piece[] | null => planIn(loadRecords(root), [scene]).scenes[0]?.things ?? null

// What does not agree between the white model and the list; nothing while the place has no list. Extras are counted too.
export function countOpen(root: string, scene: string, b: SceneBundle): string[] {
  const pieces = piecesIn(root, scene)
  if (!pieces) return []
  const things = Object.entries(b.scene.entities).filter(([id, e]) => e.kind !== 'character' || isExtra(b, id))
  return countProblems(
    pieces,
    [
      ...things.map(([id]) => ({ called: `${b.names[id] ?? id} (${id})`, no: b.numbers?.[id] ?? [] })),
      ...b.models.map((m) => ({ called: `${m.name} (model ${m.id})`, no: [m.no ?? []].flat() })),
    ],
    (b.notBuilt ?? []).map((n) => n.no),
  )
}

// The list of a scene and how the white model stands to it, for the one who builds it.
export function countText(root: string, scene: string, b: SceneBundle): string {
  const plan = planIn(loadRecords(root), [scene]).scenes[0]
  if (!plan?.place) return ''
  if (!plan.things)
    return `Things: nobody has listed yet what there is to be seen in "${plan.place}", so nothing can be counted. The director lists it ("stands" of the place, "comes" and "goes" of the scenes) when the plan is next written.\n`
  const open = countOpen(root, scene, b)
  return `Things of this scene, all there is besides its people: ${pieceNames(plan.things)}.\n${
    open.length > 0
      ? `The count does not agree, and the scene goes no further until it does:\n${open.map((x) => `- ${x}`).join('\n')}\nBuild what is missing, once in the file of the place when it stands there in every scene, and give each entity and model its number in "no". What is seen without having been built (the walls, floor and ceiling that the room draws, the sky) goes into "notBuilt" as { "no", "shownBy" }. What is there and not on the list either goes, or the director puts it on the list: never leave it, and never give it the number of something else.`
      : 'The count agrees: each is there, and nothing else.'
  }\n`
}

// What was not built and is said to be shown by something else: a word nobody has checked.
export function notBuiltClaim(root: string, scene: string, b: SceneBundle): string[] {
  const pieces = piecesIn(root, scene) ?? []
  const said = (b.notBuilt ?? []).map((n) => `${pieces.find((p) => p.no === n.no)?.name ?? `No ${n.no}`}: ${n.shownBy}`)
  return said.length > 0
    ? [
        `These things of the film's list were not built, and something else is said to show them: ${said.join('; ')}. Is that so for each? The walls, floor and ceiling of a room are drawn without being built, and a sky or snow in the air has no shape to build. A thing with a shape of its own that a shot could see (a roof, an eave, a window, a sign, a kerb) has to stand there, since the camera is placed by what is seen.`,
      ]
    : []
}

export interface ShotCount {
  shot: number
  // Its frames in the scene.
  from: number
  to: number
  seen: Piece[]
  // On the list for this shot and built of nothing, so nobody can tell from the white model whether it is seen.
  unbuilt: Piece[]
  // How large the small things in it are, worked out and not guessed.
  sizes: string[]
}

// What a hand can take up, in metres, and how long the hand is.
const SMALL = 0.3
const HAND = 0.18
// Less than this part of the picture's height nobody could measure in it.
const SEEN = 0.04

// The small things of a shot near enough to be measured: words in centimetres did not hold them, so each is told beside
// a hand and by how much of the picture's height its longest side fills at the moment the camera is nearest to it.
export function smallInShot(b: SceneBundle, shot: { shotId: string; cameraId: string; startFrame: number; endFrame: number }, ids: string[]): string[] {
  const small = ids.filter((id) => b.shapes[id] && b.scene.entities[id]?.kind !== 'character' && Math.max(...b.shapes[id].size) <= SMALL)
  if (small.length === 0) return []
  const most: Record<string, number> = {}
  // ponytail: twice a second at 24 frames and the last frame; where something is nearer for less it is told a little too small.
  for (let at = shot.startFrame; at < shot.endFrame; at = at === shot.endFrame - 1 ? shot.endFrame : Math.min(at + 12, shot.endFrame - 1)) {
    const { camera, things } = shotFrames(b, { ...shot, startFrame: at, endFrame: at + 1 })[0]!
    const way = camera.target.map((v, i) => v - camera.position[i]!)
    const long = Math.hypot(...way)
    for (const id of small) {
      const deep = way.reduce((sum, v, i) => sum + (v / long) * (things[id]!.position[i]! - camera.position[i]!), 0)
      if (deep <= 0) continue
      const filled = Math.max(...b.shapes[id]!.size) / (2 * deep * Math.tan((camera.fov * Math.PI) / 360))
      most[id] = Math.max(most[id] ?? 0, filled)
    }
  }
  const told = Object.entries(most)
    .filter(([, filled]) => filled >= SEEN)
    .map(([id, filled]) => {
      const size = b.shapes[id]!.size
      const cm = [...size]
        .sort((x, y) => y - x)
        .slice(0, 2)
        .map((m) => Number((m * 100).toFixed(1)))
      const beside = Math.max(...size) / HAND
      return `${b.names[id] ?? id} ${cm.join(' x ')} cm, ${beside.toFixed(beside < 1 ? 2 : 1)} of a hand's length, ${filled > 1 ? 'larger than the picture is high' : `at most ${Math.round(filled * 100)}% of the picture's height`}`
    })
  return [...new Set(told)]
}

// What each shot of the final cut shows of the list, read from the white model; null while there is no list. `share`:
// only what takes up that much of the picture at some moment.
export async function countShots(studio: Studio, root: string, scene: string, b: SceneBundle, share?: number): Promise<ShotCount[] | null> {
  const pieces = piecesIn(root, scene)
  if (!pieces) return null
  const seen = JSON.parse(new TextDecoder().decode(await studio.window({ kind: 'seenInShots', root, sceneId: scene, ...(share ? { share } : {}) }))) as Record<
    string,
    string[]
  >
  const numbersOf = (id: string): number[] =>
    id.startsWith('model:') ? [b.models.find((m) => `model:${m.id}` === id)?.no ?? []].flat() : (b.numbers?.[id] ?? [])
  const not = new Set((b.notBuilt ?? []).map((n) => n.no))
  return resolveSegments(b.cut, b.scene.lengthFrames).map((x, i) => {
    const sizes = smallInShot(
      b,
      x,
      (seen[x.shotId] ?? []).filter((id) => numbersOf(id).length > 0),
    )
    const no = new Set((seen[x.shotId] ?? []).flatMap(numbersOf))
    return { shot: i + 1, from: x.startFrame, to: x.endFrame, seen: pieces.filter((p) => no.has(p.no)), unbuilt: pieces.filter((p) => not.has(p.no)), sizes }
  })
}

// A shot that shows what has not come yet, or has gone; told only where the cut has the shots the plan has.
export function outOfTurn(shots: ShotCount[], planned: number): string[] {
  if (shots.length !== planned) return []
  return shots.flatMap((s) => {
    const wrong = s.seen.filter((p) => !inShot([p], s.shot).length)
    return wrong.length > 0 ? [`Shot ${s.shot} (frames ${s.from}-${s.to - 1}) shows what is not there then: ${pieceNames(wrong)}`] : []
  })
}

// The list of each shot by the seconds of a clip that begins at frame `start` and ends before `end`.
export const shotLists = (shots: ShotCount[], fps: number, start = 0, end = Infinity): string[] =>
  shots
    .filter((s) => s.from < end && s.to > start)
    .map((s) => {
      const at = (frame: number): string => ((Math.min(Math.max(frame, start), end) - start) / fps).toFixed(1)
      const plain = (all: Piece[]): string => pieceNames(all.map((p) => ({ no: p.no, name: p.name, from: 1, until: Infinity })))
      return `${at(s.from)}-${at(s.to)} s: ${plain(s.seen) || 'nothing of the list'}${s.unbuilt.length > 0 ? `. Besides these, wherever the camera sees so far: ${plain(s.unbuilt)}` : ''}${s.sizes.length > 0 ? `${SIZES}${s.sizes.join('; ')}` : ''}`
    })
