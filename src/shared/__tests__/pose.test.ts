import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { evaluateFrame } from '../evaluate.js'
import { applyOperation, type Operation } from '../operations.js'
import { poses, sizeAt } from '../pose.js'
import type { Shapes } from '../prefab.js'
import { readingScene } from './fixtures.js'

const shapes: Shapes = {
  lin: {
    size: [0.45, 1.65, 0.3],
    attachPoints: { hand_l: { position: [0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] }, hand_r: { position: [-0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] } },
    clipHeights: { sit: 1.2 },
  },
  letter: { size: [0.2, 0.01, 0.15], attachPoints: {}, stateSizes: { folded: [0.1, 0.01, 0.15], open: [0.2, 0.002, 0.15] } },
  chair: { size: [0.5, 0.45, 0.5], attachPoints: { seat: { position: [0, 0.45, 0], rotationDeg: [0, 0, 0] } } },
}
const round = (v: Vector3): number[] => v.toArray().map((n) => Math.round(n * 1000) / 1000 || 0)

describe('where things stand', () => {
  const held = applyOperation(readingScene(), { op: 'attach', entityId: 'letter', to: { entityId: 'lin', point: 'hand_r' }, startFrame: 0 })

  it('puts what is held at the hand that holds it', () => {
    expect(round(poses(evaluateFrame(held, 0), shapes, 9.81).letter!.position)).toEqual([-0.25, 0.9, 0.2])
  })

  it('turns everything over about its facing when gravity points up, what is held included', () => {
    const p = poses(evaluateFrame(held, 0), shapes, -9.81)
    const up = new Vector3(0, 1, 0).applyQuaternion(p.lin!.quaternion)
    const facing = new Vector3(0, 0, 1).applyQuaternion(p.lin!.quaternion)
    expect(round(up)).toEqual([0, -1, 0])
    expect(round(facing)).toEqual([0, 0, 1])
    expect(round(p.letter!.position)).toEqual([0.25, -0.9, 0.2])
  })

  it('leaves things upright without gravity, and what is fixed to the building always', () => {
    const up = (gravity: number, s: Shapes): number[] =>
      round(new Vector3(0, 1, 0).applyQuaternion(poses(evaluateFrame(held, 0), s, gravity).chair!.quaternion))
    expect(up(0, shapes)).toEqual([0, 1, 0])
    expect(up(-9.81, { ...shapes, chair: { ...shapes.chair!, fixed: true } })).toEqual([0, 1, 0])
  })
})

describe('how big things are', () => {
  it('unfolds a prop between the sizes of its two states', () => {
    const s = applyOperation(readingScene(), {
      op: 'change_state',
      entityId: 'letter',
      state: 'open',
      startFrame: 20,
      endFrame: 40,
      actor: 'lin',
      hands: ['hand_l'],
    })
    const size = (frame: number): number[] => sizeAt(shapes.letter!, evaluateFrame(s, frame).letter!).map((n) => Math.round(n * 1e4) / 1e4)
    expect(size(19)).toEqual([0.1, 0.01, 0.15])
    expect(size(30)).toEqual([0.15, 0.006, 0.15])
    expect(size(40)).toEqual([0.2, 0.002, 0.15])
  })

  it('keeps a seated person seated while their state changes', () => {
    const scene = readingScene()
    scene.entities.lin!.states = ['calm', 'crying']
    const changing = [
      { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 0, frames: 24 },
      { op: 'change_state', entityId: 'lin', state: 'crying', startFrame: 30, endFrame: 50, actor: 'lin', hands: ['hand_l'] },
    ].reduce((data, o) => applyOperation(data, o as Operation), scene)
    for (const frame of [29, 30, 40, 50]) expect(sizeAt(shapes.lin!, evaluateFrame(changing, frame).lin!)[1], `frame ${frame}`).toBe(1.2)
  })

  it('gives a person the height of the clip last started', () => {
    const s = applyOperation(readingScene(), { op: 'play_clip', entityId: 'lin', clip: 'sit', startFrame: 10, frames: 24 })
    expect(sizeAt(shapes.lin!, evaluateFrame(s, 5).lin!)[1]).toBe(1.65)
    expect(sizeAt(shapes.lin!, evaluateFrame(s, 60).lin!)[1]).toBe(1.2)
  })
})
