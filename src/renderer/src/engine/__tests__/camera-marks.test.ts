import { expect, test } from 'vitest'
import type { Camera } from '../../../../shared/camera.js'
import { buildThreeCamera, poseCamera } from '../camera-view.js'
import { cameraMarks, cameraPath } from '../camera-marks.js'

const still: Camera = { id: 'cam-a', position: [0, 1.5, 4], target: [0, 1, 0], focalLength: 35, sensor: 'super35' }
const moving: Camera = {
  ...still,
  moves: [
    { frame: 10, position: [0, 1.5, 4], target: [0, 1, 0] },
    { frame: 40, position: [2, 1.5, 3], target: [0, 1, 0] },
  ],
}

test('the path holds every frame of a move, from where it starts to where it ends', () => {
  const path = cameraPath(moving)
  expect(path).toHaveLength(31)
  expect(path[0]).toEqual([0, 1.5, 4])
  expect(path.at(-1)).toEqual([2, 1.5, 3])
})

test('a camera that stands still or only turns has no path', () => {
  expect(cameraPath(still)).toEqual([])
  expect(
    cameraPath({
      ...still,
      moves: [
        { frame: 0, position: still.position, target: [0, 1, 0] },
        { frame: 20, position: still.position, target: [3, 1, 0] },
      ],
    }),
  ).toEqual([])
})

test('the drawn camera stands where the camera is at the frame, on the layer of the free view only', () => {
  const seen = buildThreeCamera(moving, 16 / 9)
  const marks = cameraMarks(moving, seen)
  poseCamera(seen, moving, 40, 24)
  marks.show(true, false)
  expect(marks.group.children[0]!.position.toArray()).toEqual([2, 1.5, 3])
  marks.group.traverse((o) => expect(o.layers.mask).toBe(2))
})
