import type { WrittenEditVersion } from '../edit-version.js'
import { applyOperation, type IntentOperation, type SceneData, type SceneIntent } from '../operations.js'
import { castOf, FILM_ENTITIES, FILM_NAMES, FILM_SHAPES, readingSample, sampleOf, type Sample } from './reading.js'

// The two scenes around the reading scene in the sample film: in "receiving" Tao brings the letter in through the
// door and hands it to Lin; in "visitor" Mei comes back to the doorway and Lin, the letter open on the table, stands
// up to face her. Both play in the reading scene's room with its people and props; Mei is not in "receiving".

// A scene of the film with the reading scene's room and sounds, without the people who are not in it.
// Written with paces and actions that follow each other; each scene ends with its last action.
function filmScene(
  id: string,
  absent: string[],
  start: Pick<SceneData['startState'], 'transforms' | 'attachments'> & { letter: string },
  operations: IntentOperation[],
): { scene: SceneIntent } & Pick<Sample, 'names' | 'shapes'> {
  const base: SceneIntent = {
    id,
    lengthFrames: 0,
    entities: castOf(FILM_ENTITIES, absent),
    startState: {
      transforms: { ...readingSample().scene.startState.transforms, ...start.transforms },
      propStates: { letter: start.letter },
      attachments: start.attachments,
    },
    tracks: {},
  }
  base.startState.transforms = castOf(base.startState.transforms, absent)
  return { scene: operations.reduce((scene, o) => applyOperation(scene, o), base), names: castOf(FILM_NAMES, absent), shapes: castOf(FILM_SHAPES, absent) }
}

export function receivingSample(): Sample {
  const reading = readingSample()
  const film = filmScene(
    'receiving',
    ['mei'],
    {
      transforms: {
        lin: { position: [0.68, 0, 1.86], yawDeg: 207 },
        tao: { position: [-1.5, 0, -1.8], yawDeg: 0 },
        letter: { position: [-1.5, 0.9, -1.6], yawDeg: 0 },
      },
      letter: 'folded',
      attachments: { letter: { entityId: 'tao', point: 'hand_r' } },
    },
    [
      // He pushes the door with his free hand.
      { op: 'go', id: 'doorSwing', entityId: 'door', yawDeg: -90, by: { entityId: 'tao', hands: ['hand_l'] }, startFrame: 12 },
      {
        op: 'go',
        id: 'taoEnter',
        entityId: 'tao',
        path: [
          [-1.5, 0, -1.8],
          [-1.5, 0, -0.9],
          [0.2, 0, 0.9],
        ],
        pace: 'normal',
        after: { id: 'doorSwing' },
      },
      { op: 'play_clip', id: 'taoWait', entityId: 'tao', clip: 'stand', frames: 42, after: { id: 'taoEnter' } },
      { op: 'reach', id: 'linReach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, after: { id: 'taoEnter', delayFrames: 12 } },
      { op: 'attach', id: 'linTake', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, after: { id: 'linReach' } },
      // He turns round and leaves the way he came.
      { op: 'go', id: 'taoTurn', entityId: 'tao', yawDeg: 223, after: { id: 'linTake', delayFrames: 6 } },
      {
        op: 'go',
        id: 'taoLeave',
        entityId: 'tao',
        path: [
          [0.2, 0, 0.9],
          [-1.5, 0, -0.9],
          [-1.5, 0, -1.4],
        ],
        pace: 'normal',
        after: { id: 'taoTurn' },
      },
    ],
  )
  return sampleOf({
    ...reading,
    ...film,
    cameras: reading.cameras.filter((c) => ['cam-a', 'cam-d', 'cam-e'].includes(c.id)),
    cut: {
      id: 'cut-1',
      shots: [
        { shotId: 'r1', startFrame: 0, cameraId: 'cam-d' },
        { shotId: 'r2', cameraId: 'cam-a', after: { id: 'taoEnter' } },
        { shotId: 'r3', cameraId: 'cam-e', with: { id: 'taoTurn' } },
      ],
    },
    sounds: [{ id: 'room-tone', track: 'music', file: 'room-tone.wav', startFrame: 0 }],
    waivers: [],
  })
}

export function visitorSample(): Sample {
  const reading = readingSample()
  const onChair = { entityId: 'chair', point: 'seat' }
  const film = filmScene(
    'visitor',
    [],
    {
      transforms: {
        lin: { position: [1, 0, 1], yawDeg: 180 },
        mei: { position: [-1.5, 0, -1.8], yawDeg: 0 },
        tao: { position: [3.5, 0, 3], yawDeg: 180 },
        door: { position: [-1.95, 0, -0.75], yawDeg: -90 },
      },
      letter: 'open',
      attachments: {},
    },
    [
      { op: 'play_clip', id: 'linRead', entityId: 'lin', clip: 'read', frames: 84, on: onChair, startFrame: 0 },
      {
        op: 'go',
        id: 'meiEnter',
        entityId: 'mei',
        path: [
          [-1.5, 0, -1.8],
          [-1.5, 0, -0.6],
        ],
        pace: 'slow',
        startFrame: 24,
      },
      { op: 'go', id: 'meiTurn', entityId: 'mei', yawDeg: 20, after: { id: 'meiEnter' } },
      { op: 'play_clip', id: 'meiStand', entityId: 'mei', clip: 'stand', frames: 96, after: { id: 'meiEnter' } },
      // She rises off the chair, then turns to the doorway.
      { op: 'play_clip', id: 'linRise', entityId: 'lin', clip: 'stand', on: onChair, after: { id: 'linRead' } },
      { op: 'go', id: 'linTurn', entityId: 'lin', yawDeg: 236, after: { id: 'linRise' } },
      { op: 'play_clip', id: 'linStand', entityId: 'lin', clip: 'stand', frames: 60, after: { id: 'linRise' } },
    ],
  )
  return sampleOf({
    ...reading,
    ...film,
    cameras: reading.cameras.filter((c) => ['cam-a', 'cam-b', 'cam-d', 'cam-f'].includes(c.id)),
    cut: {
      id: 'cut-1',
      shots: [
        { shotId: 'v1', startFrame: 0, cameraId: 'cam-b' },
        { shotId: 'v2', cameraId: 'cam-d', with: { id: 'meiEnter', delayFrames: 36 } },
        { shotId: 'v3', cameraId: 'cam-a', after: { id: 'linRise' } },
      ],
    },
    sounds: [{ id: 'room-tone', track: 'music', file: 'room-tone.wav', startFrame: 0 }],
    waivers: [],
  })
}

// The visitor scene's second edit version: the same moments seen mostly from Lin's side.
export const VISITOR_SECOND_CUT: WrittenEditVersion = {
  id: 'cut-2',
  shots: [
    { shotId: 'v1', startFrame: 0, cameraId: 'cam-f' },
    { shotId: 'v2', cameraId: 'cam-a', after: { id: 'meiEnter' } },
  ],
}
