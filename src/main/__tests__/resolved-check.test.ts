import { describe, expect, it } from 'vitest'
import { applyOperation, type IntentOperation, type SceneIntent, type Vec3 } from '../../shared/operations.js'
import type { Shape, Shapes } from '../../shared/prefab.js'
import { receivingSample } from '../../shared/samples/film.js'
import { resolveBundle } from '../../shared/scene-file.js'
import { resolveScene } from '../../shared/timing.js'
import { evaluateFrame } from '../../shared/evaluate.js'
import { REAL_WORLD } from '../../shared/world.js'
import { checkPhysics } from '../physics-check.js'

// Actions written with paces, worked out and then checked: what the app writes itself must keep to the rules.
const FPS = 24
const PERSON: Shape = { size: [0.45, 1.7, 0.3], attachPoints: {}, clipSpeeds: { walk: [0.5, 2.1], run: [2.1, 12.5] } }
const ROOM = { min: [-60, 0, -60] as Vec3, max: [60, 20, 60] as Vec3, openings: [] }

function run(things: Record<string, { shape: Shape; at: Vec3; kind?: 'character' | 'prop' }>, ops: IntentOperation[]) {
  const base: SceneIntent = {
    id: 's',
    lengthFrames: 0,
    entities: Object.fromEntries(Object.entries(things).map(([id, t]) => [id, { kind: t.kind ?? 'character', clips: Object.keys(t.shape.clipSpeeds ?? {}), attachPoints: [], states: [] }])),
    startState: { transforms: Object.fromEntries(Object.entries(things).map(([id, t]) => [id, { position: t.at, yawDeg: 0 }])), propStates: {}, attachments: {} },
    tracks: {},
  }
  const shapes: Shapes = Object.fromEntries(Object.entries(things).map(([id, t]) => [id, t.shape]))
  const resolved = resolveScene(ops.reduce((s, o) => applyOperation(s, o), base), shapes, FPS)
  const problems = checkPhysics({ fps: FPS, scene: resolved.scene, shapes, room: ROOM, world: REAL_WORLD, waivers: [] }).problems
  return { resolved, details: problems.map((p) => `${p.entityId} ${p.detail}`) }
}
const ann = { ann: { shape: PERSON, at: [0, 0, 0] as Vec3 } }
const walk = (path: Vec3[], extra: Partial<Extract<IntentOperation, { op: 'go' }>> = {}): IntentOperation => ({ op: 'go', id: 'g', entityId: 'ann', path, startFrame: 24, ...extra })

describe('what is worked out keeps to the rules it is checked by', () => {
  it.each(['slow', 'normal', 'brisk', 'jog', 'run', 'sprint'])('lets a person %s from standing to standing', (pace) => {
    expect(run(ann, [walk([[0, 0, 0], [0, 0, 30]], { pace })]).details).toEqual([])
  })

  it('lets a dog gallop, a car drive and a bird fly along their paths', () => {
    const dog: Shape = { size: [0.3, 0.6, 0.9], attachPoints: {}, body: 'box', mover: 'quadruped' }
    expect(run({ dog: { shape: dog, at: [0, 0, 0] } }, [{ op: 'go', id: 'g', entityId: 'dog', path: [[0, 0, 0], [0, 0, 40]], pace: 'gallop', startFrame: 0 }]).details).toEqual([])
    const car: Shape = { size: [1.8, 1.5, 4.5], attachPoints: {}, mover: 'vehicle' }
    expect(run({ car: { shape: car, at: [5, 0, -40], kind: 'prop' } }, [{ op: 'go', id: 'g', entityId: 'car', path: [[5, 0, -40], [5, 0, 40]], startFrame: 0 }]).details).toEqual([])
    const bird: Shape = { size: [0.3, 0.2, 0.3], attachPoints: {}, mover: 'bird' }
    expect(run({ bird: { shape: bird, at: [0, 3, -40], kind: 'prop' } }, [{ op: 'go', id: 'g', entityId: 'bird', path: [[0, 3, -40], [0, 3, 40]], startFrame: 0 }]).details).toEqual([])
  })

  it('reports a walk squeezed into too short a time for its clip', () => {
    const walker = { ann: { shape: { ...PERSON, clipSpeeds: { walk: [0.5, 2.1] as [number, number] } }, at: [0, 0, 0] as Vec3 } }
    expect(run(walker, [walk([[0, 0, 0], [0, 0, 3]], { frames: 24 })]).details).toContain('ann clipPace')
  })

  it('walks a path with a point written twice as if it were written once', () => {
    const once = run(ann, [walk([[0, 0, 0], [0, 0, 1], [1, 0, 1]])])
    const twice = run(ann, [walk([[0, 0, 0], [0, 0, 1], [0, 0, 1], [1, 0, 1]])])
    expect(twice.details).toEqual([])
    expect(twice.resolved.spans.g).toEqual(once.resolved.spans.g)
  })

  it('turns a person on the spot no faster than 67 degrees a second', () => {
    const { resolved } = run(ann, [{ op: 'go', id: 'g', entityId: 'ann', yawDeg: 180, startFrame: 0 }])
    const keys = (resolved.scene.tracks.ann!.find((o) => o.op === 'move') as { keys: { yawDeg: number }[] }).keys
    expect(Math.max(...keys.slice(1).map((k, i) => Math.abs(k.yawDeg - keys[i]!.yawDeg) * FPS))).toBeLessThanOrEqual(67.5)
  })

  it('reports a walking clip played on someone who stands still', () => {
    expect(run(ann, [{ op: 'play_clip', id: 'w', entityId: 'ann', clip: 'walk', startFrame: 24, frames: 36 }]).details).toContain('ann clipPace')
  })

  it('lets a person walk slowly up stairs', () => {
    const flight = Object.fromEntries(Array.from({ length: 8 }, (_, i): [string, { shape: Shape; at: Vec3; kind: 'prop' }] => [`s${i + 1}`, { shape: { size: [1.2, (i + 1) * 0.18, 0.28] as Vec3, attachPoints: {} }, at: [0, 0, i * 0.28 + 0.14], kind: 'prop' }]))
    const landing = { landing: { shape: { size: [1.2, 8 * 0.18, 2] as Vec3, attachPoints: {} }, at: [0, 0, 8 * 0.28 + 1] as Vec3, kind: 'prop' as const } }
    const up = run({ ann: { shape: PERSON, at: [0, 0, -0.8] }, ...flight, ...landing }, [{ op: 'go', id: 'g', entityId: 'ann', path: [[0, 0, -0.8], [0, 0, -0.1], [0, 1.44, 2.3], [0, 1.44, 3]], pace: 'slow', startFrame: 0 }])
    expect(up.details).toEqual([])
  })

  it('starts a walk where the mover is, so a path dragged before it leaves no jump', () => {
    const b = receivingSample()
    const enter = b.written.scene.tracks.tao!.find((o) => o.id === 'taoEnter')! as Extract<IntentOperation, { op: 'go' }>
    const moved = { ...enter, path: [...enter.path!.slice(0, -1), [0.2, 0, 1.3]] as Vec3[] }
    const r = resolveBundle({ ...b, written: { ...b.written, scene: applyOperation(b.written.scene, moved) } })
    const s = r.spans.taoLeave!.startFrame
    const step = (f: number): number => Math.hypot(...([0, 1, 2] as const).map((i) => evaluateFrame(r.scene, f + 1).tao!.position[i] - evaluateFrame(r.scene, f).tao!.position[i]) as [number, number, number])
    expect(step(s - 1) * FPS).toBeLessThan(2)
    expect(step(s) * FPS).toBeLessThan(2)
  })
})

describe('working out many actions', () => {
  it('works out 240 actions that follow each other in well under a second', () => {
    const ops: IntentOperation[] = Array.from({ length: 240 }, (_, i): IntentOperation => {
      const start = i === 0 ? { startFrame: 0 } : { after: { id: `g${i - 1}` } }
      return i % 2 === 0 ? { op: 'go', id: `g${i}`, entityId: 'ann', path: [[0, 0, i % 4 === 0 ? 0 : 2], [0, 0, i % 4 === 0 ? 2 : 0]], ...start } : { op: 'go', id: `g${i}`, entityId: 'ann', yawDeg: i % 4 === 1 ? 180 : 0, ...start }
    })
    const base: SceneIntent = { id: 's', lengthFrames: 0, entities: { ann: { kind: 'character', clips: ['walk'], attachPoints: [], states: [] } }, startState: { transforms: { ann: { position: [0, 0, 0], yawDeg: 0 } }, propStates: {}, attachments: {} }, tracks: {} }
    const scene = ops.reduce((s, o) => applyOperation(s, o), base)
    const t0 = performance.now()
    resolveScene(scene, { ann: PERSON }, FPS)
    expect(performance.now() - t0).toBeLessThan(150)
  })

  it('refuses an action written to last more than an hour', () => {
    expect(() => run(ann, [{ op: 'play_clip', id: 'w', entityId: 'ann', clip: 'walk', startFrame: 0, frames: 24 * 3600 + 1 }])).toThrow()
  })
})
