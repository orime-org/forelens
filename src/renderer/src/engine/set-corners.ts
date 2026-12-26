import * as THREE from 'three'
import type { SceneBundle } from '../../../shared/scene-file.js'

type Thing = { node: THREE.Object3D; box: THREE.Box3 }
type Stand = { from: THREE.Vector3; at: THREE.Vector3 }

// The four high corners of the set, those that see the most things first; of two that see as much, the one opposite
// the first.
export function corners(all: Thing[], bundle: SceneBundle): Stand[] {
  const centre = (t: Thing): THREE.Vector3 => t.box.getCenter(new THREE.Vector3())
  const middleOf = (list: number[]): number => list.sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0
  const heart = new THREE.Vector3(middleOf(all.map((t) => centre(t).x)), 0, middleOf(all.map((t) => centre(t).z)))
  // What stands far off, such as the other end of a phone call, is another place.
  const things = all.filter((t) => t.box.distanceToPoint(heart) < 8)
  const box = things.reduce((b, t) => b.union(t.box), new THREE.Box3())
  if (box.isEmpty()) box.set(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 2, 2))
  const at = box.getCenter(new THREE.Vector3()).setY(Math.min(box.min.y + 0.8, box.max.y))
  if (bundle.room) box.set(new THREE.Vector3(...bundle.room.min), new THREE.Vector3(...bundle.room.max)).expandByScalar(-0.25)
  else box.expandByVector(new THREE.Vector3(1.2, 0, 1.2)).max.setY(Math.max(box.max.y - 0.2, 2.4))
  const ray = new THREE.Raycaster()
  const seen = (from: THREE.Vector3): number =>
    things.filter((t) => {
      ray.set(from, centre(t).sub(from).normalize())
      const hit = ray.intersectObjects(
        things.map((x) => x.node),
        true,
      )[0]
      for (let o: THREE.Object3D | null = hit?.object ?? null; o; o = o.parent) if (o === t.node) return true
      return false
    }).length
  const stands = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([x, z]) => {
    const from = new THREE.Vector3(x ? box.max.x : box.min.x, box.max.y, z ? box.max.z : box.min.z)
    return { from, at, sees: seen(from) }
  })
  const first = stands.reduce((a, b) => (b.sees > a.sees ? b : a))
  const second = stands.filter((s) => s !== first).sort((a, b) => b.sees - a.sees || b.from.distanceTo(first.from) - a.from.distanceTo(first.from))[0]!
  return [first, second]
}
