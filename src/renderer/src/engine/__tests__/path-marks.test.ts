import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { drawPath, sizePathMarks } from '../path-marks.js'

// How far apart two points are on a viewport of `view` pixels, seen through `camera`.
const pixels = (camera: THREE.PerspectiveCamera, a: THREE.Vector3, b: THREE.Vector3, view: { width: number; height: number }): number => {
  const pa = a.clone().project(camera)
  const pb = b.clone().project(camera)
  return Math.hypot(((pa.x - pb.x) * view.width) / 2, ((pa.y - pb.y) * view.height) / 2)
}

describe('the path being adjusted on the free view', () => {
  it('draws its dots and their pick areas at a size on screen that does not change with distance', () => {
    const group = new THREE.Group()
    drawPath(
      group,
      [
        [0, 0, 0],
        [3, 0, 0],
        [3, 0, -20],
      ],
      null,
    )
    for (const distance of [4, 30]) {
      const camera = new THREE.PerspectiveCamera(50, 1.5, 0.05, 200)
      camera.position.set(0, distance, distance)
      camera.lookAt(0, 0, 0)
      camera.updateMatrixWorld()
      const view = { width: 900, height: 600 }
      sizePathMarks(group, camera, view)
      const marks = group.children.filter((c) => c.userData.px !== undefined)
      expect(marks.length).toBeGreaterThan(0)
      for (const mark of marks) {
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(mark.scale.x)
        expect(pixels(camera, mark.position, mark.position.clone().add(right), view)).toBeCloseTo(mark.userData.px as number, 0)
      }
    }
  })

  it('gives every point a pick area at least 24 pixels across, the start point included', () => {
    const group = new THREE.Group()
    drawPath(
      group,
      [
        [0, 0, 0],
        [3, 0, 0],
      ],
      null,
    )
    const pick = group.children.filter((c) => c.userData.point !== undefined && c.userData.px !== undefined)
    expect(pick.map((c) => c.userData.point).sort()).toEqual([0, 1])
    for (const c of pick) expect((c.userData.px as number) * 2).toBeGreaterThanOrEqual(24)
  })
})
