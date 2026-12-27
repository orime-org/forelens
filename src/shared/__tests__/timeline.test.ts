import { describe, expect, it } from 'vitest'
import { applyOperation, type Operation, type SceneData } from '../operations.js'
import { frameAtPointer, timelineRows } from '../timeline.js'
import type { EditVersion } from '../edit-version.js'
import { readingScene } from './fixtures.js'
import { readingSample } from '../samples/reading.js'

const cut: EditVersion = {
  id: 'cut-1',
  shots: [
    { shotId: 's1', startFrame: 0, cameraId: 'cam-a' },
    { shotId: 's2', startFrame: 60, cameraId: 'cam-b' },
  ],
}

function build(scene: SceneData, ops: Operation[]): SceneData {
  return ops.reduce(applyOperation, scene)
}

describe('timelineRows', () => {
  it('starts with the cut row, one block per shot', () => {
    const rows = timelineRows(readingScene(), cut)
    expect(rows[0]).toEqual({
      kind: 'cut',
      entityId: null,
      blocks: [
        { label: 'cam-a', startFrame: 0, endFrame: 60 },
        { label: 'cam-b', startFrame: 60, endFrame: 240 },
      ],
    })
  })

  it('shows each played clip on its character row', () => {
    const s = build(readingScene(), [
      { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 0, frames: 24 },
      { op: 'play_clip', entityId: 'lin', clip: 'read', startFrame: 120, frames: 120 },
    ])
    const lin = timelineRows(s, cut).find((r) => r.entityId === 'lin')
    expect(lin).toEqual({
      kind: 'character',
      entityId: 'lin',
      blocks: [
        { label: 'sit', startFrame: 0, endFrame: 24 },
        { label: 'read', startFrame: 120, endFrame: 240 },
      ],
    })
  })

  it('shows the states of a prop as spans, with each change as a span of its own naming who makes it and with which hand', () => {
    const s = build(readingScene(), [{ op: 'change_state', entityId: 'letter', state: 'open', startFrame: 96, endFrame: 120, actor: 'lin', hands: ['hand_l'] }])
    const letter = timelineRows(s, cut).find((r) => r.entityId === 'letter')
    expect(letter).toEqual({
      kind: 'prop',
      entityId: 'letter',
      blocks: [
        { label: 'folded', startFrame: 0, endFrame: 96 },
        { label: 'open', change: { actor: 'lin', hands: ['hand_l'] }, startFrame: 96, endFrame: 120 },
        { label: 'open', startFrame: 120, endFrame: 240 },
      ],
    })
  })

  it('gives a stateless prop a row when it moves or has a problem', () => {
    const moved = build(readingScene(), [
      {
        op: 'move',
        entityId: 'chair',
        keys: [
          { frame: 10, position: [1, 0, 0], yawDeg: 180 },
          { frame: 34, position: [1.5, 0, 0], yawDeg: 180 },
        ],
      },
    ])
    expect(timelineRows(moved, cut).find((r) => r.entityId === 'chair')).toEqual({
      kind: 'prop',
      entityId: 'chair',
      blocks: [{ label: '', move: true, startFrame: 10, endFrame: 34 }],
    })
    expect(timelineRows(readingScene(), cut, new Set(['chair'])).find((r) => r.entityId === 'chair')).toEqual({ kind: 'prop', entityId: 'chair', blocks: [] })
  })

  it('shows only where a prop with states moves when its state never changes', () => {
    const s = build(readingScene(), [
      {
        op: 'move',
        entityId: 'letter',
        keys: [
          { frame: 100, position: [1, 0.75, 0.2], yawDeg: 0 },
          { frame: 130, position: [1.2, 0.75, 0.2], yawDeg: 0 },
        ],
      },
    ])
    expect(timelineRows(s, cut).find((r) => r.entityId === 'letter')!.blocks).toEqual([{ label: '', move: true, startFrame: 100, endFrame: 130 }])
  })

  it('leaves out a stateless prop that stays put', () => {
    expect(timelineRows(readingScene(), cut).some((r) => r.entityId === 'chair')).toBe(false)
  })
})

describe('frameAtPointer', () => {
  it('maps the pointer across the lane to a frame and clamps to the scene', () => {
    expect(frameAtPointer(0, 1000, 240)).toBe(0)
    expect(frameAtPointer(500, 1000, 240)).toBe(120)
    expect(frameAtPointer(999, 1000, 240)).toBe(239)
    expect(frameAtPointer(-40, 1000, 240)).toBe(0)
    expect(frameAtPointer(1400, 1000, 240)).toBe(239)
  })
})

describe('timeline and evaluation agree', () => {
  it('shows the state the frame evaluates to when the scene names no start state', () => {
    const scene = build(readingScene(), [{ op: 'change_state', entityId: 'letter', state: 'open', startFrame: 60, endFrame: 90 }])
    scene.startState.propStates = {}
    const row = timelineRows(scene, { id: 'c', shots: [{ shotId: 's', startFrame: 0, cameraId: 'cam' }] }).find((r) => r.entityId === 'letter')!
    expect(row.blocks[0]!.label).toBe(scene.entities.letter!.states[0])
  })
})

describe('intent on the character row', () => {
  it('shows a reach next to the clips, with its limb and target', () => {
    const scene = applyOperation(readingScene(), { op: 'reach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, startFrame: 72, frames: 12 })
    const row = timelineRows(scene, { id: 'c', shots: [{ shotId: 's', startFrame: 0, cameraId: 'cam' }] }).find((r) => r.entityId === 'lin')!
    expect(row.blocks).toContainEqual({ label: 'letter', limb: 'hand_r', startFrame: 72, endFrame: 84 })
  })
})

describe('blocks of actions written with speeds', () => {
  it('names the action each block comes from, including a turn or a side step with no clip', () => {
    const b = readingSample()
    const rows = timelineRows(b.scene, b.cut)
    const lin = rows.find((r) => r.entityId === 'lin')!.blocks
    expect(lin.find((x) => x.opId === 'linWalk')).toMatchObject({ label: 'walk', startFrame: b.spans.linWalk!.startFrame, endFrame: b.spans.linWalk!.endFrame })
    expect(lin.find((x) => x.opId === 'linTurn')).toMatchObject({ turn: true, startFrame: b.spans.linTurn!.startFrame, endFrame: b.spans.linTurn!.endFrame })
    expect(rows.find((r) => r.entityId === 'door')!.blocks.find((x) => x.opId === 'doorSwing')).toMatchObject({ move: true })
  })
})
