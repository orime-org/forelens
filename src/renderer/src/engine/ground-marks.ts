import * as THREE from 'three'
import { groundMarks } from '../../../shared/ground-marks.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { DrawnAs } from './scene-graph.js'

const COLORS = { snow: 0x76828f, mud: 0x2b2119, sand: 0x86704f }

// The footprints and wheel lines in soft ground: those of the scenes before, and those of this one as they are made.
export function drawMarks(bundle: SceneBundle, as: DrawnAs): { mesh: THREE.InstancedMesh; show(frame: number): void } | null {
  const marks = [...(bundle.before ?? []), ...groundMarks(bundle, bundle.soft ?? [])]
  if (marks.length === 0) return null
  const flat = new THREE.CircleGeometry(0.5, 16).rotateX(-Math.PI / 2)
  // Pulled towards the camera, so that ground modelled a little uneven does not swallow them.
  const material = new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 })
  const mesh = new THREE.InstancedMesh(flat, material, marks.length)
  mesh.name = 'ground-marks'
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  const up = new THREE.Vector3(0, 1, 0)
  marks.forEach(({ of, position: [x, y, z], yawDeg, long, wide }, i) => {
    const turn = new THREE.Quaternion().setFromAxisAngle(up, THREE.MathUtils.degToRad(yawDeg))
    mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.01, z), turn, new THREE.Vector3(wide, 1, long)))
    mesh.setColorAt(i, new THREE.Color(as === 'white' ? 0x5c5c5c : COLORS[of]))
  })
  // In the order they are made, so a frame shows the first so many of them.
  return { mesh, show: (frame) => void (mesh.count = marks.filter((m) => m.frame <= frame).length) }
}
