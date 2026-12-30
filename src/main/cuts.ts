import * as THREE from 'three'
import { resolveSegments } from '../shared/edit-version.js'
import { evaluateFrame } from '../shared/evaluate.js'
import { poses, sizeAt } from '../shared/pose.js'
import type { SceneBundle } from '../shared/scene-file.js'
import { physicsScene } from './physics-scene.js'
import { viewOf, type View } from './scene-review.js'

const MEND =
  'Make the two one shot, with the push, pull, pan or track inside it, or give the second a clearly different picture: from the other end of their look, from thirty degrees further round or more, a whole size nearer or wider.'

interface Looked {
  look: View
  all: { frames: ReturnType<typeof evaluateFrame>; poses: ReturnType<typeof poses> }[]
  sizeOf(id: string, f: number): number[]
}
// What the camera on air sees on these frames.
function lookOn(b: SceneBundle, at: number[]): Looked {
  const all: Looked['all'] = []
  for (const f of at) {
    const frames = evaluateFrame(b.scene, f)
    all[f] = { frames, poses: poses(frames, b.shapes, b.world.gravity) }
  }
  const sizeOf = (id: string, f: number): number[] => sizeAt(b.shapes[id]!, all[f]!.frames[id]!)
  return { look: viewOf(b, Object.keys(b.scene.entities), all, sizeOf), all, sizeOf }
}

// The rule of every film: no cut where the picture may go on, and where there is one, a clearly different shot. A video
// model draws each side of a cut anew, so two sides that should be the same never are, and the same people from nearly the
// same place and nearly as large look as if the camera had jerked. It is measured, every time a scene is checked: thirty
// degrees are the trade's rule, and one size of shot to the next is about 1.4 times.
export function cutsOpen(b: SceneBundle): string[] {
  const n = b.scene.lengthFrames
  const segments = resolveSegments(b.cut, n)
  if (segments.length < 2) return []
  const s = physicsScene(b)
  const { look, all, sizeOf } = lookOn(
    b,
    segments.slice(1).flatMap(({ startFrame }) => [startFrame - 1, startFrame]),
  )
  return segments.flatMap((shot, i) => {
    const f = shot.startFrame
    if (i === 0 || shot.jump || shot.madeBy === 'code' || segments[i - 1]!.madeBy === 'code') return []
    const [was, is] = [look.from(f - 1), look.from(f)]
    if (!was || !is) return []
    const where = `the cut from ${segments[i - 1]!.shotId} to ${shot.shotId} at frame ${f} (${(f / b.fps).toFixed(2)} s)`
    const zoom = is.focalLength / was.focalLength
    if (was.position.distanceTo(is.position) < 0.1 && was.quaternion.angleTo(is.quaternion) < 0.05 && Math.abs(zoom - 1) < 0.05)
      return [`${where} goes from a picture to the same picture: the camera stands where it stood and looks where it looked. ${MEND}`]
    const [before, after] = [look.seen(f - 1), look.seen(f)]
    const both = s.ids.filter((id) => s.isPerson(id) && (before[id] ?? 0) > 0 && (after[id] ?? 0) > 0)
    if (both.length === 0) return []
    const middle = both
      .reduce((sum, id) => sum.add(all[f]!.poses[id]!.position).add(new THREE.Vector3(0, sizeOf(id, f)[1]! / 2, 0)), new THREE.Vector3())
      .divideScalar(both.length)
    const [one, two] = [was, is].map((c) => c.position.clone().sub(middle)) as [THREE.Vector3, THREE.Vector3]
    const apart = THREE.MathUtils.radToDeg(one.angleTo(two))
    const larger = (zoom * one.length()) / two.length()
    if (apart >= 30 || Math.max(larger, 1 / larger) >= 1.4) return []
    return [
      `${where} goes to nearly the same picture: the camera is ${Math.round(apart)}° further round ${both.map((id) => b.names[id] ?? id).join(' and ')} and they are ${larger.toFixed(2)} times as large. ${MEND}`,
    ]
  })
}

// Something that passes before the lens hides a cut or gives depth; over a second of it is taken for a picture that has
// gone black. Looked at eight times a second.
const FULL = 80
export function coverOpen(b: SceneBundle): string[] {
  const n = b.scene.lengthFrames
  const step = Math.max(1, Math.round(b.fps / 8))
  const at = Array.from({ length: Math.ceil(n / step) }, (_, i) => i * step)
  const { look } = lookOn(b, at)
  const drawn = resolveSegments(b.cut, n).filter((x) => x.madeBy === 'code')
  const runs: { from: number; to: number; id: string }[] = []
  let last = -1
  for (const f of at) {
    const close = drawn.some((x) => f >= x.startFrame && f < x.endFrame) ? undefined : look.close(f)
    if (!close || close.share < FULL) continue
    if (runs.length > 0 && last === f - step) runs.at(-1)!.to = f
    else runs.push({ from: f, to: f, id: close.id })
    last = f
  }
  return runs
    .filter(({ from, to }) => to - from > b.fps)
    .map(
      ({ from, to, id }) =>
        `From ${(from / b.fps).toFixed(2)} to ${(to / b.fps).toFixed(2)} s ${b.names[id] ?? id} close before the camera fills the picture and hides what it looks at; after a second a viewer takes it for a picture gone black. Have it pass in less than a second, leave a good part of the picture free, or put the camera elsewhere.`,
    )
}

// All about the pictures of a scene that the program measures and that holds it back.
export const picturesOpen = (b: SceneBundle): string[] => [...cutsOpen(b), ...coverOpen(b)]
export function picturesText(b: SceneBundle): string {
  const open = picturesOpen(b)
  return open.length > 0
    ? `Cuts and pictures that no viewer would understand, and the scene goes no further with them:\n${open.map((x) => `- ${x}`).join('\n')}\n`
    : ''
}
