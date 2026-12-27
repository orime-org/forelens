import { describe, expect, it } from 'vitest'
import { evaluateFrame } from '../evaluate.js'
import { applyOperation, type Operation, type SceneData } from '../operations.js'
import { cosmeticsScene, readingScene } from './fixtures.js'

function build(scene: SceneData, ops: Operation[]): SceneData {
  return ops.reduce(applyOperation, scene)
}

const reading = build(readingScene(), [
  {
    op: 'move',
    entityId: 'lin',
    keys: [
      { frame: 0, position: [0, 0, 0], yawDeg: 0 },
      { frame: 24, position: [1, 0, 0.4], yawDeg: 90 },
    ],
  },
  { op: 'play_clip', entityId: 'lin', clip: 'walk', startFrame: 0, frames: 24, loop: true },
  { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 24, frames: 24 },
  { op: 'reach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, startFrame: 48, frames: 12 },
  { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 60 },
  { op: 'change_state', entityId: 'letter', state: 'open', startFrame: 96, endFrame: 120, actor: 'lin', hands: ['hand_l', 'hand_r'] },
  { op: 'play_clip', entityId: 'lin', clip: 'read', startFrame: 120, frames: 120 },
])

describe('a change of state', () => {
  it('runs from the old state to the new one over its frames', () => {
    expect(evaluateFrame(reading, 95).letter).toMatchObject({ state: 'folded', changing: null })
    expect(evaluateFrame(reading, 96).letter).toMatchObject({ state: 'folded', changing: { to: 'open', progress: 0 } })
    expect(evaluateFrame(reading, 108).letter).toMatchObject({ state: 'folded', changing: { to: 'open', progress: 0.5 } })
    expect(evaluateFrame(reading, 120).letter).toMatchObject({ state: 'open', changing: null })
  })

  it('takes effect at once when it starts and ends on one frame', () => {
    const s = build(readingScene(), [{ op: 'change_state', entityId: 'letter', state: 'open', startFrame: 50, endFrame: 50 }])
    expect(evaluateFrame(s, 49).letter).toMatchObject({ state: 'folded', changing: null })
    expect(evaluateFrame(s, 50).letter).toMatchObject({ state: 'open', changing: null })
  })

  it('starts the next change from the state the last one reached', () => {
    const s = build(reading, [{ op: 'change_state', entityId: 'letter', state: 'folded', startFrame: 200, endFrame: 220 }])
    expect(evaluateFrame(s, 210).letter).toMatchObject({ state: 'open', changing: { to: 'folded', progress: 0.5 } })
    expect(evaluateFrame(s, 220).letter?.state).toBe('folded')
  })
})

describe('evaluateFrame', () => {
  it('starts from the scene start state', () => {
    const f = evaluateFrame(reading, 0)
    expect(f.letter).toMatchObject({ position: [1, 0.75, 0.2], state: 'folded', attachedTo: null })
    expect(f.chair).toMatchObject({ position: [1, 0, 0], yawDeg: 180, lastClip: null })
  })

  it('interpolates move keys and holds the last key afterwards', () => {
    expect(evaluateFrame(reading, 12).lin?.position).toEqual([0.5, 0, 0.2])
    expect(evaluateFrame(reading, 12).lin?.yawDeg).toBe(45)
    expect(evaluateFrame(reading, 200).lin).toMatchObject({ position: [1, 0, 0.4], yawDeg: 90 })
  })

  it('names the most recently started clip and keeps it until the next one starts', () => {
    expect(evaluateFrame(reading, 10).lin?.lastClip).toBe('walk')
    expect(evaluateFrame(reading, 30).lin?.lastClip).toBe('sit')
    expect(evaluateFrame(reading, 100).lin?.lastClip).toBe('sit')
    expect(evaluateFrame(reading, 130).lin?.lastClip).toBe('read')
  })

  it('attaches from the start frame and holds the old state until a change ends', () => {
    expect(evaluateFrame(reading, 59).letter?.attachedTo).toBeNull()
    expect(evaluateFrame(reading, 60).letter?.attachedTo).toEqual({ entityId: 'lin', point: 'hand_r' })
    expect(evaluateFrame(reading, 119).letter?.state).toBe('folded')
    expect(evaluateFrame(reading, 120).letter?.state).toBe('open')
  })

  it('detaches at the end frame and uses the start attachment before any attach', () => {
    const s = build(cosmeticsScene(), [{ op: 'attach', entityId: 'bottle', to: { entityId: 'model', point: 'hand_r' }, startFrame: 84, endFrame: 120 }])
    expect(evaluateFrame(s, 0).bottle?.attachedTo).toEqual({ entityId: 'turntable', point: 'top' })
    expect(evaluateFrame(s, 84).bottle?.attachedTo).toEqual({ entityId: 'model', point: 'hand_r' })
    expect(evaluateFrame(s, 120).bottle?.attachedTo).toBeNull()
  })

  it('gives the same result for a frame whatever order frames are asked in', () => {
    const forward = Array.from({ length: 240 }, (_, t) => evaluateFrame(reading, t))
    const order = [239, 0, 120, 60, 59, 200, 13, 1, 238, 121]
    for (const t of order) expect(evaluateFrame(reading, t)).toEqual(forward[t])
    for (let t = 239; t >= 0; t--) expect(evaluateFrame(reading, t)).toEqual(forward[t])
  })

  it('rejects a frame outside the scene or a fractional frame', () => {
    expect(() => evaluateFrame(reading, 240)).toThrow(/outside the scene/)
    expect(() => evaluateFrame(reading, -1)).toThrow(/outside the scene/)
    expect(() => evaluateFrame(reading, 1.5)).toThrow(/integer frame/)
  })

  it('starts a prop in its first state when the scene names none', () => {
    const scene = readingScene()
    scene.startState.propStates = {}
    expect(evaluateFrame(scene, 0).letter?.state).toBe(scene.entities.letter!.states[0])
  })
})
