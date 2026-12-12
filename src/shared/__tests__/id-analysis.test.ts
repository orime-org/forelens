import { describe, expect, it } from 'vitest'
import { angleBin, countColors, visibleFace } from '../id-analysis.js'

describe('angleBin', () => {
  // A person at the origin facing +Z (yaw 0).
  const bin = (camera: [number, number, number], yawDeg = 0) => angleBin(yawDeg, [0, 0, 0], camera)

  it('splits the angle between facing and camera into five bands', () => {
    expect(bin([0, 1.6, 3])).toBe('front')
    expect(bin([2, 1.6, 2])).toBe('front-side')
    expect(bin([3, 1.6, 0])).toBe('side')
    expect(bin([2, 1.6, -2])).toBe('back-side')
    expect(bin([0, 1.6, -3])).toBe('back')
  })

  it('turns with the person', () => {
    expect(bin([3, 1.6, 0], 90)).toBe('front')
    expect(bin([-3, 0.2, 0], 90)).toBe('back')
  })

  it('ignores camera height', () => {
    expect(bin([0, 10, 3])).toBe('front')
  })
})

describe('countColors', () => {
  it('counts RGBA pixels per known colour and ignores the rest', () => {
    const px = new Uint8Array([255, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255, 9, 9, 9, 255])
    expect(countColors(px, { a: 0xff0000, b: 0x00ff00, c: 0x0000ff })).toEqual({ a: 2, b: 1, c: 0 })
  })
})

describe('visibleFace', () => {
  it('names the face with more pixels, or hidden when neither shows', () => {
    expect(visibleFace(120, 3)).toBe('front')
    expect(visibleFace(0, 40)).toBe('back')
    expect(visibleFace(0, 0)).toBe('hidden')
  })
})
