import { applyOperation, type Operation, type SceneData } from '../operations.js'
import type { SceneBundle } from '../scene-file.js'
import type { Shape } from '../prefab.js'
import { encodeWav, pulseClip } from '../sound.js'
import { REAL_WORLD } from '../world.js'

// audioFiles holds the WAV bytes for each sound file, written into the project's audio/ folder when seeding.
export type Sample = SceneBundle & { audioFiles: Record<string, Uint8Array> }

const SAMPLE_RATE = 48000

// The letter-reading scene used to validate the engine (design section 3): Lin walks to the table, sits, picks up the
// letter and reads it; Mei opens the door in the back wall and walks in; Tao crosses the back of the room.
// The sample clips: a room tone under the whole scene and the line both carry a marker every second, so a clip that
// starts at frame 0 and one that starts later are both checked when playback joins them part-way.
const CLIPS: Record<string, { seconds: number; toneHz: number; markerEverySeconds?: number }> = {
  'room-tone.wav': { seconds: 10, toneHz: 110, markerEverySeconds: 1 },
  'letter-rustle.wav': { seconds: 0.5, toneHz: 880 },
  'lin-line.wav': { seconds: 2, toneHz: 220, markerEverySeconds: 1 },
}

export function readingSample(): Sample {
  const base: SceneData = {
    id: 'reading',
    lengthFrames: 240,
    entities: {
      lin: { kind: 'character', clips: ['walk', 'sit', 'read'], attachPoints: ['hand_l', 'hand_r'], states: [] },
      mei: { kind: 'character', clips: ['walk', 'stand'], attachPoints: ['hand_l', 'hand_r'], states: [] },
      tao: { kind: 'character', clips: ['walk'], attachPoints: ['hand_l', 'hand_r'], states: [] },
      letter: { kind: 'prop', clips: [], attachPoints: [], states: ['folded', 'open'] },
      chair: { kind: 'prop', clips: [], attachPoints: ['seat'], states: [] },
      table: { kind: 'prop', clips: [], attachPoints: ['top'], states: [] },
      lamp: { kind: 'prop', clips: [], attachPoints: [], states: [] },
      door: { kind: 'prop', clips: [], attachPoints: ['hinge'], states: ['closed', 'open'] },
    },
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
    { op: 'move', entityId: 'lin', keys: [{ frame: 0, position: [-1.5, 0, 1.5], yawDeg: 90 }, { frame: 48, position: [1, 0, 0.75], yawDeg: 180 }] },
    { op: 'play_clip', entityId: 'lin', clip: 'walk', startFrame: 0, frames: 48, loop: true },
    { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 48, frames: 24 },
    { op: 'reach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, startFrame: 72, frames: 12 },
    { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 84 },
    // At 3.5 s she turns 15 degrees to the left in her seat.
    { op: 'move', entityId: 'lin', keys: [{ frame: 84, position: [1, 0, 0.75], yawDeg: 180 }, { frame: 96, position: [1, 0, 0.75], yawDeg: 195 }] },
    { op: 'change_state', entityId: 'letter', state: 'open', startFrame: 120, endFrame: 120 },
    { op: 'play_clip', entityId: 'lin', clip: 'read', startFrame: 120, frames: 120 },
    // The door swings 90 degrees into the room about its hinge at the left edge of the doorway: one key a frame on
    // the arc around the hinge, so the straight-line interpolation between keys keeps the hinge in the frame.
    { op: 'move', entityId: 'door', keys: [{ frame: 54, position: [-1.5, 0, -1.2], yawDeg: 0 }, { frame: 55, position: [-1.5153, 0, -1.0835], yawDeg: -15 }, { frame: 56, position: [-1.5603, 0, -0.975], yawDeg: -30 }, { frame: 57, position: [-1.6318, 0, -0.8818], yawDeg: -45 }, { frame: 58, position: [-1.725, 0, -0.8103], yawDeg: -60 }, { frame: 59, position: [-1.8335, 0, -0.7653], yawDeg: -75 }, { frame: 60, position: [-1.95, 0, -0.75], yawDeg: -90 }] },
    { op: 'change_state', entityId: 'door', state: 'open', startFrame: 60, endFrame: 60 },
    { op: 'move', entityId: 'mei', keys: [{ frame: 60, position: [-1.5, 0, -1.8], yawDeg: 0 }, { frame: 72, position: [-1.5, 0, -0.9], yawDeg: 0 }, { frame: 108, position: [0.2, 0, -0.6], yawDeg: 60 }, { frame: 120, position: [0.2, 0, -0.6], yawDeg: 30 }] },
    { op: 'play_clip', entityId: 'mei', clip: 'walk', startFrame: 60, frames: 48, loop: true },
    { op: 'play_clip', entityId: 'mei', clip: 'stand', startFrame: 108, frames: 132 },
    { op: 'move', entityId: 'tao', keys: [{ frame: 0, position: [3, 0, 2], yawDeg: 180 }, { frame: 239, position: [3, 0, -0.8], yawDeg: 180 }] },
    { op: 'play_clip', entityId: 'tao', clip: 'walk', startFrame: 0, frames: 240, loop: true },
  ]
  // A person faces +Z, so their right is -X.
  const hands = { hand_l: { position: [0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] }, hand_r: { position: [-0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] } } satisfies Shape['attachPoints']
  return {
    fps: 24,
    width: 1920,
    height: 1080,
    scene: operations.reduce(applyOperation, base),
    cameras: [
      { id: 'cam-a', position: [-2.5, 1.7, 4], target: [0.5, 0.9, 0.5], focalLength: 24, sensor: 'super35' },
      { id: 'cam-b', position: [1, 1.25, -1.3], target: [1, 1.05, 0.75], focalLength: 50, sensor: 'super35' },
      { id: 'cam-c', position: [0.45, 1.5, 1.6], target: [0.78, 0.95, 0.45], focalLength: 35, sensor: 'super35' },
      { id: 'cam-d', position: [-0.3, 1.6, 2.6], target: [-1.2, 1, -1.2], focalLength: 28, sensor: 'super35' },
      { id: 'cam-e', position: [1, 4, 0.4], target: [1, 0.75, 0.3], focalLength: 35, sensor: 'super35' },
      { id: 'cam-f', position: [1.6, 1.5, 1.8], target: [0.2, 1.4, -0.6], focalLength: 50, sensor: 'super35' },
    ],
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
      // Off the room tone's whole-second markers, so the line's own pulse is heard apart from them.
      { id: 'lin-line', track: 'dialogue', file: 'lin-line.wav', startFrame: 130 },
    ],
    audioFiles: Object.fromEntries(Object.entries(CLIPS).map(([file, c]) => [file, encodeWav(pulseClip(SAMPLE_RATE, c.seconds, c.toneHz, c.markerEverySeconds), SAMPLE_RATE)])),
    // The back wall stands where the door is; the doorway is the door's width and height.
    world: REAL_WORLD,
    waivers: [],
    room: { min: [-3.5, 0, -1.2], max: [5, 2.8, 4], openings: [{ wall: 'minZ', from: -1.95, to: -1.05, height: 2.1 }] },
    names: { lin: 'Lin', mei: 'Mei', tao: 'Tao', letter: 'Letter', chair: 'Chair', table: 'Table', lamp: 'Lamp', door: 'Door' },
    shapes: {
      // Seated clips lower Lin's pillar to seated head height.
      lin: { size: [0.45, 1.65, 0.3], attachPoints: { ...hands, hand_r: { position: [-0.25, 0.9, 0.2], rotationDeg: [-90, 0, 0] } }, clipHeights: { sit: 1.2, read: 1.2 } },
      mei: { size: [0.42, 1.6, 0.28], attachPoints: hands },
      tao: { size: [0.5, 1.8, 0.32], attachPoints: hands },
      letter: { size: [0.21, 0.01, 0.15], attachPoints: {}, stateSizes: { folded: [0.105, 0.01, 0.15], open: [0.21, 0.002, 0.15] } },
      chair: { size: [0.5, 0.45, 0.5], attachPoints: { seat: { position: [0, 0.45, 0], rotationDeg: [0, 0, 0] } } },
      table: { size: [1.2, 0.75, 0.7], attachPoints: { top: { position: [0, 0.75, 0], rotationDeg: [0, 0, 0] } } },
      lamp: { size: [0.2, 0.45, 0.2], attachPoints: {} },
      door: { size: [0.9, 2.1, 0.05], attachPoints: { hinge: { position: [-0.45, 0, 0], rotationDeg: [0, 0, 0] } } },
    },
  }
}

// Every frame where a pulse reaches the mix: each clip's first frame, and the markers of the clips that carry one
// every second, which show whether a clip already under way plays from the right place.
export function readingPulseFrames(): number[] {
  const { sounds, fps } = readingSample()
  return sounds
    .flatMap((s) => {
      const { seconds, markerEverySeconds } = CLIPS[s.file]!
      const count = markerEverySeconds ? Math.ceil(seconds / markerEverySeconds) : 1
      return Array.from({ length: count }, (_, k) => s.startFrame + k * (markerEverySeconds ?? 0) * fps)
    })
    .sort((a, b) => a - b)
}

