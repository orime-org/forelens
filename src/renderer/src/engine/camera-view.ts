import * as THREE from 'three'
import { cameraPose, type Camera } from '../../../shared/camera.js'
import { verticalFov } from '../../../shared/vendor/blockout/camera.js'

// Preview and export both build their camera here, at the project aspect, so the two always frame the same picture.
export function buildThreeCamera(camera: Camera, aspect: number): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(50, aspect, 0.05, 200)
  poseCamera(c, camera, 0, 24)
  return c
}

// Puts a camera where it is at a frame.
export function poseCamera(c: THREE.PerspectiveCamera, camera: Camera, frame: number, fps: number): void {
  const pose = cameraPose(camera, frame, fps)
  c.fov = THREE.MathUtils.radToDeg(verticalFov(camera.sensor, pose.focalLength, c.aspect))
  c.position.set(...pose.position)
  c.lookAt(...pose.target)
  c.rotateZ(THREE.MathUtils.degToRad(camera.roll ?? 0))
  c.updateMatrixWorld(true)
  c.updateProjectionMatrix()
}
