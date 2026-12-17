import { REAL_WORLD } from '../world.js'
import { sampleOf, type Sample } from './reading.js'

// The starting scene of a new project: open 3D space on a ground grid with one camera, and no room, people, props,
// actions or sound. The director's breakdown and the staging agents fill the project from here.
export function emptySample(): Sample {
  return sampleOf({
    fps: 24,
    width: 1920,
    height: 1080,
    // Five seconds, since a scene with no actions has no length of its own.
    scene: { id: 'reading', lengthFrames: 120, entities: {}, startState: { transforms: {}, propStates: {}, attachments: {} }, tracks: {} },
    cameras: [{ id: 'cam-a', position: [0, 1.6, 5], target: [0, 1, 0], focalLength: 35, sensor: 'super35' }],
    cut: { id: 'cut-1', shots: [{ shotId: 's1', startFrame: 0, cameraId: 'cam-a' }] },
    sounds: [],
    audioFiles: {},
    world: REAL_WORLD,
    waivers: [],
    names: {},
    shapes: {},
    room: null,
  })
}
