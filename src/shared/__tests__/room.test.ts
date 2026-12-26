import { describe, expect, it } from 'vitest'
import { RoomSchema, type RoomBounds } from '../room.js'

const room: RoomBounds = { min: [-3, 0, -2], max: [3, 2.8, 3], openings: [{ wall: 'minZ', from: -1, to: 0, height: 2.1 }] }

describe('the room', () => {
  it('refuses a room turned inside out, an opening off its wall, one taller than the room and two that overlap', () => {
    const parse = (r: unknown): boolean => RoomSchema.safeParse(r).success
    expect(parse(room)).toBe(true)
    expect(parse({ ...room, min: [3, 0, -2], max: [-3, 2.8, 3] })).toBe(false)
    expect(parse({ ...room, openings: [{ wall: 'minZ', from: 2, to: 4, height: 2 }] })).toBe(false)
    expect(parse({ ...room, openings: [{ wall: 'maxX', from: -3, to: -1, height: 2 }] })).toBe(false)
    expect(parse({ ...room, openings: [{ wall: 'minZ', from: -1, to: 0, height: 3 }] })).toBe(false)
    expect(
      parse({
        ...room,
        openings: [
          { wall: 'minZ', from: -1, to: 1, height: 2 },
          { wall: 'minZ', from: 0.5, to: 2, height: 2 },
        ],
      }),
    ).toBe(false)
    expect(
      parse({
        ...room,
        openings: [
          { wall: 'minZ', from: -1, to: 0, height: 2 },
          { wall: 'maxZ', from: -1, to: 0, height: 2 },
        ],
      }),
    ).toBe(true)
  })
})
