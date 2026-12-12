import { applyOperation, type Operation, type SceneData } from '../operations.js'
import type { SceneBundle } from '../scene-file.js'
import { encodeWav, pulseClip } from '../sound.js'

// audioFiles holds the WAV bytes for each sound file, written into the project's audio/ folder when seeding.
export type Sample = SceneBundle & { operations: Operation[]; audioFiles: Record<string, Uint8Array> }

const SAMPLE_RATE = 48000

// The letter-reading scene used to validate the engine: Lin walks to the table, sits, picks up the letter and reads it.
export function readingSample(): Sample {
  const base: SceneData = {
    id: 'reading',
    lengthFrames: 240,
    entities: {
      lin: { kind: 'character', clips: ['walk', 'sit', 'read'], attachPoints: ['hand_l', 'hand_r'], states: [] },
      letter: { kind: 'prop', clips: [], attachPoints: [], states: ['folded', 'open'] },
      chair: { kind: 'prop', clips: [], attachPoints: ['seat'], states: [] },
      table: { kind: 'prop', clips: [], attachPoints: ['top'], states: [] },
    },
    startState: {
      transforms: {
        lin: { position: [-1.5, 0, 1.5], yawDeg: 90 },
        letter: { position: [1, 0.75, 0.1], yawDeg: 0 },
        chair: { position: [1, 0, 0.75], yawDeg: 180 },
        table: { position: [1, 0, 0], yawDeg: 0 },
      },
      propStates: { letter: 'folded' },
      attachments: {},
    },
    tracks: {},
  }
  const operations: Operation[] = [
    { op: 'move', entityId: 'lin', keys: [{ frame: 0, position: [-1.5, 0, 1.5], yawDeg: 90 }, { frame: 48, position: [1, 0, 0.75], yawDeg: 180 }] },
    { op: 'play_clip', entityId: 'lin', clip: 'walk', startFrame: 0, frames: 48, loop: true },
    { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 48, frames: 24 },
    { op: 'reach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, startFrame: 72, frames: 12 },
    { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 84 },
    { op: 'set_state', entityId: 'letter', frame: 120, state: 'open' },
    { op: 'play_clip', entityId: 'lin', clip: 'read', startFrame: 120, frames: 120 },
  ]
  return {
    fps: 24,
    width: 1920,
    height: 1080,
    scene: operations.reduce(applyOperation, base),
    operations,
    cameras: [
      { id: 'cam-a', position: [-2.5, 1.7, 4], target: [0.5, 0.9, 0.5], focalLength: 24, sensor: 'super35' },
      { id: 'cam-b', position: [1, 1.45, -1.3], target: [1, 1.35, 0.75], focalLength: 50, sensor: 'super35' },
      { id: 'cam-c', position: [0.45, 1.35, -0.1], target: [0.78, 0.9, 0.5], focalLength: 35, sensor: 'super35' },
    ],
    cut: {
      id: 'cut-1',
      shots: [
        { shotId: 's1', startFrame: 0, cameraId: 'cam-a' },
        { shotId: 's2', startFrame: 72, cameraId: 'cam-c' },
        { shotId: 's3', startFrame: 120, cameraId: 'cam-b' },
        { shotId: 's4', startFrame: 180, cameraId: 'cam-c' },
      ],
    },
    sounds: [
      { id: 'room-tone', track: 'music', file: 'room-tone.wav', startFrame: 0 },
      { id: 'letter-rustle', track: 'sfx', file: 'letter-rustle.wav', startFrame: 84 },
      { id: 'lin-line', track: 'dialogue', file: 'lin-line.wav', startFrame: 120 },
    ],
    audioFiles: {
      'room-tone.wav': encodeWav(pulseClip(SAMPLE_RATE, 10, 110), SAMPLE_RATE),
      'letter-rustle.wav': encodeWav(pulseClip(SAMPLE_RATE, 0.5, 880), SAMPLE_RATE),
      'lin-line.wav': encodeWav(pulseClip(SAMPLE_RATE, 2, 220), SAMPLE_RATE),
    },
    names: { lin: 'Lin', letter: 'Letter', chair: 'Chair', table: 'Table' },
    shapes: {
      lin: { size: [0.45, 1.65, 0.3], attachPoints: { hand_l: { position: [-0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] }, hand_r: { position: [0.25, 0.9, 0.2], rotationDeg: [-90, 0, 0] } } },
      letter: { size: [0.21, 0.01, 0.15], attachPoints: {} },
      chair: { size: [0.5, 0.9, 0.5], attachPoints: { seat: { position: [0, 0.45, 0], rotationDeg: [0, 0, 0] } } },
      table: { size: [1.2, 0.75, 0.7], attachPoints: { top: { position: [0, 0.75, 0], rotationDeg: [0, 0, 0] } } },
    },
  }
}
