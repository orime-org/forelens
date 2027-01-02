import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import * as THREE from 'three'
import { z } from 'zod'
import { cameraPose } from '../shared/camera.js'
import { resolveSegments } from '../shared/edit-version.js'
import { WHITE_MODEL } from '../shared/white-model.js'
import { evaluateFrame } from '../shared/evaluate.js'
import { HAND_FRAMES } from '../shared/operations.js'
import { poses, sizeAt } from '../shared/pose.js'
import { wallAt, wallPieces, WALLS } from '../shared/room.js'
import { isExtra, type SceneBundle } from '../shared/scene-file.js'
import { acrossOf } from './across.js'
import { SHOT_SIZES, verticalFov, type ShotSizeId } from '../shared/vendor/blockout/camera.js'
import { heldBackBy } from '../shared/review.js'
import { judgeOpen, KeptSchema, told, unjudged, type Judge, type Kept, type Question } from './judging.js'
import { distance } from './physics-geometry.js'
import { calledIn, claimsOf } from './scene-claims.js'
import { physicsScene } from './physics-scene.js'
import { wantedInWhite, wantedOfFilm } from './pointed-out.js'

// Whether a scene could have been filmed. A list of mistakes to look for is never complete, so there is none: the
// program lists every change of the scene, which it can do without leaving one out, with where everything is as each
// begins and ends, and someone who did not build the scene judges each of them from the few principles all of physics
// and staging follows from. A scene goes on when every change has been judged and holds.

export const PRINCIPLES = [
  '1. Nothing changes by itself. What makes a thing start, stop, turn, open or change is there, touching it (or is weight, wind, a motor), and at work the moment the change begins, for as long as it goes on. The same with what a thing gives off, light, shadow, a reflection, smoke, steam, sound, water that runs: it comes from its source, falls where that source can reach, stays as long as the source is at work and ends with it, and with no other. One lamp that goes out takes its own light along and leaves that of every other, and what has begun to go out, melt or fall before a cut is further on after it, never back at its beginning.',
  '2. Matter is solid, has weight and lasts. Two bodies are never in one place, nothing passes through anything, and what nothing carries falls: it stands or lies on something, a hand or a body holds it, or it hangs from what can hold it, a hook, a nail, a strap that goes round, a hinge, a seam, which both things are seen to have. That the words or the scene say it hangs there is no support: a bag against the back of a chair without a hook drops to the floor. And nothing is in another place, size or state after a cut than before it without the time and the way to get there. What gives way keeps the mark of what was on it: feet and wheels leave their track in snow, sand and mud, from where they came to where they are, a wet cup its ring, and it is there in every later shot until something covers or wipes it. What comes down or settles, snow, rain, dust, lies on all it can reach alike, thinner where it is steep, warm, sheltered or was just touched: on a lever and a lamp as on the roof beside them.',
  "3. A body moves only as a living body can: each movement goes on from the posture and place the one before left, at a speed people have, with what is in reach and turned the right way for it, and by the way that takes the least: nobody turns away and back, or steps to and fro, unless something seen makes them. It moves as one: whoever turns to look at or greet somebody turns head, shoulders and chest the same way round, and the arm on that side goes with them; a head that looks back over one shoulder while the hand waves behind the other is put together from two people. One goes to a thing before using it, sits with one's back to the seat, sees or hears a thing before answering it. Everyone does a thing as anybody would with what they have on and in their hands: what is in the way of it is taken off or put down first, by hands seen to do it, in a place that holds it.",
  '4. Whoever watches can tell why. The cause of every change that is seen is itself seen, or was seen or heard before, or is told by the picture; and what is seen stands where the eye needs it to understand the space.',
].join('\n')

const ReviewSchema = KeptSchema.extend({ mark: z.string(), broken: z.number() })
type Review = z.infer<typeof ReviewSchema>
// What an actor found about themself in the white model of a scene, beside what somebody else found in it.
const OwnReviewSchema = ReviewSchema.extend({ scene: z.string(), by: z.string() })
export type OwnReview = z.infer<typeof OwnReviewSchema>

export interface Change {
  text: string
  // The same change, with everything around it as it was, needs no second judgement.
  key: string
  frames: number[]
}

// Every change of place, turn, height, state, holder and reach in a scene, in order, and what stands still. `contacts`:
// where each hand is while it is on something, which the white model cannot show. `covers`: who is in front of what as the
// camera sees it, which a video model does not reliably read from the white model by itself. `relations`: where each person
// is from what is near them, one thing related to another in one frame of reference as ISO 24617-7 puts a spatial
// relation, here the camera's, along all three axes: across the picture, in depth and in height. `framed`: who is where
// from the left of each shot to its right, how large each
// person is in each shot, since a clip follows the size its words name and not the one of its white model, and whether they
// stand or sit. `turns`: over which shoulder each of them turns, and which side of them the camera then sees.
const nearest = (degrees: number): number => THREE.MathUtils.euclideanModulo(degrees + 180, 360) - 180
// `through`: as one camera sees the scene from its first frame to its last, whatever the final cut shows.
export function changesOf(
  scene: SceneBundle,
  through?: string,
): {
  setting: string
  changes: Change[]
  contacts: string[]
  covers: string[]
  relations: string[]
  turns: string[]
  framed: string[]
  extras: string[]
} {
  const b = through ? { ...scene, cut: { ...scene.cut, shots: [{ shotId: through, startFrame: 0, cameraId: through }] } } : scene
  const s = physicsScene(b)
  const { fps } = b
  const n = b.scene.lengthFrames
  const all = Array.from({ length: n }, (_, f) => {
    const frames = evaluateFrame(b.scene, f)
    return { frames, poses: poses(frames, b.shapes, b.world.gravity) }
  })
  const name = (id: string): string => calledIn(b, id)
  const round = (v: number): number => Math.round(v * 100) / 100
  const sizeOf = (id: string, f: number): number[] => sizeAt(b.shapes[id]!, all[f]!.frames[id]!)
  const segments = resolveSegments(b.cut, n)
  const look = viewOf(b, s.ids, all, sizeOf)
  const { seen } = look
  const facing = (id: string, f: number): number => {
    const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(all[f]!.poses[id]!.quaternion)
    return Math.round(THREE.MathUtils.radToDeg(Math.atan2(ahead.x, ahead.z)))
  }
  const around = (id: string, f: number): string => {
    const p = all[f]!.poses[id]!.position
    const near = s.ids
      .filter((o) => o !== id)
      .map((o) => [o, distance(s.solid(id, f), s.solid(o, f))] as const)
      .filter(([, d]) => d < 0.6)
      .sort((x, y) => x[1] - y[1])
      .map(([o, d]) => `${name(o)} ${d <= 0.02 ? 'touching' : `${round(d)} m away`}`)
    const held = s.heldBy(id, f)
    const under = s.hangsBy(id, f) ?? 0
    const stands = held
      ? `attached to ${name(held.entityId)} at its ${held.point}${under > b.world.tolerance ? `, with nothing under it for ${round(under)} m` : ''}`
      : `underside ${round(s.heightOf(id, f))} m above the floor, ${round(s.gapBelow(id, f))} m above what is under it`
    return `at (${[p.x, p.y, p.z].map(round).join(', ')}) facing ${facing(id, f)}°, ${round(sizeOf(id, f)[1]!)} m high, ${stands}; around it: ${near.join(', ') || 'nothing within 0.6 m'}${segments.length > 0 ? `; ${seen(f)[id]}% of it is seen in the picture` : ''}`
  }
  const found: { at: number; text: string; frames: number[] }[] = []
  const span = (from: number, to: number): string => `frames ${from}-${to} (${round(from / fps)}-${round(to / fps)} s)`
  const stretches = (id: string, what: string, changes: (f: number) => boolean): void => {
    for (let from = 0; from < n - 1; from++) {
      if (!changes(from)) continue
      let to = from
      while (to < n - 1 && changes(to)) to++
      const middle = Math.round((from + to) / 2)
      const hands = s.isPerson(id)
        ? []
        : s.reaches
            .filter((r) => r.id === id && r.from <= to && r.to >= from)
            .map((r) => `${name(r.person)}'s hand is on it${r.point ? ` (${r.point})` : ''} in frames ${r.from}-${r.to}`)
      found.push({
        at: from,
        frames: [from, middle, to],
        text: `${span(from, to)}: ${name(id)} ${what}.${s.isPerson(id) ? '' : ` ${hands.join('; ') || "Nobody's hand is on it"}.`}\n    start: ${around(id, from)}\n    middle, frame ${middle}: ${around(id, middle)}\n    end: ${around(id, to)}`,
      })
      from = to
    }
  }
  for (const id of s.ids) {
    const free = (f: number): boolean => (!s.heldBy(id, f) || !s.heldBy(id, f + 1)) && !s.leftOut(id, f)
    for (let f = 0; f < n - 1; f++)
      if (s.leftOut(id, f) && !(s.heldBy(id, f) && s.heldBy(id, f + 1)))
        found.push({
          at: f,
          frames: [f, f + 1],
          text: `the cut at frame ${f + 1} (${round((f + 1) / fps)} s) leaves out time: ${name(id)} is somewhere else after it.\n    before: ${around(id, f)}\n    after: ${around(id, f + 1)}`,
        })
    stretches(
      id,
      'changes place or turns',
      (f) => free(f) && (all[f]!.poses[id]!.position.distanceTo(all[f + 1]!.poses[id]!.position) > 0.001 || Math.abs(s.yaw(id, f + 1) - s.yaw(id, f)) > 0.1),
    )
    // Hanging is no change, but nobody asked what by: a bag was filmed stuck to the back of a chair.
    for (let from = 0; from < n; from++) {
      const holder = s.heldBy(id, from)?.entityId
      const hangs = (f: number): boolean => s.heldBy(id, f)?.entityId === holder && (s.hangsBy(id, f) ?? 0) > b.world.tolerance
      if (!hangs(from)) continue
      let to = from
      while (to < n - 1 && hangs(to + 1)) to++
      found.push({
        at: from,
        frames: [from],
        text: `${span(from, to)}: ${name(id)} stays up on ${name(holder!)} with nothing under it. What holds it there? Say in found by which part of the one it hangs on which part of the other, on which picture you see each of the two parts, and whether it is long, wide and strong enough for the other. It holds only when both parts are there: on the base pictures when there are any, else in the looks the plan gives them. That somebody writes it hangs there, or that a strap goes round, shows no part: two short handles go over a hand and not over the back of a chair. When you would have to add a hook, a longer strap or anything else to make it stay, it falls: severe, and mend says where it stands or lies instead, or which part the thing is given, on its base picture too.\n    there: ${around(id, from)}`,
      })
      from = to
    }
    if (s.isPerson(id)) stretches(id, 'changes height (sits or lies down, gets up)', (f) => Math.abs(sizeOf(id, f + 1)[1]! - sizeOf(id, f)[1]!) > 0.001)
    // Where a hand has to go, from the way the body faces: nobody takes a thing from behind their back.
    const sideways = (who: string, target: { entityId: string; point?: string | undefined } | { position: number[] }, f: number): string => {
      const spot = 'entityId' in target ? b.shapes[target.entityId]!.attachPoints[target.point ?? '']?.position : undefined
      const p =
        'entityId' in target
          ? new THREE.Vector3(...(spot ?? [0, 0, 0])).applyQuaternion(all[f]!.poses[target.entityId]!.quaternion).add(all[f]!.poses[target.entityId]!.position)
          : new THREE.Vector3(...(target.position as [number, number, number]))
      const way = p.sub(all[f]!.poses[who]!.position)
      const turned = Math.round(nearest(THREE.MathUtils.radToDeg(Math.atan2(way.x, way.z)) - s.yaw(who, f)))
      return `, ${Math.abs(turned)}° ${turned === 0 ? '' : `to their ${turned > 0 ? 'left' : 'right'} `}from straight ahead of them, ${round(Math.hypot(way.x, way.z))} m away${Math.abs(turned) > 120 ? ': behind their back' : ''}`
    }
    const holder = (f: number): string => {
      const held = s.heldBy(id, f)
      return held ? `${name(held.entityId)} (${held.point})` : 'nobody'
    }
    for (let f = 0; f < n - 1; f++)
      if (holder(f) !== holder(f + 1))
        found.push({
          at: f,
          frames: [f, f + 1],
          text: `frame ${f + 1} (${round((f + 1) / fps)} s): ${name(id)}, held by ${holder(f)} until then, is now held by ${holder(f + 1)}.\n    before: ${around(id, f)}\n    after: ${around(id, f + 1)}`,
        })
    for (const o of b.scene.tracks[id] ?? []) {
      if (o.op === 'change_state')
        found.push({
          at: o.startFrame,
          frames: [o.startFrame, Math.min(o.endFrame, n - 1)],
          text: `${span(o.startFrame, o.endFrame)}: ${name(id)} becomes "${o.state}", ${o.actor ? `by ${name(o.actor)}${o.hands ? ` with ${o.hands.join(' and ')}` : ''}` : 'by nobody named'}.\n    start: ${around(id, Math.min(o.startFrame, n - 1))}`,
        })
      if (o.op !== 'reach') continue
      const target =
        'entityId' in o.target ? `${name(o.target.entityId)}${o.target.point ? ` (${o.target.point})` : ''}` : `the point (${o.target.position.join(', ')})`
      const there = o.onFrame ?? o.startFrame + Math.min(o.frames, HAND_FRAMES)
      const at = Math.min(there, n - 1)
      const how =
        o.limb === 'head'
          ? `turns their head to ${target} until frame ${o.startFrame + o.frames}`
          : `reaches with ${o.limb} for ${target}: is there at frame ${there} and lets go at frame ${o.startFrame + o.frames}${sideways(id, o.target, at)}`
      found.push({ at: o.startFrame, frames: [at], text: `${span(o.startFrame, o.startFrame + o.frames)}: ${name(id)} ${how}.\n    then: ${around(id, at)}` })
    }
  }
  // The camera on the other side of two people, or of somebody on their way: right in the set, and in the picture they have
  // changed places or turned back.
  const people = s.ids.filter(s.isPerson)
  // Extras sit there through the whole scene, and are told together and not one by one.
  const cast = people.filter((id) => !isExtra(b, id))
  for (const { startFrame: f } of segments.slice(1)) {
    const [was, is] = [f - 1, f].map((x) => new Map(cast.flatMap((id) => ((seen(x)[id] ?? 0) > 0 ? [[id, look.place(x, id)!] as const] : []))))
    const both = cast.filter((id) => was!.has(id) && is!.has(id))
    const crossed = both.flatMap((a, i) =>
      both.slice(i + 1).flatMap((o) => {
        const [before, after] = [was!, is!].map((m) => m.get(a)!.across - m.get(o)!.across) as [number, number]
        if (before * after > 0 || Math.min(Math.abs(before), Math.abs(after)) < 5) return []
        return [
          `${name(a)} is to the ${before < 0 ? 'left' : 'right'} of ${name(o)} in the picture before it and to the ${after < 0 ? 'left' : 'right'} after it`,
        ]
      }),
    )
    const back = both.flatMap((id) => {
      const walks = (x: number, y: number): boolean => all[x]!.poses[id]!.position.distanceTo(all[y]!.poses[id]!.position) > 0.04
      const side = (m: typeof was): string => /to the (left|right)/.exec(m!.get(id)!.faces)?.[1] ?? ''
      if (f < 4 || f + 3 >= n || !walks(f - 4, f - 1) || !walks(f, f + 3) || Math.abs(nearest(s.yaw(id, f) - s.yaw(id, f - 1))) > 45) return []
      return side(was) && side(is) && side(was) !== side(is)
        ? [`${name(id)} walks to the ${side(was)} of the picture before it and to the ${side(is)} after it`]
        : []
    })
    if (crossed.length + back.length > 0)
      found.push({
        at: f,
        frames: [f - 1, f],
        text: `the cut at frame ${f} (${round(f / fps)} s) goes to the other side of them: ${[...crossed, ...back].join('; ')}. A viewer takes it that they have changed places or turned round. It holds when the plan wants the viewer to lose their bearings there; else it is major, and mend says on which side the camera of which shot has to stand.`,
      })
  }
  found.sort((x, y) => x.at - y.at)
  const setting = [
    `${n} frames at ${fps} a second. y is up, metres. Gravity ${b.world.gravity} m/s². ${segments.length > 0 ? `Shots: ${segments.map((x, i) => `${i + 1}: frames ${x.startFrame}-${x.endFrame - 1}`).join('; ')}.` : 'No shots yet.'}`,
    '',
    'Everyone and everything (width x height x depth in metres; its front is towards its facing, 0° = +Z, 90° = +X), on the first frame:',
    ...s.ids.map((id) => `- ${name(id)}${b.shapes[id]!.fixed ? ', fixed to the building' : ''}: ${b.shapes[id]!.size.join(' x ')}. ${around(id, 0)}`),
    ...(segments.length > 0
      ? [
          '',
          'How much of each is seen in the picture on the first, middle and last frame of each shot, in per cent:',
          ...segments.map(
            (x, i) =>
              `- shot ${i + 1}: ${s.ids.map((id) => `${name(id)} ${[x.startFrame, Math.floor((x.startFrame + x.endFrame) / 2), x.endFrame - 1].map((f) => seen(f)[id]).join('/')}`).join(', ')}`,
          ),
        ]
      : []),
  ].join('\n')
  // Which side of a leaf (a door, a pane, a board) a place is on: thin one way, large both others. 0 beside it, where
  // one can take hold of either.
  const sideOf = (id: string, f: number, p: THREE.Vector3): number => {
    const size = sizeOf(id, f)
    const thin = size.indexOf(Math.min(...size))
    if (size[thin]! > 0.15 || size.some((v, i) => i !== thin && v < 0.3)) return 0
    const { position, quaternion } = all[f]!.poses[id]!
    const local = p.clone().sub(position).applyQuaternion(quaternion.clone().invert())
    if ([0, 2].some((i) => i !== thin && Math.abs(local.getComponent(i)) > size[i]! / 2)) return 0
    return Math.sign(local.getComponent(thin) - (thin === 1 ? size[1]! / 2 : 0))
  }
  // The frames a hand is on one point, however many actions keep it there.
  const held = new Map<string, { person: string; id: string; point: string; limb: string; frames: Set<number> }>()
  for (const { person, id, point, limb, from, to } of s.reaches) {
    if (!point) continue
    const key = [person, limb, id, point].join('\n')
    const one = held.get(key) ?? { person, id, point, limb, frames: new Set() }
    held.set(key, one)
    for (let f = Math.max(0, from); f <= Math.min(to, n - 1); f++) one.frames.add(f)
  }
  const contacts = [...held.values()].flatMap(({ person, id, point, limb, frames }) => {
    const at = b.shapes[id]!.attachPoints[point]
    if (!at) return []
    const where = (f: number): string => {
      const { position, quaternion } = all[f]!.poses[id]!
      const hand = new THREE.Vector3(...at.position).applyQuaternion(quaternion).add(position)
      const [own, theirs] = [sideOf(id, f, hand), sideOf(id, f, all[f]!.poses[person]!.position)]
      const side = own * theirs === 0 ? '' : own === theirs ? `on the side of it where ${name(person)} is; ` : `on the side of it away from ${name(person)}; `
      const before = look.before(f, hand)
      if (!before) return `${side}outside the picture`
      // A bowl or a bicycle is taken for a box here, which would hide the hand on its rim or grip.
      const between = before.filter((o) => o !== id || own !== 0)
      return `${side}${between.length > 0 ? `the camera sees it behind ${between.map((o) => `${name(o)}${look.clear(o) ? ' (glass)' : ''}`).join(' and ')}` : 'nothing between it and the camera'}`
    }
    const runs: { from: number; to: number; said: string }[] = []
    for (const f of [...frames].sort((x, y) => x - y)) {
      const said = where(f)
      const last = runs.at(-1)
      if (last?.said === said && last.to === f - 1) last.to = f
      else runs.push({ from: f, to: f, said })
    }
    return [`${name(person)}'s ${limb} on ${name(id)} (${point}): ${runs.map((x) => `${span(x.from, x.to)} ${x.said}`).join('. Then ')}.`]
  })
  const covers = segments.flatMap((x, i) => {
    const runs = new Map<string, { from: number; to: number; shares: number[] }[]>()
    for (let f = x.startFrame; f < x.endFrame; f++)
      for (const [pair, share] of look.covered(f)) {
        const [front, back] = pair.split('\n') as [string, string]
        if (!s.isPerson(front) && !s.isPerson(back)) continue
        if (s.heldBy(front, f)?.entityId === back || s.heldBy(back, f)?.entityId === front) continue
        const of = runs.get(pair) ?? []
        runs.set(pair, of)
        const last = of.at(-1)
        // Hidden for a moment more or less is one stretch.
        if (last && f - last.to <= fps / 4) {
          last.to = f
          last.shares.push(share)
        } else of.push({ from: f, to: f, shares: [share] })
      }
    return [...runs]
      .flatMap(([pair, of]) => {
        const [front, back] = pair.split('\n') as [string, string]
        return of
          .filter((r) => r.to - r.from >= fps / 4)
          .map((r) => {
            const [least, most] = [Math.min(...r.shares), Math.max(...r.shares)]
            return {
              at: r.from,
              text: `shot ${i + 1}, ${span(r.from, r.to)}: ${name(front)} is nearer the camera than ${name(back)} and stands before ${least === most ? most : `${least}-${most}`}% of it.`,
            }
          })
      })
      .sort((p, q) => p.at - q.at)
      .map((r) => r.text)
  })
  const relations = segments.flatMap((x, i) =>
    s.ids
      .filter((id) => cast.includes(id))
      .flatMap((person) => {
        const at = (id: string, f: number): THREE.Vector3 => all[f]!.poses[id]!.position
        const flat = (a: THREE.Vector3, c: THREE.Vector3): THREE.Vector2 => new THREE.Vector2(c.x - a.x, c.z - a.z)
        const theirs = (o: string, f: number): boolean => s.heldBy(o, f)?.entityId === person || s.heldBy(person, f)?.entityId === o
        // People, and what one walks round: neither a small thing, a mat nor a lamp overhead.
        const stands = (o: string, f: number): boolean => {
          const [w, h, d] = sizeOf(o, f) as [number, number, number]
          return s.isPerson(o) || (h > 0.3 && Math.max(w, d) > 0.3 && s.heightOf(o, f) < s.heightOf(person, f) + sizeOf(person, f)[1]!)
        }
        const near = (f: number): string[] =>
          s.ids.filter((o) => o !== person && stands(o, f) && !theirs(o, f) && distance(s.solid(person, f), s.solid(o, f)) < 0.8)
        const runs = new Map<string, { from: number; to: number; said: string; across: number[]; deep: number[]; high: number[]; faces: string[] }[]>()
        for (let f = x.startFrame; f < x.endFrame; f++) {
          const beside = near(f)
          // What is seen of everything takes far longer to work out than who is near, so it is asked last.
          const mine = beside.length > 0 ? look.place(f, person) : null
          if (!mine || look.seen(f)[person] === 0) continue
          for (const o of beside) {
            const its = look.place(f, o)
            if (!its || look.seen(f)[o] === 0) continue
            const [across, deep, high] = [
              mine.across - its.across,
              mine.deep - its.deep,
              s.heightOf(person, f) + sizeOf(person, f)[1]! - s.heightOf(o, f) - sizeOf(o, f)[1]!,
            ]
            const between = beside.filter(
              (q) =>
                q !== o &&
                flat(at(person, f), at(o, f))
                  .normalize()
                  .dot(flat(at(person, f), at(q, f)).normalize()) < -0.8,
            )
            // What one sits on is measured up to its seat, without its back.
            const top = b.shapes[o]!.attachPoints['seat'] && !s.isPerson(o) ? 'seat' : 'top'
            const said = [
              Math.abs(across) < 3 ? 'in line with it across the picture' : `to the ${across < 0 ? 'left' : 'right'} of it in the picture`,
              Math.abs(deep) < 0.1 ? 'as far from the camera as it' : `${deep < 0 ? 'nearer the camera than' : 'farther from the camera than'} it`,
              `the top of them ${Math.abs(high) < 0.05 ? 'as high as' : high > 0 ? 'higher than' : 'lower than'} its ${top}`,
              ...(between.length > 0 ? [`between it and ${between.map(name).join(' and ')}`] : []),
            ].join('; ')
            const of = runs.get(o) ?? []
            runs.set(o, of)
            const last = of.at(-1)
            if (last?.said === said && f - last.to === 1) {
              last.to = f
              last.across.push(across)
              last.deep.push(deep)
              last.high.push(high)
              last.faces.push(mine.faces)
            } else of.push({ from: f, to: f, said, across: [across], deep: [deep], high: [high], faces: [mine.faces] })
          }
        }
        const reach = (values: number[], digits: number): string => {
          const [least, most] = [Math.min(...values.map(Math.abs)), Math.max(...values.map(Math.abs))].map((v) => v.toFixed(digits)) as [string, string]
          return least === most ? least : `${least}-${most}`
        }
        return [...runs].flatMap(([o, of]) =>
          of
            // Passed in a moment, it is part of the way there.
            .filter((r) => r.to - r.from >= fps / 4)
            .map((r) => ({
              at: r.from,
              text: `shot ${i + 1}, ${span(r.from, r.to)}: ${name(person)} from ${name(o)}, as the camera sees it: ${r.said} (across ${reach(r.across, 0)}% of the picture's width, in depth ${reach(r.deep, 2)} m, in height ${reach(r.high, 2)} m). They face ${r.faces[0] === r.faces.at(-1) ? r.faces[0] : `${r.faces[0]} at first and ${r.faces.at(-1)} at the end`}.`,
            })),
        )
      })
      .sort((p, q) => p.at - q.at)
      .map((r) => r.text),
  )
  const framed = segments.flatMap((x, i) =>
    cast.flatMap((person) => {
      const said = [x.startFrame, Math.floor((x.startFrame + x.endFrame) / 2), x.endFrame - 1].map((f) => {
        const rise = seen(f)[person]! > 0 ? look.rise(f, person) : null
        return rise ? shotSize(rise) : 'not in the picture'
      })
      const runs = said.filter((text, k) => text !== said[k - 1])
      return said.every((text) => text === 'not in the picture') ? [] : [`shot ${i + 1}, how large ${name(person)} is in the picture: ${runs.join('; then ')}.`]
    }),
  )
  // A pillar does not show whether somebody sits: of a clip whose words did not say it either, one who stood came back on
  // a chair of her own.
  const posture = (id: string, f: number): string => {
    const clip = s.clipAt(id, f)?.clip ?? ''
    const low = /sit|crouch|kneel|squat|lie/i.exec(clip)?.[0].toLowerCase()
    const on = s.restingOn(id, f)
    if (sizeOf(id, f)[1]! > b.shapes[id]!.size[1] * 0.97 && !(low && on)) return 'on their feet'
    return `${low ? { sit: 'sitting', crouch: 'crouching', kneel: 'kneeling', squat: 'crouching', lie: 'lying' }[low] : 'on the way up or down'}${on ? ` on ${name(on)}` : ''}`
  }
  const bodies = segments.flatMap((x, i) =>
    cast.flatMap((person) => {
      const moments = Array.from({ length: Math.ceil((x.endFrame - x.startFrame) / 6) }, (_, k) => x.startFrame + k * 6)
      if (!moments.some((f) => look.seen(f)[person]! > 0)) return []
      const runs: { is: string; from: number }[] = []
      for (let f = x.startFrame; f < x.endFrame; f++) {
        const is = posture(person, f)
        if (is !== runs.at(-1)?.is) runs.push({ is, from: f })
      }
      const at = (f: number): string => `${round((f - x.startFrame) / fps)} s`
      return [
        `shot ${i + 1}, whether ${name(person)} stands or sits, which their pillar does not show: ${runs.length === 1 ? `${runs[0]!.is} from its first frame to its last` : runs.map((r) => `${r.is} from ${at(r.from)}`).join('; ')}.`,
      ]
    }),
  )
  // Words that only say "looks back" leave the side to the model: it turned a head over the one shoulder while the hand
  // the words named waved behind the other, which nobody can do. "Over his own left shoulder" went the other way too, three
  // times of three; "towards the wall, his back to the camera" was right six times of six. So what the camera sees comes first.
  const turns = segments.flatMap((x, i) =>
    cast.flatMap((person) => {
      const [first, end] = [x.startFrame, Math.min(x.endFrame, n) - 1]
      // A whole round in one frame is only the number starting anew.
      const step = (f: number): number => (s.leftOut(person, f) ? 0 : nearest(s.yaw(person, f + 1) - s.yaw(person, f)))
      const at = (f: number): string => `${round((f - first) / fps)} s`
      const said: { at: number; text: string }[] = []
      let looks: number | null = null
      const tell = (from: number, to: number, by: number, what: string, view: string): void =>
        void (
          Math.abs(by) >= 30 &&
          (seen(from)[person]! > 0 || seen(to)[person]! > 0) &&
          said.push({
            at: from,
            text: `${at(from)}-${at(to)} ${what} to ${by > 0 ? 'their own left, over the left' : 'their own right, over the right'} shoulder, by ${Math.round(Math.abs(by))}°; ${view}`,
          })
        )
      for (let f = first; f < end; f++) {
        const way = Math.sign(Math.round(step(f) * 10))
        if (way === 0) continue
        const from = f
        let by = 0
        for (; f < end && Math.sign(Math.round(step(f) * 10)) === way; f++) by += step(f)
        const [before, after] = [look.front(from, person), look.front(f, person)]
        tell(
          from,
          f,
          by,
          'the whole body turns',
          `the camera sees ${before} before it, ${look.front(from, person, by / 2)} halfway round, and ${after} after it`,
        )
      }
      for (const o of b.scene.tracks[person] ?? []) {
        if (o.op !== 'reach' || o.limb !== 'head') continue
        const f = Math.max(first, Math.min(o.onFrame ?? o.startFrame + Math.min(o.frames, HAND_FRAMES), n - 1))
        if (f > end || o.startFrame + o.frames < first) continue
        const target = 'entityId' in o.target ? all[f]!.poses[o.target.entityId]?.position : new THREE.Vector3(...o.target.position)
        if (!target) continue
        const to = target.clone().sub(all[f]!.poses[person]!.position)
        const by = nearest(THREE.MathUtils.radToDeg(Math.atan2(to.x, to.z)) - s.yaw(person, f))
        // One look kept up by one action after another is told once.
        if (looks !== null && Math.abs(by - looks) < 20) continue
        looks = by
        tell(
          Math.max(first, o.startFrame),
          f,
          by,
          'the head turns on the shoulders',
          `the camera sees ${look.front(f, person, by / 2)} halfway round, and ${look.front(f, person, by)} then`,
        )
      }
      return said.length === 0
        ? []
        : [
            `shot ${i + 1}, which way ${name(person)} turns: ${said
              .sort((p, q) => p.at - q.at)
              .map((t) => t.text)
              .join('. Then ')}.`,
          ]
    }),
  )
  return {
    setting,
    contacts,
    covers,
    relations,
    turns,
    framed: [...acrossOf(b, people, (id) => isExtra(b, id), look), ...framed, ...bodies, ...turns],
    // One by one, for the pictures they are painted into.
    extras: acrossOf(
      b,
      people.filter((id) => isExtra(b, id)),
      () => false,
      look,
    ),
    changes: found.map(({ text, frames }) => ({ text, frames, key: createHash('sha256').update(text).digest('hex').slice(0, 16) })),
  }
}

// The size of a shot by what it shows of one person, from the height their head and feet are at in the picture, in per
// cent from its top.
export function shotSize({ head, feet }: { head: number; feet: number }): string {
  const tall = feet - head
  const nearest = (of: ShotSizeId[], by: 'fillFraction' | 'visibleFraction', is: number): string =>
    SHOT_SIZES[of.reduce((x, y) => (Math.abs(SHOT_SIZES[y][by] - is) < Math.abs(SHOT_SIZES[x][by] - is) ? y : x))].name.toLowerCase()
  if (feet <= 102)
    return head >= -2
      ? `${nearest(['EWS', 'WS', 'FS'], 'fillFraction', tall / 100)}, all of them, ${Math.round(tall)}% of its height, ${Math.max(0, Math.round(head))}% free above the head and ${Math.max(0, Math.round(100 - feet))}% below the feet`
      : `cut off above, only the lower ${Math.round((100 * feet) / tall)}% of them seen`
  const shown = (100 - Math.max(0, head)) / tall
  return `${shown > 0.6 ? 'medium full' : nearest(['MS', 'MCU', 'CU', 'ECU'], 'visibleFraction', shown)}, cut off below, ${Math.round(shown * 100)}% of them seen${head < -2 ? ' and the top of the head cut off' : `, ${Math.max(0, Math.round(head))}% free above the head`}`
}

export interface View {
  // Where the camera on air stands on a frame, which way it looks and its focal length; null when there is none.
  from(f: number): { position: THREE.Vector3; quaternion: THREE.Quaternion; focalLength: number } | null
  // How much of everything the camera on air sees on a frame, in per cent: from a grid of points on each body, those
  // that are in the picture with nothing in the way.
  seen(f: number): Record<string, number>
  // What is before what: "front\nback" with how much of the one behind is hidden by it, in per cent, from 15 up.
  covered(f: number): [string, number][]
  // What lies between the camera and a hand, glass included; null when the hand is outside the picture.
  before(f: number, hand: THREE.Vector3): string[] | null
  // What one sees through.
  clear(id: string): boolean
  // Who or what stands close before the camera and hides what it looks at, and how much of the picture all such fill, in
  // per cent; undefined when nothing does. A wall never does: a camera outside a room looks through the nearest one.
  close(f: number): { id: string; share: number } | undefined
  // Where the middle of something is for the camera: across the picture from its left edge, in per cent of its width,
  // and how far away, in metres along the floor; and which way it faces in the picture. null when it is behind the
  // camera or there is none.
  place(f: number, id: string): { across: number; deep: number; faces: string } | null
  // Which side of somebody the camera sees, with their face turned by some degrees to their left.
  front(f: number, id: string, turned?: number): string
  // How far down the picture somebody's head and feet are, in per cent of its height; null when they are behind the camera.
  rise(f: number, id: string): { head: number; feet: number } | null
}
export function viewOf(b: SceneBundle, ids: string[], all: { poses: ReturnType<typeof poses> }[], sizeOf: (id: string, f: number) => number[]): View {
  const segments = resolveSegments(b.cut, b.scene.lengthFrames)
  const box = (w: number, h: number, d: number): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(w, h, d))
  const walls = !b.room
    ? []
    : wallPieces(b.room).map(({ wall, span, rise }) => {
        const [long, tall, at, along] = [span[1] - span[0], rise[1] - rise[0], wallAt(b.room!, wall), WALLS[wall].along === 0]
        const mesh = along ? box(long, tall, 0.01) : box(0.01, tall, long)
        const middle = (span[0] + span[1]) / 2
        mesh.position.set(along ? middle : at, (rise[0] + rise[1]) / 2, along ? at : middle)
        mesh.updateMatrixWorld()
        return mesh
      })
  const clear = (id: string): boolean => b.shapes[id]!.glass === true || b.shapes[id]!.look === 'window'
  const ray = new THREE.Raycaster()
  // The frame asked for last is kept: each is asked about for one thing after another.
  let latest: { f: number; shot: ReturnType<typeof film> } | null = null
  const shoot = (f: number): ReturnType<typeof film> => (latest?.f === f ? latest : (latest = { f, shot: film(f) })).shot
  const film = (f: number): { camera: THREE.PerspectiveCamera; bodies: THREE.Mesh[]; target: THREE.Vector3 } | null => {
    const spec = b.cameras.find((c) => c.id === segments.find((x) => f >= x.startFrame && f < x.endFrame)?.cameraId)
    if (!spec) return null
    const pose = cameraPose(spec, f, b.fps)
    const camera = new THREE.PerspectiveCamera(
      THREE.MathUtils.radToDeg(verticalFov(spec.sensor, pose.focalLength, b.width / b.height)),
      b.width / b.height,
      0.05,
      200,
    )
    camera.position.set(...pose.position)
    camera.lookAt(...pose.target)
    camera.rotateZ(THREE.MathUtils.degToRad(spec.roll ?? 0))
    camera.updateMatrixWorld(true)
    const bodies = ids.map((id) => {
      const [w, h, d] = sizeOf(id, f) as [number, number, number]
      const mesh = box(w, h, d)
      mesh.geometry.translate(0, h / 2, 0)
      mesh.geometry.computeBoundingBox()
      mesh.name = id
      mesh.position.copy(all[f]!.poses[id]!.position)
      mesh.quaternion.copy(all[f]!.poses[id]!.quaternion)
      mesh.updateMatrixWorld()
      return mesh
    })
    return { camera, bodies, target: new THREE.Vector3(...pose.target) }
  }
  // Everything on the way from the camera to a point, nearest first; null when the point is outside the picture.
  const onTheWay = (camera: THREE.PerspectiveCamera, p: THREE.Vector3, things: THREE.Object3D[]): THREE.Intersection[] | null => {
    const on = p.clone().project(camera)
    if (Math.abs(on.x) > 1 || Math.abs(on.y) > 1 || on.z > 1) return null
    const way = p.clone().sub(camera.position)
    ray.set(camera.position, way.clone().normalize())
    ray.far = way.length() - 0.02
    return ray.intersectObjects(things)
  }
  // The grid of points on a body by which it is judged what is seen of it.
  const pointsOn = (id: string, f: number): THREE.Vector3[] => {
    const [w, h, d] = sizeOf(id, f) as [number, number, number]
    const { position, quaternion } = all[f]!.poses[id]!
    return [-0.3, 0, 0.3].flatMap((x) =>
      [0.1, 0.35, 0.6, 0.9].flatMap((y) => [-0.3, 0.3].map((z) => new THREE.Vector3(x * w, y * h, z * d).applyQuaternion(quaternion).add(position))),
    )
  }
  const kept = new Map<number, Record<string, number>>()
  const seen = (f: number): Record<string, number> => {
    const known = kept.get(f)
    if (known) return known
    const now: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]))
    kept.set(f, now)
    const shot = shoot(f)
    if (!shot) return now
    const solid = [...shot.bodies.filter((m) => !clear(m.name)), ...walls]
    for (const id of ids) {
      const points = pointsOn(id, f)
      const open = points.filter((p) => onTheWay(shot.camera, p, solid)?.every((hit) => hit.object.name === id))
      now[id] = Math.round((100 * open.length) / points.length)
    }
    return now
  }
  const covered = (f: number): [string, number][] => {
    const shot = shoot(f)
    if (!shot) return []
    const share = new Map<string, number>()
    for (const back of ids) {
      const points = pointsOn(back, f)
      for (const p of points)
        for (const front of new Set(onTheWay(shot.camera, p, shot.bodies)?.map((hit) => hit.object.name)))
          if (front !== back && !clear(front)) share.set(`${front}\n${back}`, (share.get(`${front}\n${back}`) ?? 0) + 100 / points.length)
    }
    // Two that overlap, as somebody on their seat, are each before some of the other: the one before more is in front.
    return [...share].filter(([pair, v]) => v >= 15 && v > (share.get(pair.split('\n').reverse().join('\n')) ?? 0)).map(([pair, v]) => [pair, Math.round(v)])
  }
  // Close is nearer than half of the way to what the camera looks at; that itself may be as near as it likes.
  const close = (f: number): { id: string; share: number } | undefined => {
    const shot = shoot(f)
    if (!shot) return undefined
    const { camera, bodies, target } = shot
    const before = bodies.filter((m) => !clear(m.name) && !m.geometry.boundingBox!.clone().expandByScalar(0.1).containsPoint(m.worldToLocal(target.clone())))
    const count = new Map<string, number>()
    const [across, down] = [9, 7]
    for (let i = 0; i < across * down; i++) {
      ray.setFromCamera(new THREE.Vector2(((i % across) * 2 + 1) / across - 1, (Math.floor(i / across) * 2 + 1) / down - 1), camera)
      ray.far = camera.position.distanceTo(target) / 2
      const hit = ray.intersectObjects(before)[0]
      if (hit) count.set(hit.object.name, (count.get(hit.object.name) ?? 0) + 1)
    }
    const most = [...count].sort((a, b) => b[1] - a[1])[0]
    return most && { id: most[0], share: Math.round((100 * [...count.values()].reduce((a, b) => a + b, 0)) / (across * down)) }
  }
  // Where somebody's front points in the picture, with their face turned by some degrees to their left.
  const facing = (f: number, id: string, turned: number): string => {
    const camera = shoot(f)?.camera
    if (!camera) return ''
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const ahead = new THREE.Vector3(0, 1, 0).cross(right)
    const front = faceOf(f, id, turned)
    const [aside, away] = [front.dot(right), front.dot(ahead)]
    // Eight ways: a part under 22.5° does not count.
    return [
      ...(Math.abs(aside) > 0.38 ? [`to the ${aside < 0 ? 'left' : 'right'} of the picture`] : []),
      ...(Math.abs(away) > 0.38 ? [away < 0 ? 'towards the camera' : 'away from the camera'] : []),
    ].join(' and ')
  }
  const faceOf = (f: number, id: string, turned: number): THREE.Vector3 =>
    new THREE.Vector3(0, 0, 1).applyQuaternion(all[f]!.poses[id]!.quaternion).applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(turned))
  const place = (f: number, id: string): { across: number; deep: number; faces: string } | null => {
    const camera = shoot(f)?.camera
    if (!camera) return null
    const middle = all[f]!.poses[id]!.position.clone().add(new THREE.Vector3(0, sizeOf(id, f)[1]! / 2, 0))
    const on = middle.clone().project(camera)
    if (on.z > 1) return null
    // Along the floor also for a camera that looks down.
    const ahead = new THREE.Vector3(0, 1, 0).cross(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion))
    return { across: (on.x + 1) * 50, deep: middle.sub(camera.position).dot(ahead), faces: facing(f, id, 0) }
  }
  return {
    from: (f) => {
      const camera = shoot(f)?.camera
      return camera ? { position: camera.position, quaternion: camera.quaternion, focalLength: camera.getFocalLength() } : null
    },
    seen,
    covered,
    clear,
    close,
    place,
    front: (f, id, turned = 0) => {
      const camera = shoot(f)?.camera
      if (!camera) return 'nothing of them'
      const face = faceOf(f, id, turned).setY(0)
      const there = camera.position.clone().sub(all[f]!.poses[id]!.position).setY(0)
      const off = THREE.MathUtils.radToDeg(face.angleTo(there))
      const side = face.clone().cross(there).y > 0 ? 'left' : 'right'
      const seen =
        off < 25
          ? 'their face from the front'
          : off < 65
            ? `their face with more of its ${side} side`
            : off < 115
              ? `the ${side} side of their face`
              : off < 155
                ? `the back of their head and a little of the ${side} cheek`
                : 'only the back of their head'
      return `${seen}, turned ${facing(f, id, turned)}`
    },
    rise: (f, id) => {
      const camera = shoot(f)?.camera
      if (!camera) return null
      const [feet, head] = [0, sizeOf(id, f)[1]!].map((up) =>
        all[f]!.poses[id]!.position.clone()
          .add(new THREE.Vector3(0, up, 0))
          .project(camera),
      )
      return feet!.z > 1 || head!.z > 1 ? null : { head: (1 - head!.y) * 50, feet: (1 - feet!.y) * 50 }
    },
    before: (f, hand) => {
      const shot = shoot(f)
      const hits = shot && onTheWay(shot.camera, hand, [...shot.bodies, ...walls])
      if (!hits) return null
      // A grip, a post or a wire hides no hand: what does is wider than one both ways.
      const wide = (id: string): boolean => sizeOf(id, f).filter((v) => v > 0.12).length > 1
      return [...new Set(hits.filter((hit) => !hit.object.name || wide(hit.object.name)).map((hit) => hit.object.name || 'a wall'))]
    },
  }
}

const reviewFile = (root: string, sceneId: string): string => join(root, '.forelens', 'reviews', `${sceneId}.json`)
function readReview(root: string, sceneId: string): Review | null {
  try {
    return ReviewSchema.parse(JSON.parse(readFileSync(reviewFile(root, sceneId), 'utf8')))
  } catch {
    return null // never reviewed
  }
}
export function ownReviews(root: string, sceneId: string): { file: string; review: OwnReview }[] {
  const folder = dirname(reviewFile(root, sceneId))
  if (!existsSync(folder)) return []
  return readdirSync(folder).flatMap((name) => {
    if (!name.startsWith('white-own-')) return []
    try {
      const review = OwnReviewSchema.parse(JSON.parse(readFileSync(join(folder, name), 'utf8')))
      return review.scene === sceneId ? [{ file: join(folder, name), review }] : []
    } catch {
      return [] // being written
    }
  })
}
// The same without its actors.
export const brokenByItself = (root: string, sceneId: string): number => readReview(root, sceneId)?.broken ?? 0
// How many changes of the scene as it is now have to be mended, with what its actors found of themselves; null when it
// has not been judged as it is now.
export function brokenChanges(root: string, sceneId: string, mark: string): number | null {
  const all = [readReview(root, sceneId), ...ownReviews(root, sceneId).map((o) => o.review)]
  return all.every((r) => r?.mark === mark) ? all.reduce((sum, r) => sum + r!.broken, 0) : null
}

export const JUDGE = `You judge whether a scene staged in 3D for a film could really have been filmed that way. You did not build it, and nobody asks you to be kind: a video model copies this white model, with everything impossible in it.

${WHITE_MODEL}

You get every change of the scene, with where everything is as each begins, in its middle and as it ends, and pictures of it.

Judge every single change by these principles, from which all the rest follows:
${PRINCIPLES}

For each change ask: what causes it, is that cause there and at work on the very frame it begins, does the body or thing get from the state before to the state after as it would in life, and does the picture tell it? Work it out from the numbers and check it in the pictures. A change that leaves out what must come before it (nobody walks up, no hand arrives, no turn) is broken even if everything else about it is right.

Where a cut leaves out time, somebody or something is at once somewhere else, and nobody sees the way there: that holds when they can have got there in the time the story leaves out and nothing seen on either side speaks against it, and is broken when the plan has the movement go on over the cut.

What was taken on somebody's word comes first: whoever built the scene said something is held, fixed, able to or meant to, and the check let it pass for that. You are the first to ask. It holds when you can point to what makes it so: a part seen on a base picture, a size, a line of the plan, or how such a thing plainly works (a lid turns on its hinge, a lever on its pin, a door closer shuts the door). It does not hold because it is said, however well it is put, and when it does not, what the check found is there and is severe.

Then the planned shots, each a question of its own: find the shot in the white model and hold it against the plan's words. Who and what they say is seen has to be seen, from that side, at that size, doing that in that order, and nobody and nothing may be cut off or hidden that the words need. A shot may be told in another way than planned, or two of them in one, as long as everything the words say is seen; what the white model cannot show (faces, light, looks, tracks and what lies on things, sound, what hands do, a change within a thing) is not asked here. Each is a picture too: when a third of it or more has nothing in it, bare sky, bare wall or bare ground, and the plan does not leave it empty for a reason, or when what tells where we are, a roof, a door, is cut to a sliver, it is major, and mend says whether the camera goes nearer, lower or is turned. And each house, room and piece of furniture in it is whole as far as this camera sees: look at the ends of every roof and wall for a place where the sky or the ground behind shows through it. A roof with no wall under its end, a wall that is only a front, a table without a leg could not stand there: that is severe, and mend names the part to build.

What is not a fault: people are drawn as pillars with a beak where they look, without arms, legs or a bend in the body, and a seated body overlaps its seat. No hand is in the picture: the numbers give a point for one only to say who acts on a thing, and from when to when. Ask of it only that the body stands within reach, turned the right way, that it is at the thing by the time the thing begins to change, and that a thing it carries goes along with it. Which corner, edge or side it takes, how it grips, pinches or turns over a small thing, the way it takes through the air and where the other hand rests are told to the video model in words, and are no fault here, however exactly the plan has them. How arms, legs and feet bend is not in it, and the video model bends them as a living body does: judge where the body stands, which way it is turned and how high it is, whether a hand can get to its point from there, and whether the pillar itself runs into something, never an elbow, a knee, a shin or a sole, also when another picture in the project shows a figure with limbs; every thing is one solid shape in one colour: how paper, cloth, food, water or a bag folds, bends, opens, tears or pours is told to the video model in words, never by the white model. It holds when the thing keeps its shape through that, or has its new shape from one frame to the next, with the hand that does it there at that moment; it does not when the thing is stretched or squashed bit by bit to look like it. A planned shot with such a change is told as soon as the body, the thing and the camera are where its words have them; sizes are rough to 3 cm and times to 3 frames; how good the shot looks is not yours to judge. What is said to be meant by the story, or done by a machine, holds when those words name a cause that can act there and then.

Give the cause in "found", in a few words (for a planned shot, on which frames it is told), and for one that does not hold in "mend" which principle or which words of the plan it breaks and the smallest change that mends it, with frames and places. A change that could never happen is severe, since the video model copies it.`

export interface ReviewWork {
  root: string
  sceneId: string
  // What the user calls the scene.
  title: string
  mark: string
  bundle: SceneBundle
  // What is meant to go against nature in this film, and why.
  meant: string[]
  // What the builder says of the scene besides that, which nobody has checked, as questions.
  claimed?: string[]
  // The planned shots of the scene, in the plan's words.
  planned: string[]
  // The base picture of each person, thing and place in it: "name: file".
  looks: string[]
  judge: Judge
  // Pictures of the scene at these frames, put into the project; their paths.
  pictures(frames: number[]): Promise<string[]>
  signal?: AbortSignal | undefined
}

const MOST_PICTURES = 27

// How large each is seen, which way each turns, where the hands are, who is where from what and in front of what, and what causes each change of the scene as it is now, as far as it was judged.
export function causesOf(root: string, sceneId: string, bundle: SceneBundle): string[] {
  const { changes, contacts, covers, relations, framed } = changesOf(bundle)
  const { verdicts } = readReview(root, sceneId) ?? { verdicts: {} as Kept['verdicts'] }
  return [
    ...framed,
    ...contacts,
    ...relations,
    ...covers,
    ...changes.map((c) => `${c.text.split('\n')[0]}${verdicts[c.key]?.holds ? ` Its cause: ${verdicts[c.key]!.found}` : ''}`),
  ]
}

// Has every change and every planned shot nobody has judged yet judged, and says how the scene stands.
export async function reviewScene({
  root,
  sceneId,
  title,
  mark,
  bundle,
  meant,
  claimed = [],
  planned,
  looks,
  judge,
  pictures,
  signal,
}: ReviewWork): Promise<string> {
  const { setting, changes, contacts, covers, relations, turns } = changesOf(bundle)
  const segments = resolveSegments(bundle.cut, bundle.scene.lengthFrames)
  const frames = segments.map((x) => Math.floor((x.startFrame + x.endFrame) / 2))
  const shots: (Question & { frames: number[] })[] = planned.map((words, i) => ({
    // Whatever changes in the scene can change what a shot shows.
    key: createHash('sha256').update(`${mark}\n${words}`).digest('hex').slice(0, 16),
    text: `Planned shot ${i + 1}: ${words}`,
    place: `shot ${i + 1}`,
    frames: segments.flatMap((x) => [x.startFrame, Math.floor((x.startFrame + x.endFrame) / 2), x.endFrame - 1]),
  }))
  const claims = [
    ...claimsOf(bundle),
    ...meant.map((m) => ({
      text: `This is said to go against nature because the story wants it: "${m}" Does the plan say so, in the script or in a shot, and only that much?`,
      frames: [0],
    })),
    ...claimed.map((text) => ({ text, frames })),
  ].map((c) => ({
    ...c,
    text: `Said by whoever built the scene, and checked by nobody yet. ${c.text}`,
    key: createHash('sha256').update(c.text).digest('hex').slice(0, 16),
    place: 'claims',
  }))
  const wanted = wantedInWhite(await wantedOfFilm(root, judge, signal)).map((q) => ({ ...q, frames }))
  const questions = [...claims, ...changes.map((c) => ({ ...c, place: 'changes' })), ...shots, ...wanted]
  const known: Kept = { ...(readReview(root, sceneId) ?? unjudged('white', title)), stage: 'white', title }
  const { verdicts, open, left, note } = await judgeOpen({
    questions,
    known,
    keep: (kept, whole) => {
      const file = reviewFile(root, sceneId)
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify({ mark: whole ? mark : '', broken: heldBackBy(kept).length, ...kept } satisfies Review, null, 1))
    },
    instructions: JUDGE,
    message: async (asked) => {
      const wanted = [...new Set(asked.flatMap((q) => questions[q.n - 1]!.frames))]
        .sort((x, y) => x - y)
        .filter((f, i, list) => i === 0 || f - list[i - 1]! >= 2)
      const shown =
        wanted.length <= MOST_PICTURES
          ? wanted
          : Array.from({ length: MOST_PICTURES }, (_, i) => wanted[Math.round((i * (wanted.length - 1)) / (MOST_PICTURES - 1))]!)
      const files = await pictures(shown)
      return [
        setting,
        ...(looks.length > 0
          ? ['', 'Their base pictures, on which they are as they really look; open those of whatever you judge by its parts:', ...looks.map((l) => `- ${l}`)]
          : []),
        '',
        `${claims.length > 0 ? "First what was taken on somebody's word, then every" : 'Every'} change, in order${planned.length > 0 ? ', and then every planned shot' : ''}:`,
        ...questions.map((q, i) => `${i + 1}. ${asked.some((x) => x.n === i + 1) ? '' : '[already judged: holds] '}${q.text}`),
        '',
        `Pictures of the white model, each with its frame number in the corner; open them first: ${files.join(', ')}.`,
        `Judge ${asked.length === questions.length ? 'every one of them' : `these, which are new or different: ${asked.map((q) => q.n).join(', ')}`}.`,
      ].join('\n')
    },
    judge,
    signal,
  })
  if (open.length === 0)
    return `Nothing keeps scene ${sceneId} from going on: record it and make its sample.${left.length > 0 ? ` Noted, to be mended when you next change the scene and not before; the user reads it with the sample:\n${told(left)}\n` : ''} What causes each, for the prompt:\n${changes.map((c, i) => `${i + 1}. ${c.text.split('\n')[0]} — ${verdicts.get(c.key)?.found ?? 'changed since it was judged: see to its cause yourself'}`).join('\n')}${contacts.length > 0 ? `\nWhere the hands are, which the white model does not show and the prompt has to say:\n${contacts.map((c) => `- ${c}`).join('\n')}` : ''}${turns.length > 0 ? `\nWhich way each person turns, which the prompt has to say each time, by what they turn to in the picture and what the camera sees of them:\n${turns.map((c) => `- ${c}`).join('\n')}` : ''}${relations.length > 0 ? `\nWhere each person is from what is near them, in all three directions: the prompt says it of what they sit on, go round, reach for or stand close to, and the white model shows the rest:\n${relations.map((c) => `- ${c}`).join('\n')}` : ''}${covers.length > 0 ? `\nWho is in front of what as the camera sees it, for the same:\n${covers.map((c) => `- ${c}`).join('\n')}` : ''}`
  return `${open.length} of the ${questions.length} changes and planned shots of scene ${sceneId} do not hold:\n${told(open, note)}\nMend each at its cause, not only on the frame it shows, and look at what else the same cause touches. A planned shot whose words cannot be told is the director's to change. Then run check_scene and review_scene again: what you changed goes on without a second look, so be sure of it yourself, and what you left as it was is judged again.`
}
