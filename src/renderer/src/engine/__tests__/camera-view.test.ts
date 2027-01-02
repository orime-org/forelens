import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { Camera } from '../../../../shared/camera.js'
import { verticalFov } from '../../../../shared/vendor/blockout/camera.js'
import { buildThreeCamera } from '../camera-view.js'

const cam: Camera = { id: 'cam-a', position: [3, 1.6, 4], target: [0, 1.2, 0], focalLength: 50, sensor: 'super35' }

describe('buildThreeCamera', () => {
  it('uses the lens field of view at the project aspect', () => {
    const c = buildThreeCamera(cam, 16 / 9)
    expect(c.fov).toBeCloseTo((verticalFov('super35', 50, 16 / 9) * 180) / Math.PI, 6)
    expect(c.aspect).toBeCloseTo(16 / 9, 9)
  })

  it('gives the preview and the export identical projection and view matrices', () => {
    const preview = buildThreeCamera(cam, 16 / 9)
    const exported = buildThreeCamera(cam, 16 / 9)
    expect(preview.projectionMatrix.toArray()).toEqual(exported.projectionMatrix.toArray())
    expect(preview.matrixWorldInverse.toArray()).toEqual(exported.matrixWorldInverse.toArray())
  })

  it('leans with its roll: above 0 the horizon falls to the right, and it looks the same way', () => {
    const level = buildThreeCamera(cam, 16 / 9)
    const c = buildThreeCamera({ ...cam, roll: 15 }, 16 / 9)
    const aside = new THREE.Vector3(1, 0, 0).applyQuaternion(level.quaternion).add(new THREE.Vector3(...cam.target))
    expect(Math.abs(aside.clone().project(level).y)).toBeLessThan(1e-6)
    expect(aside.project(c).y).toBeLessThan(-0.01)
    expect(c.getWorldDirection(new THREE.Vector3()).distanceTo(level.getWorldDirection(new THREE.Vector3()))).toBeLessThan(1e-9)
  })

  it('looks from its position toward its target', () => {
    const c = buildThreeCamera(cam, 16 / 9)
    expect(c.position.toArray()).toEqual([3, 1.6, 4])
    const forward = c.getWorldDirection(c.position.clone()).toArray()
    const len = Math.hypot(-3, -0.4, -4)
    expect(forward[0]).toBeCloseTo(-3 / len, 6)
    expect(forward[2]).toBeCloseTo(-4 / len, 6)
  })
})
