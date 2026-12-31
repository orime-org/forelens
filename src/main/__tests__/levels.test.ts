import { expect, it } from 'vitest'
import { encodeWav } from '../../shared/sound.js'
import { levelsIn } from '../clip-input.js'

it('says for every half second how loud a sound is', () => {
  const rate = 1000
  const loud = (i: number): number => (i >= 700 && i < 900 ? 0.5 : 0.005)
  const levels = levelsIn(
    encodeWav(
      Float32Array.from({ length: 1500 }, (_, i) => loud(i) * (i % 2 === 0 ? 1 : -1)),
      rate,
    ),
  )
  expect(levels).toMatch(/0 s -46, 0\.5 s -6, 1 s -46\.$/)
})

it('says where nothing is heard at all, though every half second has a loud moment', () => {
  const rate = 1000
  // A tick of 40 ms every half second and a void between them; then a room.
  const at = (i: number): number => (i >= 1000 ? 0.005 : i % 500 < 40 ? 0.5 : 0)
  const levels = levelsIn(
    encodeWav(
      Float32Array.from({ length: 1500 }, (_, i) => at(i) * (i % 2 === 0 ? 1 : -1)),
      rate,
    ),
  )
  expect(levels).toContain('Nothing at all is heard, no room either, at 0.04-0.50, 0.54-1.00 s:')
})
