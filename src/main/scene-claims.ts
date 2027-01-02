import type { SceneBundle } from '../shared/scene-file.js'
import { REAL_WORLD } from '../shared/world.js'
import { ceilingSolid, distance, floorSolid, wallSolids } from './physics-geometry.js'
import { physicsScene } from './physics-scene.js'

// What nothing is checked on because whoever built the scene says so. The check of movements believes a scene: what is
// attached or fixed does not fall, what has a reason is let pass, whoever is given longer arms reaches further. A bag was
// filmed stuck to the back of a chair that way. So each such word is a question of its own to somebody who did not build
// it, and a new way to be let off a check belongs in here.
export interface Claim {
  text: string
  frames: number[]
}

// How what is measured in a scene names a person or a thing: a name that is the id itself stands once.
export const calledIn = (b: SceneBundle, id: string): string => (b.names[id] && b.names[id] !== id ? `${b.names[id]} (${id})` : id)

export function claimsOf(b: SceneBundle): Claim[] {
  const s = physicsScene(b)
  const { tolerance, gravity } = b.world
  const n = b.scene.lengthFrames
  const name = (id: string): string => calledIn(b, id)
  const metres = (v: number): string => `${Math.round(v * 100) / 100} m`
  const time = (from: number, to: number): string =>
    `frames ${from}-${to} (${Math.round((from / b.fps) * 100) / 100}-${Math.round((to / b.fps) * 100) / 100} s)`
  const claims: Claim[] = []

  const building = b.room ? [...wallSolids(b.room), floorSolid(b.room), ceilingSolid(b.room)] : []
  for (const id of s.ids) {
    const shape = b.shapes[id]!
    if (shape.fixed && gravity !== 0) {
      const mine = s.solid(id, 0)
      const near = s.ids
        .filter((o) => o !== id)
        .map((o) => ({ what: name(o), away: distance(mine, s.solid(o, 0)) }))
        .concat(building.map((x) => ({ what: 'the walls, floor or ceiling', away: distance(mine, x) })))
        .concat(b.room ? [] : [{ what: 'the ground', away: Math.max(0, s.heightOf(id, 0)) }])
        .sort((x, y) => x.away - y.away)[0]
      if (!near || near.away > tolerance)
        claims.push({
          text: `${name(id)} is said to be fixed to the building, so nothing checks what holds it up. It touches nothing: ${near ? `${near.what} is nearest, ${metres(near.away)} away` : 'there is nothing around it'}. What fixes it there, and is that seen or plain to anybody?`,
          frames: [0],
        })
    }
    if (shape.limits)
      claims.push({
        text: `${name(id)} is given limits of its own, by which its speed and reach were checked: ${Object.entries(shape.limits)
          .map(([k, v]) => `${k} ${v}`)
          .join(', ')} (for others here: ${Object.keys(shape.limits)
          .map((k) => `${k} ${b.world[k as 'reach']}`)
          .join(', ')}; metres and seconds). Can it do that, by what it is in this story?`,
        frames: [0],
      })
    if (s.flies(id)) claims.push({ text: `${name(id)} is said to fly by itself, so it never falls. Is it something that flies?`, frames: [0] })
    // Worn or carried other than in a hand; moved from point to point of the same body, it is one stay.
    const wornBy = (f: number): string | undefined => {
      const held = s.heldBy(id, f)
      return held && s.isPerson(held.entityId) && !/hand/i.test(held.point) ? held.entityId : undefined
    }
    for (let from = 0; from < n; from++) {
      const wearer = wornBy(from)
      if (wearer === undefined) continue
      let to = from
      while (to < n - 1 && wornBy(to + 1) === wearer) to++
      const gap = s.gapTo(wearer, id, from)
      claims.push({
        text: `${time(from, to)}: ${name(id)} is said to stay on ${name(wearer)} at the point "${s.heldBy(id, from)!.point}", ${metres(gap)} from the middle of their body, with no hand on it. By which part of it, on which part of them, does it stay on while they do what they do here (a strap over the shoulder, a pocket, a lap)?`,
        frames: [from],
      })
      from = to
    }
  }
  for (const w of b.waivers)
    if (!w.gone && w.by !== 'user')
      claims.push({
        text: `${time(w.startFrame, w.endFrame)}: the check of movements found something wrong with ${name(w.entityId)} (${w.rule}), and it was let pass for this reason: "${w.reason}" Is that so, by the sizes, the base pictures and the plan, and does it explain all of it?`,
        frames: [Math.min(w.startFrame, n - 1)],
      })
  const own = (Object.keys(REAL_WORLD) as (keyof typeof REAL_WORLD)[]).filter((k) => k !== 'speeds' && b.world[k] !== REAL_WORLD[k])
  if (own.length > 0)
    claims.push({
      text: `This film is given a world of its own, by which everything was checked: ${own.map((k) => `${k} ${String(b.world[k])} (the real one: ${String(REAL_WORLD[k])})`).join(', ')}. Does the story take place in such a world?`,
      frames: [0],
    })
  return claims
}
