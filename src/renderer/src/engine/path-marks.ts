import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { Vec3 } from '../../../shared/operations.js'

// Sizes on screen, in pixels: a point's dot and the white ring round it, the area that picks it, and the line.
const DOT_PX = 6
const RING_PX = 8
const PICK_PX = 12
const LINE_PX = 3
const PATH_COLOR = 0xe0729b
const PICKED_COLOR = 0x4772b3
const RING_COLOR = 0xffffff

// A walk's path drawn on the free view only (layer 1, as the cameras are): a thick line per stretch between
// points, a dot with a white ring on each point (the picked one in blue) and a ring alone on the start point, which
// does not move. The dots and their pick areas keep one size on screen, set by sizePathMarks each time the view is
// drawn, as 3D editors draw their handles. Each stretch and each pick area knows which stretch or point it is.
export function drawPath(group: THREE.Group, path: Vec3[] | null, picked: number | null): void {
  for (const child of [...group.children]) {
    group.remove(child)
    ;(child as THREE.Mesh).geometry.dispose()
    ;((child as THREE.Mesh).material as THREE.Material).dispose()
  }
  if (!path) return
  const lift = (p: Vec3): THREE.Vector3 => new THREE.Vector3(p[0], p[1] + 0.02, p[2])
  const add = (object: THREE.Object3D, order: number): void => {
    object.layers.set(1)
    object.renderOrder = order
    group.add(object)
  }
  const disc = (geometry: THREE.BufferGeometry, color: number, at: Vec3, px: number, order: number, opacity = 1): THREE.Mesh => {
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: opacity < 1, opacity }),
    )
    mesh.position.copy(lift(at))
    mesh.userData.px = px
    add(mesh, order)
    return mesh
  }
  // Only the pick areas and the lines answer the pointer; the drawn dots and rings let it through.
  const drawnOnly = (mesh: THREE.Mesh): void => {
    mesh.raycast = () => {}
  }
  path.slice(1).forEach((p, i) => {
    const a = lift(path[i]!)
    const b = lift(p)
    const geometry = new LineGeometry()
    geometry.setPositions([a.x, a.y, a.z, b.x, b.y, b.z])
    const line = new Line2(geometry, new LineMaterial({ color: PATH_COLOR, linewidth: LINE_PX, depthTest: false }))
    line.userData.segment = i
    add(line, 10)
  })
  path.forEach((p, i) => {
    if (i === 0) drawnOnly(disc(new THREE.RingGeometry(0.55, 1, 32), RING_COLOR, p, RING_PX, 11))
    else {
      drawnOnly(disc(new THREE.CircleGeometry(1, 32), RING_COLOR, p, RING_PX, 11))
      drawnOnly(disc(new THREE.CircleGeometry(1, 32), i === picked ? PICKED_COLOR : PATH_COLOR, p, DOT_PX, 12))
    }
    disc(new THREE.CircleGeometry(1, 16), RING_COLOR, p, PICK_PX, 13, 0).userData.point = i
  })
}

// Sizes the path's dots and pick areas for the view `camera` draws into, `view` pixels in size, and turns them to
// face it; the lines take their width in pixels from the same size.
export function sizePathMarks(group: THREE.Group, camera: THREE.PerspectiveCamera, view: { width: number; height: number }): void {
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  for (const child of group.children) {
    if (child instanceof Line2) (child.material as LineMaterial).resolution.set(view.width, view.height)
    const px = child.userData.px as number | undefined
    if (px === undefined) continue
    const depth = Math.abs(child.position.clone().applyMatrix4(camera.matrixWorldInverse).z)
    child.scale.setScalar((px * 2 * depth * tan) / view.height)
    child.quaternion.copy(camera.quaternion)
  }
}
