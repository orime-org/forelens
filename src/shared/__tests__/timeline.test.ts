import { describe, expect, it } from 'vitest'
import { applyOperation, type Operation, type SceneData } from '../operations.js'
import { frameAtPointer, playbackFrame, timelineRows } from '../timeline.js'
import type { EditVersion } from '../edit-version.js'
import { readingScene } from './fixtures.js'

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

  it('shows a prop with states as spans of each state from the start state on', () => {
    const s = build(readingScene(), [{ op: 'set_state', entityId: 'letter', frame: 120, state: 'open' }])
    const letter = timelineRows(s, cut).find((r) => r.entityId === 'letter')
    expect(letter).toEqual({
      kind: 'prop-state',
      entityId: 'letter',
      blocks: [
        { label: 'folded', startFrame: 0, endFrame: 120 },
        { label: 'open', startFrame: 120, endFrame: 240 },
      ],
    })
  })

  it('leaves out props without states', () => {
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

describe('playbackFrame', () => {
  it('advances by wall-clock time at the project frame rate from where play started', () => {
    expect(playbackFrame({ fromFrame: 10, startedAtMs: 1000, nowMs: 1000, fps: 24, lengthFrames: 240 })).toEqual({ frame: 10, ended: false })
    expect(playbackFrame({ fromFrame: 10, startedAtMs: 1000, nowMs: 2000, fps: 24, lengthFrames: 240 })).toEqual({ frame: 34, ended: false })
  })

  it('stops on the last frame at the end of the scene', () => {
    expect(playbackFrame({ fromFrame: 230, startedAtMs: 0, nowMs: 5000, fps: 24, lengthFrames: 240 })).toEqual({ frame: 239, ended: true })
  })
})

describe('timeline and evaluation agree', () => {
  it('shows the state the frame evaluates to when the scene names no start state', () => {
    const scene = readingScene()
    scene.startState.propStates = {}
    const row = timelineRows(scene, { id: 'c', shots: [{ shotId: 's', startFrame: 0, cameraId: 'cam' }] }).find((r) => r.entityId === 'letter')!
    expect(row.blocks[0]!.label).toBe(scene.entities.letter!.states[0])
  })
})

describe('intent on the character row', () => {
  it('shows a reach next to the clips, with its limb and target', () => {
    const scene = applyOperation(readingScene(), { op: 'reach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, startFrame: 72, frames: 12 })
    const row = timelineRows(scene, { id: 'c', shots: [{ shotId: 's', startFrame: 0, cameraId: 'cam' }] }).find((r) => r.entityId === 'lin')!
    expect(row.blocks).toContainEqual({ label: 'hand_r → letter', startFrame: 72, endFrame: 84 })
  })
})
