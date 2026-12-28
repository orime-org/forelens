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
  expect(levels).toContain('0 s -46, 0.5 s -6, 1 s -46.')
})
