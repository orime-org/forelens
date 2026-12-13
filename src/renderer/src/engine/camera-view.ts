import * as THREE from 'three'
import type { Camera } from '../../../shared/camera.js'
import { verticalFov } from '../../../shared/vendor/blockout/camera.js'

// Preview and export both build their camera here, at the project aspect, so the two always frame the same picture.
export function buildThreeCamera(camera: Camera, aspect: number): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(verticalFov(camera.sensor, camera.focalLength, aspect)), aspect, 0.05, 200)
  c.position.set(...camera.position)
  c.lookAt(...camera.target)
  c.updateMatrixWorld(true)
  c.updateProjectionMatrix()
  return c
}
