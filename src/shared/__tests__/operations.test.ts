import { describe, expect, it } from 'vitest'
import { applyOperation, type Operation, type SceneData } from '../operations.js'
import { cosmeticsScene, readingScene } from './fixtures.js'

function applyAll(scene: SceneData, ops: Operation[]): SceneData {
  return ops.reduce(applyOperation, scene)
}

describe('apply_operation', () => {
  it('builds the reading scene from generic operations', () => {
    const s = applyAll(readingScene(), [
      { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 0, frames: 24 },
      { op: 'reach', entityId: 'lin', limb: 'hand_r', target: { entityId: 'letter' }, startFrame: 48, frames: 12 },
      { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 60 },
      { op: 'change_state', entityId: 'letter', state: 'open', startFrame: 120, endFrame: 120 },
      { op: 'play_clip', entityId: 'lin', clip: 'read', startFrame: 120, frames: 120 },
    ])
    expect(s.tracks.lin?.map((o) => o.op)).toEqual(['play_clip', 'reach', 'play_clip'])
    expect(s.tracks.letter?.map((o) => o.op)).toEqual(['attach', 'change_state'])
  })

  it('builds a product shot with the same operations', () => {
    const s = applyAll(cosmeticsScene(), [
      { op: 'attach', entityId: 'bottle', to: { entityId: 'turntable', point: 'top' }, startFrame: 0, endFrame: 72 },
      {
        op: 'move',
        entityId: 'turntable',
        keys: [
          { frame: 0, position: [0, 0, 0], yawDeg: 0 },
          { frame: 72, position: [0, 0, 0], yawDeg: 360 },
        ],
      },
      { op: 'reach', entityId: 'model', limb: 'hand_r', target: { entityId: 'bottle' }, startFrame: 72, frames: 12 },
      { op: 'attach', entityId: 'bottle', to: { entityId: 'model', point: 'hand_r' }, startFrame: 84 },
      { op: 'change_state', entityId: 'bottle', state: 'open', startFrame: 100, endFrame: 110, actor: 'model', hands: ['hand_l'] },
      { op: 'play_clip', entityId: 'model', clip: 'smile', startFrame: 110, frames: 34 },
    ])
    expect(s.tracks.bottle?.map((o) => o.op)).toEqual(['attach', 'attach', 'change_state'])
    expect(s.tracks.turntable?.[0]).toMatchObject({ op: 'move' })
  })

  it('writes only to the track of the entity it operates on', () => {
    const s = applyOperation(readingScene(), { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 60 })
    expect(Object.keys(s.tracks)).toEqual(['letter'])
  })

  it('keeps each track ordered by start frame', () => {
    const s = applyAll(readingScene(), [
      { op: 'play_clip', entityId: 'lin', clip: 'read', startFrame: 120, frames: 60 },
      { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 0, frames: 24 },
    ])
    expect(s.tracks.lin?.map((o) => (o.op === 'play_clip' ? o.clip : ''))).toEqual(['sit', 'read'])
  })

  it('replaces a state change at the same frame', () => {
    const s = applyAll(readingScene(), [
      { op: 'change_state', entityId: 'letter', state: 'open', startFrame: 120, endFrame: 120 },
      { op: 'change_state', entityId: 'letter', state: 'folded', startFrame: 120, endFrame: 120 },
    ])
    expect(s.tracks.letter).toEqual([{ op: 'change_state', entityId: 'letter', state: 'folded', startFrame: 120, endFrame: 120 }])
  })

  it.each<[string, Operation, RegExp]>([
    ['unknown entity', { op: 'change_state', entityId: 'ghost', state: 'open', startFrame: 1, endFrame: 1 }, /ghost is not in this scene/],
    [
      'clip missing from the library',
      { op: 'play_clip', entityId: 'lin', clip: 'dance', startFrame: 0, frames: 10 },
      /lin has no clip dance; its clips are walk, sit, turn, read/,
    ],
    ['clip on a prop', { op: 'play_clip', entityId: 'letter', clip: 'sit', startFrame: 0, frames: 10 }, /play_clip works on a character; letter is a prop/],
    [
      'reach by a prop',
      { op: 'reach', entityId: 'chair', limb: 'hand_r', target: { position: [0, 1, 0] }, startFrame: 0, frames: 10 },
      /reach works on a character; chair is a prop/,
    ],
    [
      'missing attach point',
      { op: 'attach', entityId: 'letter', to: { entityId: 'chair', point: 'hand_r' }, startFrame: 0 },
      /chair has no attach point hand_r/,
    ],
    ['attach to itself', { op: 'attach', entityId: 'letter', to: { entityId: 'letter', point: 'x' }, startFrame: 0 }, /cannot attach letter to itself/],
    [
      'state the prop lacks',
      { op: 'change_state', entityId: 'letter', state: 'burnt', startFrame: 1, endFrame: 1 },
      /letter has no state burnt; its states are folded, open/,
    ],
    ['past the scene end', { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 230, frames: 20 }, /ends at frame 250, past the scene end \(240\)/],
    [
      'move keys out of order',
      {
        op: 'move',
        entityId: 'lin',
        keys: [
          { frame: 10, position: [0, 0, 0], yawDeg: 0 },
          { frame: 5, position: [1, 0, 0], yawDeg: 0 },
        ],
      },
      /move keys must have increasing frames/,
    ],
    [
      'detach before attach',
      { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 60, endFrame: 60 },
      /endFrame must be after startFrame/,
    ],
  ])('rejects %s with the rule that was broken', (_name, op, message) => {
    expect(() => applyOperation(readingScene(), op)).toThrow(message)
  })

  it('rejects non-integer frames', () => {
    expect(() => applyOperation(readingScene(), { op: 'change_state', entityId: 'letter', state: 'open', startFrame: 1.5, endFrame: 2 })).toThrow()
  })

  it('rejects an attachment that would form a cycle at any frame', () => {
    const scene = readingScene()
    scene.entities.letter = { ...scene.entities.letter!, attachPoints: ['corner'] }
    const s = applyOperation(scene, { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 10 })
    expect(() => applyOperation(s, { op: 'attach', entityId: 'lin', to: { entityId: 'letter', point: 'corner' }, startFrame: 50 })).toThrow(/attachment cycle/)
  })

  it('allows attaching the other way once the first attachment has ended', () => {
    const scene = readingScene()
    scene.entities.letter = { ...scene.entities.letter!, attachPoints: ['corner'] }
    const s = applyOperation(scene, { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 10, endFrame: 40 })
    expect(() => applyOperation(s, { op: 'attach', entityId: 'lin', to: { entityId: 'letter', point: 'corner' }, startFrame: 50 })).not.toThrow()
  })
})

describe('rules of a change of state', () => {
  const open = { op: 'change_state', entityId: 'letter', state: 'open', startFrame: 60, endFrame: 90 } as const

  it.each<[string, Operation, RegExp]>([
    ['an end before the start', { ...open, endFrame: 59 }, /endFrame must not be before startFrame/],
    ['an end past the scene', { ...open, endFrame: 241 }, /past the scene end/],
    ['an actor that is a prop', { ...open, actor: 'chair' }, /chair is a prop/],
    ['an unknown actor', { ...open, actor: 'ghost' }, /ghost is not in this scene/],
  ])('refuses %s', (_name, op, message) => {
    expect(() => applyOperation(readingScene(), op)).toThrow(message)
  })

  it.each<[string, number, number]>([
    ['starts earlier and ends inside it', 40, 70],
    ['starts inside it and ends later', 80, 100],
    ['covers it', 50, 100],
    ['lies inside it', 70, 80],
  ])('replaces the change it meets when the new one %s', (_name, startFrame, endFrame) => {
    const s = applyOperation(applyOperation(readingScene(), open), { ...open, startFrame, endFrame })
    expect(s.tracks.letter).toEqual([{ ...open, startFrame, endFrame }])
  })

  it('puts right a change made at once, whichever end of it the new one takes', () => {
    const atOnce: Operation = { op: 'change_state', entityId: 'letter', state: 'open', startFrame: 120, endFrame: 120 }
    for (const [startFrame, endFrame] of [
      [90, 120],
      [95, 125],
      [120, 150],
    ] as const) {
      const right: Operation = { ...open, startFrame, endFrame }
      expect(applyOperation(applyOperation(readingScene(), atOnce), right).tracks.letter, `${startFrame}-${endFrame}`).toEqual([right])
    }
  })

  it('lets one change start on the frame another ends', () => {
    const s = applyOperation(applyOperation(readingScene(), open), { ...open, state: 'folded', startFrame: 90, endFrame: 100 })
    expect(s.tracks.letter).toHaveLength(2)
    expect(applyOperation(s, { ...open, startFrame: 30, endFrame: 60 }).tracks.letter).toHaveLength(3)
  })

  it('no longer takes set_state', () => {
    expect(() => applyOperation(readingScene(), { op: 'set_state', entityId: 'letter', frame: 1, state: 'open' } as unknown as Operation)).toThrow()
  })
})

describe('a clip done on an object', () => {
  it('names the object and its point, and refuses a point it lacks', () => {
    const sit = { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 0, frames: 24 } as const
    expect(applyOperation(readingScene(), { ...sit, on: { entityId: 'chair', point: 'seat' } }).tracks.lin).toHaveLength(1)
    expect(() => applyOperation(readingScene(), { ...sit, on: { entityId: 'chair', point: 'arm' } })).toThrow(/chair has no attach point arm/)
  })
})
