import { describe, expect, it } from 'vitest'
import { movieSeconds } from '../gateway.js'

const box = (type: string, ...parts: Buffer[]): Buffer => {
  const body = Buffer.concat(parts)
  const head = Buffer.alloc(8)
  head.writeUInt32BE(body.length + 8)
  head.write(type, 4, 'latin1')
  return Buffer.concat([head, body])
}
const stating = (type: string, at: number, seconds: number): Buffer => {
  const body = Buffer.alloc(100)
  if (type === 'mvhd') body.writeUInt32BE(1000, 12)
  body.writeUInt32BE(Math.round(seconds * 1000), at)
  return box(type, body)
}
const track = (kind: string, seconds: number): Buffer =>
  box('trak', stating('tkhd', 20, seconds), box('mdia', box('hdlr', Buffer.alloc(8), Buffer.from(kind, 'latin1'), Buffer.alloc(13))))
const movie = (seconds: number, ...tracks: Buffer[]): Buffer => box('moov', stating('mvhd', 16, seconds), ...tracks)

describe('how long a file is', () => {
  it('is how long its pictures last, though its sound runs on', () => {
    expect(movieSeconds(movie(6.057, track('soun', 6.057), track('vide', 6)))).toBe(6)
    expect(movieSeconds(movie(8.25, track('vide', 8.25)))).toBe(8.25)
  })
  it('is what the file says when it has no pictures, and nothing when it says none', () => {
    expect(movieSeconds(movie(2.5, track('soun', 2.5)))).toBe(2.5)
    expect(movieSeconds(Buffer.from('no movie at all'))).toBe(0)
  })
})
