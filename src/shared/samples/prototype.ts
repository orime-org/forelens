import { applyOperation, type Operation, type SceneData } from '../operations.js'
import { resolveBundle, type SceneBundle } from '../scene-file.js'
import { FILM_ENTITIES, FILM_NAMES, FILM_SHAPES, readingSample } from './reading.js'

// The reading scene as the engine prototype was measured on, kept as it was: what each of its pictures shows was
// judged by a person (e2e/s5-labels.json). Its action breaks the rules of the real world: the
// door opens by itself, the letter opens at once, and Lin walks into her chair. The physics check is tested on it.
export function prototypeScene(): SceneBundle {
  const { audioFiles: _audio, ...reading } = readingSample()
  const base: SceneData = {
    id: 'reading',
    lengthFrames: 240,
    entities: { ...FILM_ENTITIES, door: { ...FILM_ENTITIES.door!, states: ['closed', 'open'] } },
    startState: {
      transforms: {
        lin: { position: [-1.5, 0, 1.5], yawDeg: 90 },
        mei: { position: [-1.5, 0, -1.8], yawDeg: 0 },
        tao: { position: [3, 0, 2], yawDeg: 180 },
        letter: { position: [1, 0.75, 0.1], yawDeg: 0 },
        chair: { position: [1, 0, 0.75], yawDeg: 180 },
        table: { position: [1, 0, 0], yawDeg: 0 },
        lamp: { position: [1.45, 0.75, -0.15], yawDeg: 0 },
        door: { position: [-1.5, 0, -1.2], yawDeg: 0 },
      },
      propStates: { letter: 'folded', door: 'closed' },
      attachments: {},
    },
    tracks: {},
  }
  const operations: Operation[] = [
    {
      op: 'move',
      entityId: 'lin',
      keys: [
        { frame: 0, position: [-1.5, 0, 1.5], yawDeg: 90 },
        { frame: 48, position: [1, 0, 0.75], yawDeg: 180 },
      ],
    },
    { op: 'play_clip', entityId: 'lin', clip: 'walk', startFrame: 0, frames: 48, loop: true },
    { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 48, frames: 24 },
    { op: 'reach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, startFrame: 72, frames: 12 },
    { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 84 },
    // At 3.5 s she turns 15 degrees to the left in her seat.
    {
      op: 'move',
      entityId: 'lin',
      keys: [
        { frame: 84, position: [1, 0, 0.75], yawDeg: 180 },
        { frame: 96, position: [1, 0, 0.75], yawDeg: 195 },
      ],
    },
    { op: 'change_state', entityId: 'letter', state: 'open', startFrame: 120, endFrame: 120 },
    { op: 'play_clip', entityId: 'lin', clip: 'read', startFrame: 120, frames: 120 },
    // The door swings 90 degrees into the room about its hinge at the left edge of the doorway: one key a frame on
    // the arc around the hinge, so the straight-line interpolation between keys keeps the hinge in the frame.
    {
      op: 'move',
      entityId: 'door',
      keys: [
        { frame: 54, position: [-1.5, 0, -1.2], yawDeg: 0 },
        { frame: 55, position: [-1.5153, 0, -1.0835], yawDeg: -15 },
        { frame: 56, position: [-1.5603, 0, -0.975], yawDeg: -30 },
        { frame: 57, position: [-1.6318, 0, -0.8818], yawDeg: -45 },
        { frame: 58, position: [-1.725, 0, -0.8103], yawDeg: -60 },
        { frame: 59, position: [-1.8335, 0, -0.7653], yawDeg: -75 },
        { frame: 60, position: [-1.95, 0, -0.75], yawDeg: -90 },
      ],
    },
    { op: 'change_state', entityId: 'door', state: 'open', startFrame: 60, endFrame: 60 },
    {
      op: 'move',
      entityId: 'mei',
      keys: [
        { frame: 60, position: [-1.5, 0, -1.8], yawDeg: 0 },
        { frame: 72, position: [-1.5, 0, -0.9], yawDeg: 0 },
        { frame: 108, position: [0.2, 0, -0.6], yawDeg: 60 },
        { frame: 120, position: [0.2, 0, -0.6], yawDeg: 30 },
      ],
    },
    { op: 'play_clip', entityId: 'mei', clip: 'walk', startFrame: 60, frames: 48, loop: true },
    { op: 'play_clip', entityId: 'mei', clip: 'stand', startFrame: 108, frames: 132 },
    {
      op: 'move',
      entityId: 'tao',
      keys: [
        { frame: 0, position: [3, 0, 2], yawDeg: 180 },
        { frame: 239, position: [3, 0, -0.8], yawDeg: 180 },
      ],
    },
    { op: 'play_clip', entityId: 'tao', clip: 'walk', startFrame: 0, frames: 240, loop: true },
  ]
  const { fps, width, height, world, room } = reading
  return resolveBundle({
    fps,
    width,
    height,
    world,
    room,
    names: FILM_NAMES,
    shapes: FILM_SHAPES,
    cameras: reading.cameras.map((c) => (c.id === 'cam-c' ? { ...c, position: [0.45, 1.5, 1.6], target: [0.78, 0.95, 0.45] } : c)),
    written: {
      scene: operations.reduce(applyOperation, base),
      cut: {
        id: 'cut-1',
        shots: [
          { shotId: 's1', startFrame: 0, cameraId: 'cam-a' },
          { shotId: 's2', startFrame: 60, cameraId: 'cam-d' },
          { shotId: 's3', startFrame: 84, cameraId: 'cam-c' },
          { shotId: 's4', startFrame: 120, cameraId: 'cam-b' },
          { shotId: 's5', startFrame: 180, cameraId: 'cam-f' },
        ],
      },
      sounds: [
        { id: 'room-tone', track: 'music', file: 'room-tone.wav', startFrame: 0 },
        { id: 'letter-rustle', track: 'sfx', file: 'letter-rustle.wav', startFrame: 84 },
        { id: 'lin-line', track: 'dialogue', file: 'lin-line.wav', startFrame: 130 },
      ],
      waivers: [],
    },
  })
}
