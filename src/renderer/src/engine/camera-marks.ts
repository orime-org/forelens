import * as THREE from 'three'
import { Line2 } from 'three/examples/jsm/lines/Line2.js'
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { plannedPose, type Camera } from '../../../shared/camera.js'

// On air is the red of the thumbnails' frame; a light blue keeps the others apart from the walls and the people.
const ON_AIR = 0xff5c5c
const OFF_AIR = 0x7db8ff
const PATH_PX = 4
const VIEW_PX = 1
// How far in front of the camera the lines of what it sees end, in metres.
const VIEW_METRES = 0.9

// Every place a moving camera passes, frame by frame; none for one that stands still or only turns or zooms.
export function cameraPath(camera: Camera): [number, number, number][] {
  const { moves } = camera
  if (!moves) return []
  const first = moves[0]!.frame
  const path = Array.from({ length: moves.at(-1)!.frame - first + 1 }, (_, i) => plannedPose(camera, first + i).position)
  return path.some((p) => Math.hypot(...p.map((v, k) => v - path[0]![k]!)) > 0.02) ? path : []
}

export interface CameraMarks {
  // Its children take their size on screen from sizePathMarks.
  group: THREE.Group
  // Follows the camera as it stands now. `faint`: another line is being worked on and has to stand out.
  show(live: boolean, faint: boolean): void
  dispose(): void
}

// A scene camera as the free view draws it (layer 1): its body, the edges of what it sees, and the whole way it goes
// as a thick line over everything else, with a ring where it starts and a dot at each place it was put.
export function cameraMarks(camera: Camera, seen: THREE.PerspectiveCamera): CameraMarks {
  const group = new THREE.Group()
  const solid = new THREE.MeshLambertMaterial({ emissiveIntensity: 0.55 })
  const flat = new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, side: THREE.DoubleSide })
  const pathLine = new LineMaterial({ linewidth: PATH_PX, depthTest: false, transparent: true })
  const viewLine = new LineMaterial({ linewidth: VIEW_PX, depthTest: false, transparent: true })

  // The camera looks along its own -z.
  const body = new THREE.Group()
  const part = (geometry: THREE.BufferGeometry, x: number, y: number, z: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, solid)
    mesh.position.set(x, y, z)
    body.add(mesh)
    return mesh
  }
  part(new THREE.BoxGeometry(0.16, 0.2, 0.32), 0, 0, 0.16)
  part(new THREE.CylinderGeometry(0.09, 0.06, 0.12, 24), 0, 0, -0.06).rotation.x = -Math.PI / 2
  for (const z of [0.08, 0.26]) part(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 24), 0, 0.18, z).rotation.z = Math.PI / 2

  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const
  const edges = corners.flatMap(([x, y], i) =>
    [
      [0, 0, 0],
      [x, y, -1],
      [x, y, -1],
      [...corners[(i + 1) % 4]!, -1],
    ].flat(),
  )
  const view = new LineSegments2(new LineSegmentsGeometry().setPositions(edges), viewLine)
  view.renderOrder = 7
  group.add(body, view)

  const path = cameraPath(camera)
  if (path.length > 0) {
    const line = new Line2(new LineGeometry().setPositions(path.flat()), pathLine)
    line.renderOrder = 8
    group.add(line)
    camera.moves!.forEach((key, i) => {
      const dot = new THREE.Mesh(i === 0 ? new THREE.RingGeometry(0.55, 1, 32) : new THREE.CircleGeometry(1, 32), flat)
      dot.position.set(...key.position)
      dot.userData.px = i === 0 ? 9 : 6
      dot.renderOrder = 9
      group.add(dot)
    })
  }
  group.traverse((o) => o.layers.set(1))

  return {
    group,
    show(live, faint) {
      for (const o of [body, view]) {
        seen.getWorldPosition(o.position)
        seen.getWorldQuaternion(o.quaternion)
      }
      const half = Math.tan(THREE.MathUtils.degToRad(seen.fov / 2)) * VIEW_METRES
      view.scale.set(half * seen.aspect, half, VIEW_METRES)
      for (const m of [solid, flat, pathLine, viewLine]) m.color.set(live ? ON_AIR : OFF_AIR)
      solid.emissive.set(live ? ON_AIR : OFF_AIR)
      for (const m of [flat, pathLine, viewLine]) m.opacity = faint ? 0.25 : 1
    },
    dispose() {
      group.removeFromParent()
      group.traverse((o) => 'geometry' in o && (o.geometry as THREE.BufferGeometry).dispose())
      for (const m of [solid, flat, pathLine, viewLine]) m.dispose()
    },
  }
}
