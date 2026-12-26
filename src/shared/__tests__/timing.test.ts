import { describe, expect, it } from 'vitest'
import { applyOperation, removeOperation, type IntentOperation as Operation, type SceneIntent as SceneData, type Vec3 } from '../operations.js'
import type { Shapes } from '../prefab.js'
import { resolveScene } from '../timing.js'

const FPS = 24
const person = { size: [0.45, 1.7, 0.3] as Vec3, attachPoints: { hand_r: { position: [-0.25, 0.9, 0.2] as Vec3, rotationDeg: [0, 0, 0] as Vec3 } } }
const shapes: Shapes = {
  ann: { ...person, clipSpeeds: { walk: [0.5, 2.1] } },
  dog: { size: [0.3, 0.6, 0.9], attachPoints: {}, body: 'box', mover: 'quadruped' },
  bird: { size: [0.3, 0.2, 0.3], attachPoints: {}, mover: 'bird' },
  door: { size: [0.9, 2, 0.05], attachPoints: {}, fixed: true },
  letter: { size: [0.2, 0.01, 0.3], attachPoints: {}, stateSeconds: 1.25 },
}
function scene(ops: Operation[] = [], lengthFrames = 0): SceneData {
  const base: SceneData = {
    id: 's',
    lengthFrames,
    entities: {
      ann: { kind: 'character', clips: ['walk', 'sit', 'stand'], attachPoints: ['hand_r'], states: [] },
      dog: { kind: 'character', clips: [], attachPoints: [], states: [] },
      bird: { kind: 'prop', clips: [], attachPoints: [], states: [] },
      door: { kind: 'prop', clips: [], attachPoints: [], states: ['closed', 'open'] },
      letter: { kind: 'prop', clips: [], attachPoints: [], states: ['folded', 'open'] },
    },
    startState: {
      transforms: {
        ann: { position: [0, 0, 0], yawDeg: 0 },
        dog: { position: [0, 0, 3], yawDeg: 0 },
        bird: { position: [0, 3, 0], yawDeg: 0 },
        door: { position: [2, 0, 2], yawDeg: 0 },
        letter: { position: [1, 0.8, 0], yawDeg: 0 },
      },
      propStates: { door: 'closed', letter: 'folded' },
      attachments: {},
    },
    tracks: {},
  }
  return ops.reduce((scene, o) => applyOperation(scene, o), base)
}
const walk: Operation = {
  op: 'go',
  id: 'walk',
  entityId: 'ann',
  path: [
    [0, 0, 0],
    [3.2, 0, 0],
  ],
  pace: 'normal',
  startFrame: 0,
}
const sit: Operation = { op: 'play_clip', id: 'sit', entityId: 'ann', clip: 'sit', after: { id: 'walk' } }
const span = (s: SceneData, id: string) => resolveScene(s, shapes, FPS).spans[id]!

describe('durations worked out from speeds', () => {
  it('walks a path at the pace given, with a start and a stop', () => {
    const r = resolveScene(scene([walk]), shapes, FPS)
    // 3.2 m at 1.35 m/s, plus half of the 0.5 s start and of the 1.1 s stop.
    expect(r.spans.walk).toEqual({ startFrame: 0, endFrame: Math.ceil((3.2 / 1.35 + 0.8) * FPS) })
    const keys = (r.scene.tracks.ann!.find((o) => o.op === 'move') as Extract<Operation, { op: 'move' }>).keys
    expect(keys[0]!.position).toEqual([0, 0, 0])
    expect(keys.at(-1)!.position).toEqual([3.2, 0, 0])
    expect(keys.length).toBe(r.spans.walk!.endFrame + 1)
    const mid = keys[Math.floor(keys.length / 2)]!
    const next = keys[Math.floor(keys.length / 2) + 1]!
    expect((next.position[0] - mid.position[0]) * FPS).toBeCloseTo(1.35, 1)
    // It faces the way it goes: along +X is 90 degrees.
    expect(mid.yawDeg).toBeCloseTo(90, 5)
  })

  it('takes longer along a longer path and at a slower pace, and walks stairs slower than the flat', () => {
    const around: Operation = {
      ...walk,
      path: [
        [0, 0, 0],
        [1.6, 0, 1],
        [3.2, 0, 0],
      ],
    }
    expect(span(scene([around]), 'walk').endFrame).toBeGreaterThan(span(scene([walk]), 'walk').endFrame)
    expect(span(scene([{ ...walk, pace: 'slow' }]), 'walk').endFrame).toBeGreaterThan(span(scene([walk]), 'walk').endFrame)
    const flat: Operation = {
      ...walk,
      path: [
        [0, 0, 0],
        [2.24, 0, 0],
      ],
    }
    const up: Operation = {
      ...walk,
      path: [
        [0, 0, 0],
        [2.24, 1.36, 0],
      ],
    }
    expect(span(scene([up]), 'walk').endFrame).toBeGreaterThan(span(scene([flat]), 'walk').endFrame * 1.4)
  })

  it('moves a dog and a bird at their own speeds, and takes a written speed as it is', () => {
    const dog: Operation = {
      op: 'go',
      id: 'dog',
      entityId: 'dog',
      path: [
        [0, 0, 3],
        [4, 0, 3],
      ],
      pace: 'trot',
      startFrame: 0,
    }
    // A dog speeds up and slows down at the rate that takes it to its walk (1.3 m/s) in 0.5 s and back in 1.1 s.
    const [up, down] = [1.3 / 0.5, 1.3 / 1.1]
    expect(span(scene([dog]), 'dog').endFrame).toBe(Math.ceil((4 / 2.0 + 2.0 / (2 * up) + 2.0 / (2 * down)) * FPS))
    const bird: Operation = {
      op: 'go',
      id: 'bird',
      entityId: 'bird',
      path: [
        [0, 3, 0],
        [0, 3, 13.5],
      ],
      speed: 13.5,
      startFrame: 0,
    }
    expect(span(scene([bird]), 'bird').endFrame).toBeLessThan(3 * FPS)
  })

  it('steps sideways along a path while facing the way written, with no walking clip', () => {
    const side: Operation = {
      op: 'go',
      id: 'side',
      entityId: 'ann',
      path: [
        [0, 0, 0],
        [0.5, 0, 0],
      ],
      yawDeg: 45,
      pace: 'slow',
      startFrame: 0,
    }
    const r = resolveScene(scene([side]), shapes, FPS)
    const keys = (r.scene.tracks.ann!.find((o) => o.op === 'move') as Extract<Operation, { op: 'move' }>).keys
    expect(keys.at(-1)).toMatchObject({ position: [0.5, 0, 0], yawDeg: 45 })
    expect(r.scene.tracks.ann!.some((o) => o.op === 'play_clip')).toBe(false)
    const walked = resolveScene(scene([walk]), shapes, FPS)
    expect(walked.scene.tracks.ann!.find((o) => o.op === 'play_clip')).toMatchObject({
      clip: 'walk',
      startFrame: 0,
      frames: walked.spans.walk!.endFrame,
      loop: true,
    })
  })

  it('turns a door at its turning speed', () => {
    const open: Operation = { op: 'go', id: 'swing', entityId: 'door', yawDeg: 90, startFrame: 10 }
    expect(span(scene([open]), 'swing')).toEqual({ startFrame: 10, endFrame: 10 + Math.ceil((90 / 36) * FPS) })
  })

  it('starts an action after another ends, or with it, and gives omitted durations their usual length', () => {
    const reach: Operation = { op: 'reach', id: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'letter' }, after: { id: 'sit' } }
    const unfold: Operation = {
      op: 'change_state',
      id: 'unfold',
      entityId: 'letter',
      state: 'open',
      actor: 'ann',
      hands: ['hand_r'],
      after: { id: 'reach', delayFrames: 2 },
    }
    const cue: Operation = { op: 'play_clip', id: 'stand', entityId: 'ann', clip: 'stand', with: { id: 'unfold' } }
    const r = resolveScene(scene([walk, sit, reach, unfold, cue]), shapes, FPS)
    expect(r.spans.sit).toEqual({ startFrame: r.spans.walk!.endFrame, endFrame: r.spans.walk!.endFrame + Math.ceil(1.6 * FPS) })
    expect(r.spans.reach!.endFrame - r.spans.reach!.startFrame).toBe(Math.ceil(0.9 * FPS))
    expect(r.spans.unfold!.startFrame).toBe(r.spans.reach!.endFrame + 2)
    expect(r.spans.stand!.startFrame).toBe(r.spans.unfold!.startFrame)
  })

  it('moves what follows when a pace changes, and leaves actions written at a frame where they are', () => {
    const fixed: Operation = { op: 'play_clip', id: 'fixed', entityId: 'ann', clip: 'stand', startFrame: 200, frames: 10 }
    const slow = resolveScene(scene([{ ...walk, pace: 'slow' }, sit, fixed]), shapes, FPS)
    const brisk = resolveScene(scene([{ ...walk, pace: 'brisk' }, sit, fixed]), shapes, FPS)
    expect(slow.spans.sit!.startFrame).toBeGreaterThan(brisk.spans.sit!.startFrame)
    expect(slow.spans.fixed).toEqual({ startFrame: 200, endFrame: 210 })
    expect(brisk.spans.fixed).toEqual({ startFrame: 200, endFrame: 210 })
  })

  it('keeps a written duration as written', () => {
    const unfold: Operation = {
      op: 'change_state',
      id: 'unfold',
      entityId: 'letter',
      state: 'open',
      actor: 'ann',
      hands: ['hand_r'],
      after: { id: 'walk' },
      frames: 18,
    }
    expect(span(scene([walk, unfold]), 'unfold').endFrame - span(scene([walk]), 'walk').endFrame).toBe(18)
    expect(span(scene([{ ...walk, frames: 12 }]), 'walk')).toEqual({ startFrame: 0, endFrame: 12 })
    expect(span(scene([walk, { ...sit, frames: 5 } as Operation]), 'sit').endFrame - span(scene([walk]), 'walk').endFrame).toBe(5)
  })

  it('ends a scene without a written length with its last action, and keeps a written length', () => {
    expect(resolveScene(scene([walk, sit]), shapes, FPS).scene.lengthFrames).toBe(span(scene([walk, sit]), 'sit').endFrame)
    expect(resolveScene(scene([walk], 300), shapes, FPS).scene.lengthFrames).toBe(300)
  })

  it('works out the same frames every time', () => {
    expect(resolveScene(scene([walk, sit]), shapes, FPS)).toEqual(resolveScene(scene([walk, sit]), shapes, FPS))
  })

  it('compiles to frame-based actions only', () => {
    const r = resolveScene(scene([walk, sit]), shapes, FPS)
    for (const o of Object.values(r.scene.tracks).flat()) {
      expect(o.op as string).not.toBe('go')
      expect('after' in o || 'with' in o).toBe(false)
    }
  })
})

describe('writing actions that follow others', () => {
  it('replaces an action written again under its id, and removes one by id', () => {
    const s = scene([walk, { ...walk, pace: 'brisk' }])
    expect(s.tracks.ann!.filter((o) => o.op === 'go')).toHaveLength(1)
    expect((s.tracks.ann!.find((o) => o.op === 'go') as { pace: string }).pace).toBe('brisk')
    expect(removeOperation(s, 'walk').tracks.ann ?? []).toHaveLength(0)
  })

  it('refuses a start that follows nothing, a loop, and removing an action others follow', () => {
    expect(() => scene([sit])).toThrow(/walk/)
    const a: Operation = { op: 'play_clip', id: 'a', entityId: 'ann', clip: 'sit', after: { id: 'b' } }
    const b: Operation = { op: 'play_clip', id: 'b', entityId: 'ann', clip: 'stand', startFrame: 0 }
    const looped = scene([b, a])
    expect(() => applyOperation(looped, { ...b, startFrame: undefined, after: { id: 'a' } } as Operation)).toThrow(/a -> b|b -> a/)
    expect(() => removeOperation(scene([walk, sit]), 'walk')).toThrow(/sit/)
  })

  it('asks for exactly one start', () => {
    expect(() => scene([{ op: 'play_clip', id: 'x', entityId: 'ann', clip: 'sit' } as Operation])).toThrow(/start/)
    expect(() => scene([walk, { ...sit, startFrame: 3 } as Operation])).toThrow(/start/)
  })
})
