import { describe, expect, it } from 'vitest'
import { crossesThroughOpenings, isInRoom, RoomSchema, type RoomBounds } from '../room.js'

const room: RoomBounds = { min: [-3, 0, -2], max: [3, 2.8, 3], openings: [{ wall: 'minZ', from: -1, to: 0, height: 2.1 }] }

describe('the room', () => {
  it('refuses a room turned inside out, an opening off its wall, one taller than the room and two that overlap', () => {
    const parse = (r: unknown): boolean => RoomSchema.safeParse(r).success
    expect(parse(room)).toBe(true)
    expect(parse({ ...room, min: [3, 0, -2], max: [-3, 2.8, 3] })).toBe(false)
    expect(parse({ ...room, openings: [{ wall: 'minZ', from: 2, to: 4, height: 2 }] })).toBe(false)
    expect(parse({ ...room, openings: [{ wall: 'maxX', from: -3, to: -1, height: 2 }] })).toBe(false)
    expect(parse({ ...room, openings: [{ wall: 'minZ', from: -1, to: 0, height: 3 }] })).toBe(false)
    expect(parse({ ...room, openings: [{ wall: 'minZ', from: -1, to: 1, height: 2 }, { wall: 'minZ', from: 0.5, to: 2, height: 2 }] })).toBe(false)
    expect(parse({ ...room, openings: [{ wall: 'minZ', from: -1, to: 0, height: 2 }, { wall: 'maxZ', from: -1, to: 0, height: 2 }] })).toBe(true)
  })

  it('lets a person stand outside only in front of a doorway', () => {
    expect(isInRoom(room, [0, 0, 0])).toBe(true)
    expect(isInRoom(room, [-0.5, 0, -2.5])).toBe(true)
    expect(isInRoom(room, [2, 0, -2.5])).toBe(false)
  })

  it('lets a straight walk leave the room only through a doorway', () => {
    expect(crossesThroughOpenings(room, [-0.5, 0, -2.5], [-0.5, 0, 1])).toBe(true)
    expect(crossesThroughOpenings(room, [-0.5, 0, -2.5], [2.5, 0, -1])).toBe(false)
    expect(crossesThroughOpenings(room, [0, 0, 0], [1, 0, 1])).toBe(true)
  })

  it('lets a walk through a doorway pass only below its top, and keeps a point outside it below the top too', () => {
    expect(crossesThroughOpenings(room, [-0.5, 0, 0], [-0.5, 0, -2.5])).toBe(true)
    expect(crossesThroughOpenings(room, [-0.5, 2.5, 0], [-0.5, 2.5, -2.5])).toBe(false)
    expect(isInRoom(room, [-0.5, 0, -2.5])).toBe(true)
    expect(isInRoom(room, [-0.5, 2.5, -2.5])).toBe(false)
  })

  it('counts a key on a wall line as reaching that wall, so a walk cannot slip out through it', () => {
    // From in front of the doorway to the wall line away from it, and from inside out through the wall line.
    expect(crossesThroughOpenings(room, [-0.5, 0, -2.5], [2, 0, -2])).toBe(false)
    expect(crossesThroughOpenings(room, [2, 0, -2], [-0.5, 0, -2.5])).toBe(false)
    // Through the corner.
    expect(crossesThroughOpenings(room, [-0.5, 0, -2.5], [3, 0, -2])).toBe(false)
    // Along the inside of the wall line, and from the doorway's edge on the line into the room.
    expect(crossesThroughOpenings(room, [2, 0, -2], [2, 0, 1])).toBe(true)
    expect(crossesThroughOpenings(room, [-0.5, 0, -2], [-0.5, 0, 1])).toBe(true)
  })
})
