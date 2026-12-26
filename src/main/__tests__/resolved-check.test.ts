import { describe, expect, it } from 'vitest'
import { applyOperation, type IntentOperation, type SceneIntent, type Vec3 } from '../../shared/operations.js'
import type { Shape, Shapes } from '../../shared/prefab.js'
import { receivingSample } from '../../shared/samples/film.js'
import { resolveBundle } from '../../shared/scene-file.js'
import { resolveScene } from '../../shared/timing.js'
import { evaluateFrame } from '../../shared/evaluate.js'
import { REAL_WORLD, type World } from '../../shared/world.js'
import { checkPhysics } from '../physics-check.js'

// Actions written with paces, worked out and then checked: what the app writes itself must keep to the rules.
const FPS = 24
const PERSON: Shape = { size: [0.45, 1.7, 0.3], attachPoints: {}, clipSpeeds: { walk: [0.5, 2.1], run: [2.1, 12.5] } }
const ROOM = { min: [-60, 0, -60] as Vec3, max: [60, 20, 60] as Vec3, openings: [] }

function run(things: Record<string, { shape: Shape; at: Vec3; kind?: 'character' | 'prop' }>, ops: IntentOperation[], world: World = REAL_WORLD) {
  const base: SceneIntent = {
    id: 's',
    lengthFrames: 0,
    entities: Object.fromEntries(
      Object.entries(things).map(([id, t]) => [
        id,
        {
          kind: t.kind ?? 'character',
          clips: [...Object.keys(t.shape.clipSpeeds ?? {}), ...Object.keys(t.shape.clipSeconds ?? {})],
          attachPoints: [],
          states: [],
        },
      ]),
    ),
    startState: {
      transforms: Object.fromEntries(Object.entries(things).map(([id, t]) => [id, { position: t.at, yawDeg: 0 }])),
      propStates: {},
      attachments: {},
    },
    tracks: {},
  }
  const shapes: Shapes = Object.fromEntries(Object.entries(things).map(([id, t]) => [id, t.shape]))
  const resolved = resolveScene(
    ops.reduce((s, o) => applyOperation(s, o), base),
    shapes,
    FPS,
    world,
  )
  const problems = checkPhysics({ fps: FPS, scene: resolved.scene, shapes, room: ROOM, world, waivers: [] }).problems
  return { resolved, details: problems.map((p) => `${p.entityId} ${p.detail}`) }
}
const ann = { ann: { shape: PERSON, at: [0, 0, 0] as Vec3 } }
const walk = (path: Vec3[], extra: Partial<Extract<IntentOperation, { op: 'go' }>> = {}): IntentOperation => ({
  op: 'go',
  id: 'g',
  entityId: 'ann',
  path,
  startFrame: 24,
  ...extra,
})

describe('what is worked out keeps to the rules it is checked by', () => {
  it.each(['slow', 'normal', 'brisk', 'jog', 'run', 'sprint'])('lets a person %s from standing to standing', (pace) => {
    expect(
      run(ann, [
        walk(
          [
            [0, 0, 0],
            [0, 0, 30],
          ],
          { pace },
        ),
      ]).details,
    ).toEqual([])
  })

  it('lets a dog gallop, a car drive and a bird fly along their paths', () => {
    const dog: Shape = { size: [0.3, 0.6, 0.9], attachPoints: {}, body: 'box', mover: 'quadruped' }
    expect(
      run({ dog: { shape: dog, at: [0, 0, 0] } }, [
        {
          op: 'go',
          id: 'g',
          entityId: 'dog',
          path: [
            [0, 0, 0],
            [0, 0, 40],
          ],
          pace: 'gallop',
          startFrame: 0,
        },
      ]).details,
    ).toEqual([])
    const car: Shape = { size: [1.8, 1.5, 4.5], attachPoints: {}, mover: 'vehicle' }
    expect(
      run({ car: { shape: car, at: [5, 0, -40], kind: 'prop' } }, [
        {
          op: 'go',
          id: 'g',
          entityId: 'car',
          path: [
            [5, 0, -40],
            [5, 0, 40],
          ],
          startFrame: 0,
        },
      ]).details,
    ).toEqual([])
    const bird: Shape = { size: [0.3, 0.2, 0.3], attachPoints: {}, mover: 'bird' }
    expect(
      run({ bird: { shape: bird, at: [0, 3, -40], kind: 'prop' } }, [
        {
          op: 'go',
          id: 'g',
          entityId: 'bird',
          path: [
            [0, 3, -40],
            [0, 3, 40],
          ],
          startFrame: 0,
        },
      ]).details,
    ).toEqual([])
  })

  it('reports a walk squeezed into too short a time for its clip', () => {
    const walker = { ann: { shape: { ...PERSON, clipSpeeds: { walk: [0.5, 2.1] as [number, number] } }, at: [0, 0, 0] as Vec3 } }
    expect(
      run(walker, [
        walk(
          [
            [0, 0, 0],
            [0, 0, 3],
          ],
          { frames: 24 },
        ),
      ]).details,
    ).toContain('ann clipPace')
  })

  it('walks a path with a point written twice as if it were written once', () => {
    const once = run(ann, [
      walk([
        [0, 0, 0],
        [0, 0, 1],
        [1, 0, 1],
      ]),
    ])
    const twice = run(ann, [
      walk([
        [0, 0, 0],
        [0, 0, 1],
        [0, 0, 1],
        [1, 0, 1],
      ]),
    ])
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
    const flight = Object.fromEntries(
      Array.from({ length: 8 }, (_, i): [string, { shape: Shape; at: Vec3; kind: 'prop' }] => [
        `s${i + 1}`,
        { shape: { size: [1.2, (i + 1) * 0.18, 0.28] as Vec3, attachPoints: {} }, at: [0, 0, i * 0.28 + 0.14], kind: 'prop' },
      ]),
    )
    const landing = { landing: { shape: { size: [1.2, 8 * 0.18, 2] as Vec3, attachPoints: {} }, at: [0, 0, 8 * 0.28 + 1] as Vec3, kind: 'prop' as const } }
    const up = run({ ann: { shape: PERSON, at: [0, 0, -0.8] }, ...flight, ...landing }, [
      {
        op: 'go',
        id: 'g',
        entityId: 'ann',
        path: [
          [0, 0, -0.8],
          [0, 0, -0.1],
          [0, 1.44, 2.3],
          [0, 1.44, 3],
        ],
        pace: 'slow',
        startFrame: 0,
      },
    ])
    expect(up.details).toEqual([])
  })

  it('starts a walk where the mover is, so a path dragged before it leaves no jump', () => {
    const b = receivingSample()
    const enter = b.written.scene.tracks.tao!.find((o) => o.id === 'taoEnter')! as Extract<IntentOperation, { op: 'go' }>
    const moved = { ...enter, path: [...enter.path!.slice(0, -1), [0.2, 0, 1.3]] as Vec3[] }
    const r = resolveBundle({ ...b, written: { ...b.written, scene: applyOperation(b.written.scene, moved) } })
    const s = r.spans.taoLeave!.startFrame
    const step = (f: number): number =>
      Math.hypot(
        ...(([0, 1, 2] as const).map((i) => evaluateFrame(r.scene, f + 1).tao!.position[i] - evaluateFrame(r.scene, f).tao!.position[i]) as [
          number,
          number,
          number,
        ]),
      )
    expect(step(s - 1) * FPS).toBeLessThan(2)
    expect(step(s) * FPS).toBeLessThan(2)
  })
})

describe('working out actions that wait on each other', () => {
  it('lets two people each wait for the other to arrive without calling it a loop', () => {
    const two = { ann: { shape: PERSON, at: [0, 0, 0] as Vec3 }, bob: { shape: { ...PERSON, clipSeconds: { sit: 1 } }, at: [0, 0, 5] as Vec3 } }
    const { resolved, details } = run(two, [
      {
        op: 'go',
        id: 'annWalk',
        entityId: 'ann',
        path: [
          [0, 0, 0],
          [3, 0, 0],
        ],
        startFrame: 0,
      },
      {
        op: 'go',
        id: 'bobWalk',
        entityId: 'bob',
        path: [
          [0, 0, 5],
          [5, 0, 5],
        ],
        startFrame: 0,
      },
      { op: 'go', id: 'annTurn', entityId: 'ann', yawDeg: 180, after: { id: 'bobWalk' } },
      { op: 'play_clip', id: 'bobSit', entityId: 'bob', clip: 'sit', after: { id: 'annWalk' } },
    ])
    expect(details).toEqual([])
    expect(resolved.spans.annTurn!.startFrame).toBe(resolved.spans.bobWalk!.endFrame)
    expect(resolved.spans.bobSit!.startFrame).toBe(resolved.spans.annWalk!.endFrame)
  })

  it('still refuses actions that start on each other', () => {
    const tracks = {
      ann: [
        { op: 'go', id: 'a', entityId: 'ann', yawDeg: 90, after: { id: 'b' } },
        { op: 'go', id: 'b', entityId: 'ann', yawDeg: 0, after: { id: 'a' } },
      ] as IntentOperation[],
    }
    const scene: SceneIntent = {
      id: 's',
      lengthFrames: 0,
      entities: { ann: { kind: 'character', clips: [], attachPoints: [], states: [] } },
      startState: { transforms: { ann: { position: [0, 0, 0], yawDeg: 0 } }, propStates: {}, attachments: {} },
      tracks,
    }
    expect(() => resolveScene(scene, { ann: PERSON }, FPS)).toThrow(/loop at a/)
  })

  it('treats a walk to where the mover already is as standing still for a frame', () => {
    const { resolved, details } = run(ann, [
      {
        op: 'go',
        id: 'w',
        entityId: 'ann',
        path: [
          [0, 0, 0],
          [3, 0, 0],
        ],
        startFrame: 0,
      },
      {
        op: 'go',
        id: 'w2',
        entityId: 'ann',
        path: [
          [0, 0, 0],
          [3, 0, 0],
        ],
        after: { id: 'w' },
      },
      {
        op: 'go',
        id: 'here',
        entityId: 'ann',
        path: [
          [3, 0, 0],
          [3, 0, 0],
        ],
        after: { id: 'w2' },
      },
    ])
    expect(details).toEqual([])
    for (const id of ['w2', 'here']) expect(resolved.spans[id]!.endFrame - resolved.spans[id]!.startFrame).toBe(1)
    const keys = resolved.scene.tracks.ann!.filter((o) => o.op === 'move').flatMap((o) => (o as { keys: { frame: number; position: Vec3 }[] }).keys)
    expect(keys.filter((k) => k.frame >= resolved.spans.w2!.startFrame).every((k) => k.position[0] === 3)).toBe(true)
  })
})

describe('walks worked out from slow paces and low limits', () => {
  it.each<[string, Shape, World]>([
    ["a prefab's own slow pace", { ...PERSON, paces: { normal: 0.7 } }, REAL_WORLD],
    ["a prefab's own very slow pace", { ...PERSON, paces: { normal: 0.6 } }, REAL_WORLD],
    ['a low acceleration limit of its own', { ...PERSON, limits: { maxAcceleration: 1 } }, REAL_WORLD],
    ['short start and stop times', PERSON, { ...REAL_WORLD, speeds: { ...REAL_WORLD.speeds, startSeconds: 0.05, stopSeconds: 0.05 } }],
    ["the project's low acceleration limit", PERSON, { ...REAL_WORLD, maxAcceleration: 2 }],
  ])('keep to the clip and acceleration checks with %s', (_, shape, world) => {
    expect(
      run(
        { ann: { shape, at: [0, 0, 0] } },
        [
          walk([
            [0, 0, 0],
            [0, 0, 10],
          ]),
        ],
        world,
      ).details,
    ).toEqual([])
  })

  it.each([3, 2])('lets a vehicle whose own acceleration limit is %d drive within it', (limit) => {
    const truck: Shape = { size: [2.5, 3, 8], attachPoints: {}, mover: 'vehicle', limits: { maxAcceleration: limit } }
    expect(
      run({ car: { shape: truck, at: [5, 0, -40], kind: 'prop' } }, [
        {
          op: 'go',
          id: 'g',
          entityId: 'car',
          path: [
            [5, 0, -40],
            [5, 0, 40],
          ],
          startFrame: 0,
        },
      ]).details,
    ).toEqual([])
  })

  it.each<Vec3[]>([
    [
      [0, 3, -20],
      [0, 3, 0],
      [0, 0.8, 1.5],
    ],
    [
      [0, 3, -20],
      [0, 3, 0],
      [0, 1, 0.5],
    ],
    [
      [0, 6, -20],
      [0, 6, 0],
      [0, 1, 1],
      [0, 1, 20],
    ],
  ])('lets a bird come down along %j without a sudden change', (...path) => {
    const bird: Shape = { size: [0.3, 0.2, 0.3], attachPoints: {}, mover: 'bird' }
    expect(run({ bird: { shape: bird, at: path[0]!, kind: 'prop' } }, [{ op: 'go', id: 'g', entityId: 'bird', path, startFrame: 0 }]).details).toEqual([])
  })
})

describe('working out many actions', () => {
  // Tried again when the machine was busy with something else.
  it('works out 240 actions that follow each other in well under a second', { retry: 3 }, () => {
    const ops: IntentOperation[] = Array.from({ length: 240 }, (_, i): IntentOperation => {
      const start = i === 0 ? { startFrame: 0 } : { after: { id: `g${i - 1}` } }
      return i % 2 === 0
        ? {
            op: 'go',
            id: `g${i}`,
            entityId: 'ann',
            path: [
              [0, 0, i % 4 === 0 ? 0 : 2],
              [0, 0, i % 4 === 0 ? 2 : 0],
            ],
            ...start,
          }
        : { op: 'go', id: `g${i}`, entityId: 'ann', yawDeg: i % 4 === 1 ? 180 : 0, ...start }
    })
    const base: SceneIntent = {
      id: 's',
      lengthFrames: 0,
      entities: { ann: { kind: 'character', clips: ['walk'], attachPoints: [], states: [] } },
      startState: { transforms: { ann: { position: [0, 0, 0], yawDeg: 0 } }, propStates: {}, attachments: {} },
      tracks: {},
    }
    const scene = ops.reduce((s, o) => applyOperation(s, o), base)
    const t0 = performance.now()
    resolveScene(scene, { ann: PERSON }, FPS)
    expect(performance.now() - t0).toBeLessThan(150)
  })

  it('refuses an action written to last more than an hour', () => {
    expect(() => run(ann, [{ op: 'play_clip', id: 'w', entityId: 'ann', clip: 'walk', startFrame: 0, frames: 24 * 3600 + 1 }])).toThrow()
  })
})

describe("the project's default speeds", () => {
  const speeds = REAL_WORLD.speeds
  const span = (things: Parameters<typeof run>[0], op: IntentOperation, own = speeds): number => {
    const base: SceneIntent = {
      id: 's',
      lengthFrames: 0,
      entities: Object.fromEntries(Object.entries(things).map(([id, t]) => [id, { kind: 'character' as const, clips: [], attachPoints: [], states: [] }])),
      startState: {
        transforms: Object.fromEntries(Object.entries(things).map(([id, t]) => [id, { position: t.at, yawDeg: 0 }])),
        propStates: {},
        attachments: {},
      },
      tracks: {},
    }
    const shapes: Shapes = Object.fromEntries(Object.entries(things).map(([id, t]) => [id, t.shape]))
    const s = resolveScene(applyOperation(base, op), shapes, FPS, { ...REAL_WORLD, speeds: own }).spans.g!
    return s.endFrame - s.startFrame
  }

  it('work out a walk at the pace the project sets', () => {
    const normal = span(
      ann,
      walk([
        [0, 0, 0],
        [0, 0, 20],
      ]),
    )
    const quicker = span(
      ann,
      walk([
        [0, 0, 0],
        [0, 0, 20],
      ]),
      { ...speeds, paces: { ...speeds.paces, person: { ...speeds.paces.person, normal: 2.7 } } },
    )
    expect(quicker).toBeLessThan(normal * 0.6)
  })

  it('work out a turn and a door swing at the speeds the project sets', () => {
    const turn = { op: 'go' as const, id: 'g', entityId: 'ann', yawDeg: 180, startFrame: 0 }
    expect(span(ann, turn, { ...speeds, turnSpeed: 134 })).toBeCloseTo(span(ann, turn) / 2, -1)
    const door = { door: { shape: { size: [0.9, 2, 0.05] as Vec3, attachPoints: {}, mover: 'object' as const }, at: [0, 0, 0] as Vec3 } }
    const swing = { op: 'go' as const, id: 'g', entityId: 'door', yawDeg: 90, startFrame: 0 }
    expect(span(door, swing)).toBe(60)
    expect(span(door, swing, { ...speeds, swingSpeed: 90 })).toBe(24)
  })

  it('take longer to start and stop when the project sets longer times', () => {
    expect(
      span(
        ann,
        walk([
          [0, 0, 0],
          [0, 0, 20],
        ]),
        { ...speeds, startSeconds: 1.5, stopSeconds: 3 },
      ),
    ).toBeGreaterThan(
      span(
        ann,
        walk([
          [0, 0, 0],
          [0, 0, 20],
        ]),
      ),
    )
  })

  it("leave a prefab's own pace as the prefab sets it", () => {
    const own = { ann: { shape: { ...PERSON, paces: { normal: 1.35 } }, at: [0, 0, 0] as Vec3 } }
    expect(
      span(
        own,
        walk([
          [0, 0, 0],
          [0, 0, 20],
        ]),
        { ...speeds, paces: { ...speeds.paces, person: { ...speeds.paces.person, normal: 2.7 } } },
      ),
    ).toBe(
      span(
        ann,
        walk([
          [0, 0, 0],
          [0, 0, 20],
        ]),
      ),
    )
  })

  it('reach the scene through the project world', () => {
    const b = receivingSample()
    const quick = resolveBundle({
      ...b,
      world: {
        ...b.world,
        speeds: {
          ...speeds,
          paces: { ...speeds.paces, person: Object.fromEntries(Object.entries(speeds.paces.person).map(([k, v]) => [k, v * 2])) as typeof speeds.paces.person },
        },
      },
    })
    expect(quick.scene.lengthFrames).toBeLessThan(b.scene.lengthFrames)
  })
})
