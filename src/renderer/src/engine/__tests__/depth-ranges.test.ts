import { expect, test } from 'vitest'
import { depthRanges } from '../export-video.js'

test('spreads the greys over what a shot shows, and holds them still until the camera changes', () => {
  // Two people at 2 and 4 metres and a wall at 5, with nothing behind an open door; then a letter at half a metre.
  const wide = Float32Array.from([...Array(40).fill(1 / 2), ...Array(40).fill(1 / 4), ...Array(40).fill(1 / 5), ...Array(40).fill(0)])
  const close = Float32Array.from([...Array(80).fill(2), ...Array(80).fill(1)])
  const ranges = depthRanges(
    ['a', 'a', 'a', 'b', 'b'],
    new Map([
      [0, wide],
      [2, wide],
      [3, close],
    ]),
  )
  expect(ranges[0]!.near).toBeCloseTo(1 / 2)
  expect(ranges[0]!.far).toBeCloseTo(1 / 5)
  expect(ranges[2]).toEqual(ranges[0])
  expect(ranges[3]).toEqual({ near: 2, far: 1 })
  expect(ranges[4]).toEqual(ranges[3])
})

test('a wall seen straight on, or nothing at all, still has a range', () => {
  for (const seen of [new Float32Array(10).fill(0.5), new Float32Array(10)]) {
    const [range] = depthRanges(['a'], new Map([[0, seen]]))
    expect(range!.near).toBeGreaterThan(range!.far)
  }
})
