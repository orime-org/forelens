import type { SceneData } from '../operations.js'

export function readingScene(): SceneData {
  return {
    id: 'reading',
    lengthFrames: 240,
    entities: {
      lin: { kind: 'character', clips: ['walk', 'sit', 'turn', 'read'], attachPoints: ['hand_l', 'hand_r'], states: [] },
      letter: { kind: 'prop', clips: [], attachPoints: [], states: ['folded', 'open'] },
      chair: { kind: 'prop', clips: [], attachPoints: ['seat'], states: [] },
    },
    startState: {
      transforms: {
        lin: { position: [0, 0, 0], yawDeg: 0 },
        letter: { position: [1, 0.75, 0.2], yawDeg: 0 },
        chair: { position: [1, 0, 0], yawDeg: 180 },
      },
      propStates: { letter: 'folded' },
      attachments: {},
    },
    tracks: {},
  }
}

export function cosmeticsScene(): SceneData {
  return {
    id: 'launch',
    lengthFrames: 144,
    entities: {
      model: { kind: 'character', clips: ['idle', 'smile'], attachPoints: ['hand_l', 'hand_r'], states: [] },
      bottle: { kind: 'prop', clips: [], attachPoints: ['cap'], states: ['closed', 'open'] },
      turntable: { kind: 'prop', clips: [], attachPoints: ['top'], states: [] },
    },
    startState: {
      transforms: {
        model: { position: [0.6, 0, 0], yawDeg: -90 },
        bottle: { position: [0, 0.9, 0], yawDeg: 0 },
        turntable: { position: [0, 0.85, 0], yawDeg: 0 },
      },
      propStates: { bottle: 'closed' },
      attachments: { bottle: { entityId: 'turntable', point: 'top' } },
    },
    tracks: {},
  }
}
