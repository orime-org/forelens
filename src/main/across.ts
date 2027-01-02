import type { SceneBundle } from '../shared/scene-file.js'
import { resolveSegments } from '../shared/edit-version.js'
import { calledIn } from './scene-claims.js'
import type { View } from './scene-review.js'

// Nearer to each other than this, in per cent of the picture's width, neither is left of the other.
const APART = 3

// Who is where across each picture, from its left edge to its right. Told only who is beside whom, whoever writes the
// words of a shot works it out from a plan of the room and gets it the wrong way round as soon as the camera looks back.
// Extras who are next to each other are told as one; how many there are is on the list of things.
export function acrossOf(b: SceneBundle, people: string[], extra: (id: string) => boolean, look: Pick<View, 'seen' | 'place'>): string[] {
  const order = (f: number): string => {
    const seen = look.seen(f)
    const all = people.flatMap((id) => {
      const at = seen[id]! > 0 ? look.place(f, id) : null
      return at ? [{ id, ...at }] : []
    })
    if (all.length < 2 || all.every((x) => extra(x.id))) return ''
    const sorted = all.toSorted((x, y) => x.across - y.across)
    const groups: { said: string; extras: boolean }[] = []
    let stack: typeof sorted = []
    const close = (): void => {
      if (stack.length === 0) return
      const named = stack.filter((x) => !extra(x.id)).toSorted((x, y) => y.deep - x.deep)
      const extras = stack.length > named.length
      const last = groups.at(-1)
      if (named.length > 0 || last?.said !== '') groups.push({ said: named.map((x) => calledIn(b, x.id)).join(' behind '), extras })
      stack = []
    }
    for (const x of sorted) {
      if (stack.length > 0 && x.across - stack.at(-1)!.across >= APART) close()
      stack.push(x)
    }
    close()
    return groups.map((g) => [...(g.said ? [g.said] : []), ...(g.extras ? ['extras'] : [])].join(' with ')).join(', ')
  }
  return resolveSegments(b.cut, b.scene.lengthFrames).flatMap((x, i) => {
    const moments = [
      ['', x.startFrame],
      ['in its middle ', Math.floor((x.startFrame + x.endFrame) / 2)],
      ['at its end ', x.endFrame - 1],
    ] as const
    const said = moments.map(([when, f]) => ({ when, order: order(f) }))
    const runs = said.filter((s, k) => k === 0 || s.order !== said[k - 1]!.order)
    if (runs.every((r) => r.order === '')) return []
    return [`shot ${i + 1}, from the left edge of the picture to the right: ${runs.map((r) => `${r.when}${r.order || 'nobody beside another'}`).join('; ')}.`]
  })
}
