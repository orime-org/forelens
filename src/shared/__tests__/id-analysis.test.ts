import { describe, expect, it } from 'vitest'
import { countColors, shotCast } from '../id-analysis.js'

describe('countColors', () => {
  it('counts RGBA pixels per known colour and ignores the rest', () => {
    const px = new Uint8Array([255, 0, 0, 255, 255, 0, 0, 255, 0, 255, 0, 255, 9, 9, 9, 255])
    expect(countColors(px, { a: 0xff0000, b: 0x00ff00, c: 0x0000ff })).toEqual({ a: 2, b: 1, c: 0 })
  })
})

describe('shotCast', () => {
  const cut = {
    id: 'cut',
    shots: [
      { shotId: 's1', cameraId: 'a', startFrame: 0 },
      { shotId: 's2', cameraId: 'b', startFrame: 3 },
    ],
  }
  it("lists every entity seen on any frame of a shot through that shot's camera", () => {
    const seen: [number, string][] = []
    const cast = shotCast(cut, 5, (frame, camera) => {
      seen.push([frame, camera])
      if (camera === 'a') return { lin: frame === 2 ? 10 : 0, mei: 0 }
      return { lin: 0, mei: frame === 4 ? 1 : 0 }
    })
    expect(cast).toEqual({ s1: ['lin'], s2: ['mei'] })
    expect(seen).toEqual([
      [0, 'a'],
      [1, 'a'],
      [2, 'a'],
      [3, 'b'],
      [4, 'b'],
    ])
  })
})
