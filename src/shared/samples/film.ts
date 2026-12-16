import { applyOperation, type Operation, type SceneData } from '../operations.js'
import { castOf, FILM_ENTITIES, FILM_NAMES, FILM_SHAPES, pushDoorOpen, readingSample, sampleOf, type Sample } from './reading.js'

// The two scenes around the reading scene in the sample film: in "receiving" Tao brings the letter in through the
// door and hands it to Lin; in "visitor" Mei comes back to the doorway and Lin, the letter open on the table, stands
// up to face her. Both play in the reading scene's room with its people and props; Mei is not in "receiving".

// A scene of the film with the reading scene's room and sounds, without the people who are not in it.
function filmScene(id: string, lengthFrames: number, absent: string[], start: Pick<SceneData['startState'], 'transforms' | 'attachments'> & { letter: string }, operations: Operation[]): Pick<Sample, 'scene' | 'names' | 'shapes'> {
  const base: SceneData = {
    id,
    lengthFrames,
    entities: castOf(FILM_ENTITIES, absent),
    startState: { transforms: { ...readingSample().scene.startState.transforms, ...start.transforms }, propStates: { letter: start.letter }, attachments: start.attachments },
    tracks: {},
  }
  base.startState.transforms = castOf(base.startState.transforms, absent)
  return { scene: operations.reduce(applyOperation, base), names: castOf(FILM_NAMES, absent), shapes: castOf(FILM_SHAPES, absent) }
}

export function receivingSample(): Sample {
  const reading = readingSample()
  const film = filmScene(
    'receiving',
    192,
    ['mei'],
    {
      transforms: { lin: { position: [0.5, 0, 1.5], yawDeg: 180 }, tao: { position: [-1.5, 0, -1.8], yawDeg: 0 }, letter: { position: [-1.5, 0.9, -1.6], yawDeg: 0 } },
      letter: 'folded',
      attachments: { letter: { entityId: 'tao', point: 'hand_r' } },
    },
    [
      ...pushDoorOpen('tao', 'hand_l', 12),
      { op: 'move', entityId: 'tao', keys: [{ frame: 36, position: [-1.5, 0, -1.8], yawDeg: 0 }, { frame: 54, position: [-1.5, 0, -0.9], yawDeg: 30 }, { frame: 96, position: [0.2, 0, 0.9], yawDeg: 45 }] },
      { op: 'play_clip', entityId: 'tao', clip: 'walk', startFrame: 36, frames: 60, loop: true },
      { op: 'play_clip', entityId: 'tao', clip: 'stand', startFrame: 96, frames: 42 },
      { op: 'reach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, startFrame: 108, frames: 12 },
      { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 120 },
      // He turns round and leaves the way he came.
      { op: 'move', entityId: 'tao', keys: [{ frame: 126, position: [0.2, 0, 0.9], yawDeg: 45 }, { frame: 138, position: [0.2, 0, 0.9], yawDeg: 223 }, { frame: 180, position: [-1.5, 0, -0.9], yawDeg: 200 }, { frame: 191, position: [-1.5, 0, -1.4], yawDeg: 180 }] },
      { op: 'play_clip', entityId: 'tao', clip: 'walk', startFrame: 138, frames: 54, loop: true },
    ],
  )
  return sampleOf({
    ...reading,
    ...film,
    cameras: reading.cameras.filter((c) => ['cam-a', 'cam-d', 'cam-e'].includes(c.id)),
    cut: { id: 'cut-1', shots: [{ shotId: 'r1', startFrame: 0, cameraId: 'cam-d' }, { shotId: 'r2', startFrame: 96, cameraId: 'cam-a' }, { shotId: 'r3', startFrame: 132, cameraId: 'cam-e' }] },
    sounds: [{ id: 'room-tone', track: 'music', file: 'room-tone.wav', startFrame: 0 }],
    waivers: [],
  })
}

export function visitorSample(): Sample {
  const reading = readingSample()
  const onChair = { entityId: 'chair', point: 'seat' }
  const film = filmScene(
    'visitor',
    168,
    [],
    {
      transforms: {
        lin: { position: [1, 0, 0.75], yawDeg: 180 },
        mei: { position: [-1.5, 0, -1.8], yawDeg: 0 },
        tao: { position: [3.5, 0, 3], yawDeg: 180 },
        door: { position: [-1.95, 0, -0.75], yawDeg: -90 },
      },
      letter: 'open',
      attachments: {},
    },
    [
      { op: 'play_clip', entityId: 'lin', clip: 'read', startFrame: 0, frames: 84, on: onChair },
      { op: 'move', entityId: 'mei', keys: [{ frame: 24, position: [-1.5, 0, -1.8], yawDeg: 0 }, { frame: 72, position: [-1.5, 0, -0.6], yawDeg: 20 }] },
      { op: 'play_clip', entityId: 'mei', clip: 'walk', startFrame: 24, frames: 48, loop: true },
      { op: 'play_clip', entityId: 'mei', clip: 'stand', startFrame: 72, frames: 96 },
      // She rises off the chair to the side of it, then turns to the doorway.
      { op: 'move', entityId: 'lin', keys: [{ frame: 84, position: [1, 0, 0.75], yawDeg: 180 }, { frame: 108, position: [0.55, 0, 0.8], yawDeg: 210 }, { frame: 120, position: [0.55, 0, 0.8], yawDeg: 236 }] },
      { op: 'play_clip', entityId: 'lin', clip: 'stand', startFrame: 84, frames: 24, on: onChair },
      { op: 'play_clip', entityId: 'lin', clip: 'stand', startFrame: 108, frames: 60 },
    ],
  )
  return sampleOf({
    ...reading,
    ...film,
    cameras: reading.cameras.filter((c) => ['cam-a', 'cam-b', 'cam-d', 'cam-f'].includes(c.id)),
    cut: { id: 'cut-1', shots: [{ shotId: 'v1', startFrame: 0, cameraId: 'cam-b' }, { shotId: 'v2', startFrame: 60, cameraId: 'cam-d' }, { shotId: 'v3', startFrame: 108, cameraId: 'cam-a' }] },
    sounds: [{ id: 'room-tone', track: 'music', file: 'room-tone.wav', startFrame: 0 }],
    waivers: [],
  })
}

// The visitor scene's second edit version: the same moments seen mostly from Lin's side.
export const VISITOR_SECOND_CUT = { id: 'cut-2', shots: [{ shotId: 'v1', startFrame: 0, cameraId: 'cam-f' }, { shotId: 'v2', startFrame: 72, cameraId: 'cam-a' }] }
