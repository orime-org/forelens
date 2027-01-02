import { expect, it } from 'vitest'
import { resolveSegments } from '../../shared/edit-version.js'
import { evaluateFrame } from '../../shared/evaluate.js'
import { poses } from '../../shared/pose.js'
import { readingSample } from '../../shared/samples/reading.js'
import { smallInShot } from '../counting.js'

// The first shot of the sample, its camera standing `away` metres in front of the letter, which is nine centimetres long.
const seenFrom = (away: number): string[] => {
  const b = structuredClone({ ...readingSample(), audioFiles: undefined })
  const shot = { ...resolveSegments(b.cut, b.scene.lengthFrames)[0]!, startFrame: 0, endFrame: 1 }
  b.shapes['letter'] = { ...b.shapes['letter']!, size: [0.09, 0.01, 0.06] }
  const at = poses(evaluateFrame(b.scene, 0), b.shapes, b.world.gravity)['letter']!.position.toArray() as [number, number, number]
  const camera = b.cameras.find((c) => c.id === shot.cameraId)!
  Object.assign(camera, { position: [at[0], at[1], at[2] + away], target: at, moves: undefined, handheld: undefined })
  return smallInShot(b, shot, Object.keys(b.scene.entities))
}
const filled = (lines: string[]): number => Number(/at most (\d+)%/.exec(lines.find((x) => x.includes('9 x 6 cm'))!)![1])

it('tells how large a small thing is beside a hand and in the picture, and leaves out people and furniture', () => {
  const near = seenFrom(0.5)
  expect(near.find((x) => x.includes('9 x 6 cm'))).toContain("0.50 of a hand's length")
  expect(Math.abs(filled(near) - 2 * filled(seenFrom(1)))).toBeLessThanOrEqual(1)
  expect(near.every((x) => Number(/([\d.]+) x/.exec(x)![1]) <= 30)).toBe(true)
  // Too far off for anybody to measure.
  expect(seenFrom(9)).toEqual([])
})
