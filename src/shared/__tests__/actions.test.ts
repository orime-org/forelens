import { describe, expect, it } from 'vitest'
import { createAction, setPropState, type SceneData } from '../actions.js'

function scene(): SceneData {
  return {
    id: 'scene-1',
    lengthFrames: 240,
    startState: {
      entities: {
        lin: { position: [0, 0, 0], yawDeg: 0 },
        letter: { position: [1, 0.75, 0.2], yawDeg: 0 },
        chair: { position: [1, 0, 0], yawDeg: 180 },
      },
      propStates: { letter: 'folded' },
      attachments: {},
    },
    characters: ['lin'],
    props: { letter: { states: ['folded', 'open'] } },
    furniture: { chair: { attachPoints: ['seat'] } },
    actions: [],
    propStateTracks: {},
  }
}

describe('create_action', () => {
  it('writes a walk onto the acting character only', () => {
    const s = createAction(scene(), { template: 'walk', characterId: 'lin', startFrame: 0, endFrame: 48, path: [[0, 0], [1, 0.5]] })
    expect(s.actions).toHaveLength(1)
    expect(s.actions[0]).toMatchObject({ characterId: 'lin', template: 'walk', startFrame: 0 })
    expect(s.propStateTracks).toEqual({})
  })

  it('references the prop by id when attaching and leaves the prop state untouched', () => {
    const s = createAction(scene(), { template: 'attach', characterId: 'lin', propId: 'letter', hand: 'hand_r', startFrame: 60 })
    expect(s.actions[0]).toMatchObject({ template: 'attach', propId: 'letter', hand: 'hand_r' })
    expect(s.propStateTracks).toEqual({})
  })

  it('rejects an unknown character with the rule that was broken', () => {
    expect(() => createAction(scene(), { template: 'turn', characterId: 'ghost', angleDeg: 15, startFrame: 0, frames: 84 })).toThrow(
      /character ghost is not in this scene/,
    )
  })

  it('rejects a sit on furniture without that seat point', () => {
    const s = scene()
    s.furniture.chair = { attachPoints: [] }
    expect(() => createAction(s, { template: 'sit', characterId: 'lin', furnitureId: 'chair', seatPoint: 'seat', startFrame: 48, frames: 24 })).toThrow(
      /chair has no attach point seat/,
    )
  })

  it('rejects actions that run past the scene end or use non-integer frames', () => {
    expect(() => createAction(scene(), { template: 'turn', characterId: 'lin', angleDeg: 15, startFrame: 230, frames: 20 })).toThrow(/past the scene end/)
    expect(() => createAction(scene(), { template: 'turn', characterId: 'lin', angleDeg: 15, startFrame: 1.5, frames: 20 })).toThrow()
  })
})

describe('set_prop_state', () => {
  it('records a state change on the prop track', () => {
    const s = setPropState(scene(), { propId: 'letter', frame: 120, state: 'open' })
    expect(s.propStateTracks.letter).toEqual([{ frame: 120, state: 'open' }])
  })

  it('keeps the track sorted by frame and replaces a change at the same frame', () => {
    let s = setPropState(scene(), { propId: 'letter', frame: 150, state: 'folded' })
    s = setPropState(s, { propId: 'letter', frame: 120, state: 'open' })
    s = setPropState(s, { propId: 'letter', frame: 150, state: 'open' })
    expect(s.propStateTracks.letter).toEqual([
      { frame: 120, state: 'open' },
      { frame: 150, state: 'open' },
    ])
  })

  it('rejects a state the prop does not have', () => {
    expect(() => setPropState(scene(), { propId: 'letter', frame: 120, state: 'burnt' })).toThrow(/letter has no state burnt/)
  })
})
