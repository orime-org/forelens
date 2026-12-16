import * as THREE from 'three'
import type { Vec3 } from '../../../shared/operations.js'

// A walk's path drawn on the free view only (layer 1, as the camera frustums are): a line per stretch between points
// and a ball on each point, the picked one in blue. Each piece knows which stretch or point it is.
export function drawPath(group: THREE.Group, path: Vec3[] | null, picked: number | null): void {
  for (const child of [...group.children]) {
    group.remove(child)
    ;(child as THREE.Mesh).geometry.dispose()
    ;((child as THREE.Mesh).material as THREE.Material).dispose()
  }
  if (!path) return
  const lift = (p: Vec3): THREE.Vector3 => new THREE.Vector3(p[0], p[1] + 0.02, p[2])
  const add = (object: THREE.Object3D): void => {
    object.layers.set(1)
    object.renderOrder = 10
    group.add(object)
  }
  path.slice(1).forEach((p, i) => {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([lift(path[i]!), lift(p)]), new THREE.LineBasicMaterial({ color: 0xe0729b, depthTest: false }))
    line.userData.segment = i
    add(line)
  })
  path.forEach((p, i) => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(i === 0 ? 0.08 : 0.07, 16, 12), new THREE.MeshBasicMaterial({ color: i === picked ? 0x2f62c9 : i === 0 ? 0x5c6573 : 0xe0729b, depthTest: false }))
    ball.position.copy(lift(p))
    ball.userData.point = i
    add(ball)
  })
}
