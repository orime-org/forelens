import { expect, it } from 'vitest'
import { onGround } from '../gateway.js'

it('lays what is see-through on plain ground and leaves a solid picture alone', () => {
  const solid = Uint8Array.of(10, 20, 30, 255)
  expect(onGround(solid)).toBe(false)
  expect([...solid]).toEqual([10, 20, 30, 255])
  // Nothing there, and half there.
  const cut = Uint8Array.of(0, 0, 0, 0, 100, 50, 0, 128, 10, 20, 30, 255)
  expect(onGround(cut)).toBe(true)
  expect([...cut]).toEqual([244, 244, 244, 255, 222, 172, 122, 255, 10, 20, 30, 255])
})
