import { describe, expect, it } from 'vitest'
import { checkPhysics } from '../../main/physics-check.js'
import { evaluateFrame } from '../evaluate.js'
import { applyOperation, type Entity, type IntentOperation, type SceneIntent, type Vec3 } from '../operations.js'
import { poses } from '../pose.js'
import type { Shapes } from '../prefab.js'
import { resolveScene } from '../timing.js'
import { REAL_WORLD } from '../world.js'

const at = (position: Vec3): Shapes[string]['attachPoints'][string] => ({ position, rotationDeg: [0, 0, 0] })
const shapes: Shapes = {
  ann: {
    size: [0.5, 1.75, 0.3],
    attachPoints: { hand_r: at([-0.25, 0.96, 0.2]), hand_l: at([0.25, 0.96, 0.2]), back: at([0, 1, -0.25]) },
    clipHeights: { sit: 1.28 },
    clipSpeeds: { walk: [0.5, 2.1] },
  },
  chair: { size: [0.5, 0.45, 0.5], attachPoints: { seat: at([0, 0.45, 0]), backrest: at([0, 0.45, -0.22]) } },
  pack: { size: [0.3, 0.4, 0.15], attachPoints: {} },
}
const entities: Record<string, Entity> = {
  ann: { kind: 'character', clips: ['walk', 'sit', 'stand'], attachPoints: ['hand_r', 'hand_l', 'back'], states: [] },
  chair: { kind: 'prop', clips: [], attachPoints: ['seat', 'backrest'], states: [] },
  pack: { kind: 'prop', clips: [], attachPoints: [], states: [] },
}
const sceneOf = (ann: { position: Vec3; yawDeg: number }, operations: IntentOperation[]) => {
  const base: SceneIntent = {
    id: 's',
    lengthFrames: 0,
    entities,
    startState: {
      transforms: { ann, chair: { position: [0, 0, 0], yawDeg: 0 }, pack: { position: [0, 1, 0], yawDeg: 0 } },
      propStates: {},
      attachments: { pack: { entityId: 'ann', point: 'back' } },
    },
    tracks: {},
  }
  return resolveScene(
    operations.reduce((s: SceneIntent, o) => applyOperation(s, o), base),
    shapes,
    24,
  )
}
const found = (scene: ReturnType<typeof sceneOf>['scene']): string[] =>
  checkPhysics({ fps: 24, scene, shapes, room: null, world: REAL_WORLD, waivers: [] }).problems.map((p) => `${p.entityId} ${p.detail}`)
const sit: IntentOperation = { op: 'play_clip', id: 'sit', entityId: 'ann', clip: 'sit', on: { entityId: 'chair', point: 'seat' }, startFrame: 0 }

describe('sitting down and getting up', () => {
  it.each([
    ['in front', [0, 0, 1.2], 180],
    ['the side', [1.2, 0, 0], -90],
    ['behind', [0, 0, -1.2], 0],
  ] as [string, Vec3, number][])('is worked out whole from %s: round the chair, back turned to it, then down onto it', (_, position, yawDeg) => {
    const { scene, spans } = sceneOf({ position, yawDeg }, [
      sit,
      { op: 'play_clip', id: 'rise', entityId: 'ann', clip: 'stand', on: { entityId: 'chair', point: 'seat' }, after: { id: 'sit', delayFrames: 12 } },
    ])
    const seated = evaluateFrame(scene, spans.sit!.endFrame).ann!
    expect([seated.position[0], seated.position[2]]).toEqual([0, 0])
    expect(seated.yawDeg % 360).toBeCloseTo(0, 3)
    const up = evaluateFrame(scene, scene.lengthFrames - 1).ann!
    expect(up.position[2]).toBeCloseTo(0.43, 2)
    expect(found(scene)).toEqual([])
  })

  it('takes what is worn on the back down with the body', () => {
    const { scene, spans } = sceneOf({ position: [0, 0, 1.2], yawDeg: 180 }, [sit])
    const pack = (f: number): number => poses(evaluateFrame(scene, f), shapes, 9.81).pack!.position.y
    expect(pack(0) - pack(spans.sit!.endFrame - 1)).toBeCloseTo(1.75 - 1.28, 2)
  })

  it('leaves a way onto the seat written by hand as it is, and reports one that comes from beside it', () => {
    const { scene } = sceneOf({ position: [0.6, 0, 0], yawDeg: 0 }, [
      sit,
      {
        op: 'move',
        entityId: 'ann',
        keys: [
          { frame: 0, position: [0.6, 0, 0], yawDeg: 0 },
          { frame: 24, position: [0, 0, 0], yawDeg: 0 },
        ],
      },
    ])
    expect(evaluateFrame(scene, 0).ann!.position[0]).toBe(0.6)
    expect(found(scene)).toContain('ann fromAside')
  })
})

describe('a thing moved by someone', () => {
  const pull = (by?: { entityId: string; hands: ('hand_l' | 'hand_r')[]; point: string }): IntentOperation => ({
    op: 'go',
    id: 'pull',
    entityId: 'chair',
    path: [
      [0, 0, 0],
      [0, 0, -0.3],
    ],
    startFrame: 24,
    ...(by ? { by } : {}),
  })
  it('has their hand on it from the first frame it moves to the last', () => {
    const { scene, spans } = sceneOf({ position: [0, 0, -0.9], yawDeg: 0 }, [pull({ entityId: 'ann', hands: ['hand_l', 'hand_r'], point: 'backrest' })])
    const hands = scene.tracks.ann!.filter((o) => o.op === 'reach')
    expect(hands).toHaveLength(2)
    expect(hands[0]).toMatchObject({ startFrame: 12, onFrame: 24, target: { entityId: 'chair', point: 'backrest' } })
    expect(hands[0]!.startFrame + hands[0]!.frames).toBe(spans.pull!.endFrame)
    expect(found(scene)).not.toContain('chair speedsUp')
  })
  it('is reported when nobody moves it', () => {
    expect(found(sceneOf({ position: [0, 0, -0.9], yawDeg: 0 }, [pull()]).scene)).toContain('chair speedsUp')
  })
  it('is not moved by a thing, nor from a point it does not have', () => {
    expect(() => sceneOf({ position: [0, 0, -0.9], yawDeg: 0 }, [pull({ entityId: 'pack', hands: ['hand_r'], point: 'backrest' })])).toThrow(
      /moved by a character/,
    )
    expect(() => sceneOf({ position: [0, 0, -0.9], yawDeg: 0 }, [pull({ entityId: 'ann', hands: ['hand_r'], point: 'handle' })])).toThrow(/no attach point/)
  })
})
