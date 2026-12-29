import { describe, expect, it } from 'vitest'
import { cameraPose, CameraSchema, fitAspect, HANDHELD, type Camera } from '../camera.js'
import { frameSubject, verticalFov } from '../vendor/blockout/camera.js'

const deg = (r: number): number => (r * 180) / Math.PI

describe('lens optics (from Blockout)', () => {
  it('crops the sensor height for a wide delivery aspect', () => {
    // Super 35 gate 24.89 x 18.66 mm; at 16:9 the used height is 24.89 / (16 / 9) = 14.0006 mm.
    expect(deg(verticalFov('super35', 35, 16 / 9))).toBeCloseTo(22.62, 2)
  })

  it('keeps the full gate height for a portrait aspect', () => {
    expect(deg(verticalFov('super35', 35, 9 / 16))).toBeCloseTo(29.85, 2)
  })

  it('backs the camera off further for a wider shot size', () => {
    const wide = frameSubject('WS', 1.65, 'super35', 35, 16 / 9)
    const close = frameSubject('CU', 1.65, 'super35', 35, 16 / 9)
    expect(wide.distance).toBeGreaterThan(close.distance)
  })
})

describe('fitAspect', () => {
  it('pillarboxes a viewport wider than the project aspect', () => {
    expect(fitAspect({ x: 0, y: 0, width: 1000, height: 400 }, 16 / 9)).toEqual({ x: 144, y: 0, width: 711, height: 400 })
  })

  it('letterboxes a viewport taller than the project aspect', () => {
    expect(fitAspect({ x: 10, y: 20, width: 400, height: 1000 }, 16 / 9)).toEqual({ x: 10, y: 407, width: 400, height: 225 })
  })

  it('fills a viewport that already has the project aspect', () => {
    expect(fitAspect({ x: 0, y: 0, width: 1920, height: 1080 }, 16 / 9)).toEqual({ x: 0, y: 0, width: 1920, height: 1080 })
  })
})

describe('CameraSchema', () => {
  it('accepts a camera with a known sensor and a positive focal length', () => {
    expect(CameraSchema.parse({ id: 'cam-a', position: [3, 1.6, 4], target: [0, 1.2, 0], focalLength: 35, sensor: 'super35' }).id).toBe('cam-a')
  })

  it('rejects an unknown sensor or a zero focal length', () => {
    expect(() => CameraSchema.parse({ id: 'c', position: [0, 0, 0], target: [0, 0, 1], focalLength: 0, sensor: 'super35' })).toThrow()
    expect(() => CameraSchema.parse({ id: 'c', position: [0, 0, 0], target: [0, 0, 1], focalLength: 35, sensor: 'phone' })).toThrow()
    // The id names the camera's export file.
    expect(() => CameraSchema.parse({ id: 'cam a', position: [0, 0, 0], target: [0, 0, 1], focalLength: 35, sensor: 'super35' })).toThrow()
  })
})

describe('a camera carried by hand', () => {
  const steady: Camera = { id: 'cam-a', position: [0, 1.6, 4], target: [0, 1.6, 0], focalLength: 35, sensor: 'super35' }

  it('stands still without it and moves a little round its place with it, the same each time and at any frame rate', () => {
    expect(cameraPose(steady, 30, 24).position).toEqual(steady.position)
    const held: Camera = { ...steady, handheld: 'walking' }
    const [x, y, z, tilt, turn] = HANDHELD.walking[30]! as [number, number, number, number, number]
    const { position, target } = cameraPose(held, 30, 24)
    expect(position).toEqual([x / 10_000, 1.6 + y / 10_000, 4 + z / 10_000].map((v) => expect.closeTo(v, 6)))
    // It looks down -z: turned left is towards -x, tilted up towards +y.
    expect(target[0] - position[0]).toBeCloseTo((-4 * turn) / 10_000, 6)
    expect(target[1] - position[1]).toBeCloseTo((4 * tilt) / 10_000, 6)
    expect(cameraPose(held, 60, 48)).toEqual(cameraPose(held, 30, 24))
  })

  it('goes on past the end of the recording, and looks straight down without breaking', () => {
    const n = HANDHELD.running.length
    expect(cameraPose({ ...steady, handheld: 'running' }, n + 5, 24)).toEqual(cameraPose({ ...steady, handheld: 'running' }, 5, 24))
    const down = cameraPose({ ...steady, target: [0, 0, 4], handheld: 'searching' }, 7, 24)
    expect([...down.position, ...down.target].every(Number.isFinite)).toBe(true)
  })
})
