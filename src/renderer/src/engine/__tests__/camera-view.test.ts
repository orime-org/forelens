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

  it('looks from its position toward its target', () => {
    const c = buildThreeCamera(cam, 16 / 9)
    expect(c.position.toArray()).toEqual([3, 1.6, 4])
    const forward = c.getWorldDirection(c.position.clone()).toArray()
    const len = Math.hypot(-3, -0.4, -4)
    expect(forward[0]).toBeCloseTo(-3 / len, 6)
    expect(forward[2]).toBeCloseTo(-4 / len, 6)
  })
})
