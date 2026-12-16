import { applyOperation, type Operation, type SceneData } from '../operations.js'
import { readingSample, type Sample } from './reading.js'

// The two scenes around the reading scene in the sample film: in "receiving" Tao brings the letter in through the
// door and hands it to Lin; in "visitor" Mei comes back to the doorway and Lin, the letter open on the table, stands
// up to face her. Both play in the reading scene's room with its people and props; Mei is not in "receiving".

function sceneFrom(id: string, lengthFrames: number, start: SceneData['startState'], operations: Operation[], absent: string[] = []): SceneData {
  const { scene } = readingSample()
  const entities = Object.fromEntries(Object.entries(scene.entities).filter(([entityId]) => !absent.includes(entityId)))
  const transforms = Object.fromEntries(Object.entries(start.transforms).filter(([entityId]) => entityId in entities))
  const base: SceneData = { id, lengthFrames, entities, startState: { ...start, transforms }, tracks: {} }
  return operations.reduce(applyOperation, base)
}

export function receivingSample(): Sample {
  const reading = readingSample()
  const scene = sceneFrom(
    'receiving',
    192,
    {
      transforms: {
        ...reading.scene.startState.transforms,
        lin: { position: [0.5, 0, 1.5], yawDeg: 180 },
        tao: { position: [-1.5, 0, -1.8], yawDeg: 0 },
        letter: { position: [-1.5, 0.9, -1.6], yawDeg: 0 },
      },
      propStates: { letter: 'folded', door: 'closed' },
      attachments: { letter: { entityId: 'tao', point: 'hand_r' } },
    },
    [
      { op: 'change_state', entityId: 'door', state: 'open', startFrame: 12, endFrame: 12 },
      { op: 'move', entityId: 'tao', keys: [{ frame: 24, position: [-1.5, 0, -1.8], yawDeg: 0 }, { frame: 96, position: [0.2, 0, 0.9], yawDeg: 60 }] },
      { op: 'play_clip', entityId: 'tao', clip: 'walk', startFrame: 24, frames: 72, loop: true },
      { op: 'reach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, startFrame: 108, frames: 12 },
      { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 120 },
      { op: 'move', entityId: 'tao', keys: [{ frame: 132, position: [0.2, 0, 0.9], yawDeg: 60 }, { frame: 191, position: [-1.5, 0, -1.6], yawDeg: 180 }] },
      { op: 'play_clip', entityId: 'tao', clip: 'walk', startFrame: 132, frames: 60, loop: true },
    ],
    ['mei'],
  )
  return {
    ...reading,
    scene,
    cameras: reading.cameras.filter((c) => ['cam-a', 'cam-d', 'cam-e'].includes(c.id)),
    cut: { id: 'cut-1', shots: [{ shotId: 'r1', startFrame: 0, cameraId: 'cam-d' }, { shotId: 'r2', startFrame: 96, cameraId: 'cam-a' }, { shotId: 'r3', startFrame: 132, cameraId: 'cam-e' }] },
    sounds: [{ id: 'room-tone', track: 'music', file: 'room-tone.wav', startFrame: 0 }],
  }
}

export function visitorSample(): Sample {
  const reading = readingSample()
  const scene = sceneFrom(
    'visitor',
    168,
    {
      transforms: {
        ...reading.scene.startState.transforms,
        lin: { position: [1, 0, 0.75], yawDeg: 180 },
        mei: { position: [-1.5, 0, -1.8], yawDeg: 0 },
        tao: { position: [3.5, 0, 3], yawDeg: 180 },
        door: { position: [-1.95, 0, -0.75], yawDeg: -90 },
      },
      propStates: { letter: 'open', door: 'open' },
      attachments: {},
    },
    [
      { op: 'play_clip', entityId: 'lin', clip: 'read', startFrame: 0, frames: 48 },
      { op: 'move', entityId: 'mei', keys: [{ frame: 24, position: [-1.5, 0, -1.8], yawDeg: 0 }, { frame: 72, position: [-1.5, 0, -0.6], yawDeg: 20 }] },
      { op: 'play_clip', entityId: 'mei', clip: 'walk', startFrame: 24, frames: 48, loop: true },
      { op: 'play_clip', entityId: 'mei', clip: 'stand', startFrame: 72, frames: 96 },
      { op: 'move', entityId: 'lin', keys: [{ frame: 84, position: [1, 0, 0.75], yawDeg: 180 }, { frame: 120, position: [0.6, 0, 0.9], yawDeg: 240 }] },
      { op: 'play_clip', entityId: 'lin', clip: 'walk', startFrame: 84, frames: 36 },
    ],
  )
  return {
    ...reading,
    scene,
    cameras: reading.cameras.filter((c) => ['cam-a', 'cam-b', 'cam-d', 'cam-f'].includes(c.id)),
    cut: { id: 'cut-1', shots: [{ shotId: 'v1', startFrame: 0, cameraId: 'cam-b' }, { shotId: 'v2', startFrame: 60, cameraId: 'cam-d' }, { shotId: 'v3', startFrame: 108, cameraId: 'cam-a' }] },
    sounds: [{ id: 'room-tone', track: 'music', file: 'room-tone.wav', startFrame: 0 }],
  }
}

// The visitor scene's second edit version: the same moments seen mostly from Lin's side.
export const VISITOR_SECOND_CUT = { id: 'cut-2', shots: [{ shotId: 'v1', startFrame: 0, cameraId: 'cam-f' }, { shotId: 'v2', startFrame: 72, cameraId: 'cam-a' }] }
