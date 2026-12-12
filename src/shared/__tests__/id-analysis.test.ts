import { describe, expect, it } from 'vitest'
import { countColors } from '../id-analysis.js'

describe('countColors', () => {
  it('counts RGBA pixels per known colour and ignores the rest', () => {
    const px = new Uint8Array([255, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255, 9, 9, 9, 255])
    expect(countColors(px, { a: 0xff0000, b: 0x00ff00, c: 0x0000ff })).toEqual({ a: 2, b: 1, c: 0 })
  })
})
