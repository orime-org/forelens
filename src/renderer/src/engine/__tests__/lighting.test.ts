import { expect, it } from 'vitest'
import { shineAt } from '../lighting.js'

it('lets a lamp go out and come on again at the frames written for it', () => {
  const lamp = { id: 'lantern', kind: 'lamp' as const, color: '#ffaa66', brightness: 2, position: [0, 2, 0] as [number, number, number] }
  const changing = {
    ...lamp,
    changes: [
      { frame: 40, brightness: 1 },
      { frame: 20, brightness: 0 },
    ],
  }
  expect([0, 19, 20, 39, 40].map((f) => shineAt(changing, f))).toEqual([2, 2, 0, 0, 1])
  expect(shineAt(lamp, 30)).toBe(2)
})
