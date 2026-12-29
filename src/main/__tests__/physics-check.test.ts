import { describe, expect, it } from 'vitest'
import { applyOperation, type Operation, type SceneData, type Vec3 } from '../../shared/operations.js'
import type { PhysicsProblem, Waiver } from '../../shared/physics.js'
import type { Shape } from '../../shared/prefab.js'
import type { RoomBounds } from '../../shared/room.js'
import { receivingSample, visitorSample } from '../../shared/samples/film.js'
import { prototypeScene } from '../../shared/samples/prototype.js'
import { readingSample } from '../../shared/samples/reading.js'
import { REAL_WORLD, type World } from '../../shared/world.js'
import { checkPhysics } from '../physics-check.js'

const FPS = 24
const ROOM: RoomBounds = { min: [-5, 0, -5], max: [5, 4, 5], openings: [] }
const hands = {
  hand_r: { position: [-0.25, 0.9, 0.2] as Vec3, rotationDeg: [0, 0, 0] as Vec3 },
  hand_l: { position: [0.25, 0.9, 0.2] as Vec3, rotationDeg: [0, 0, 0] as Vec3 },
}
const PERSON: Shape = { size: [0.45, 1.7, 0.3], attachPoints: hands, clipSpeeds: { walk: [0.5, 2.1] }, clipHeights: { sit: 1.2 } }
const CUP: Shape = { size: [0.1, 0.1, 0.1], attachPoints: {} }
const TABLE: Shape = { size: [1, 0.8, 1], attachPoints: { top: { position: [0, 0.8, 0], rotationDeg: [0, 0, 0] } } }

interface Placed {
  shape: Shape
  at: Vec3
  yawDeg?: number
  on?: { entityId: string; point: string }
  states?: string[]
}

const person = (at: Vec3, shape: Partial<Shape> = {}): Placed => ({ shape: { ...PERSON, ...shape }, at })

function sceneOf(placed: Record<string, Placed>, frames: number): SceneData {
  return {
    id: 's',
    lengthFrames: frames,
    entities: Object.fromEntries(
      Object.entries(placed).map(([id, p]) => [
        id,
        {
          kind: p.shape.clipSpeeds ? 'character' : 'prop',
          clips: p.shape.clipSpeeds ? ['walk', 'sit', 'stand'] : [],
          attachPoints: Object.keys(p.shape.attachPoints),
          states: p.states ?? [],
        },
      ]),
    ),
    startState: {
      transforms: Object.fromEntries(Object.entries(placed).map(([id, p]) => [id, { position: p.at, yawDeg: p.yawDeg ?? 0 }])),
      propStates: {},
      attachments: Object.fromEntries(Object.entries(placed).flatMap(([id, p]) => (p.on ? [[id, p.on]] : []))),
    },
    tracks: {},
  }
}

// Where a move says nothing of it, a person faces the way they go and a thing does not turn.
function facingTheirWay(o: Operation, person: boolean): Operation {
  if (o.op !== 'move') return o
  let yaw = 0
  return {
    ...o,
    keys: o.keys.map((k, i) => {
      const [a, b] = [o.keys[i]!, o.keys[i + 1] ?? k].map((x) => x.position) as [Vec3, Vec3]
      if (person && Math.hypot(b[0] - a[0], b[2] - a[2]) > 0.01) yaw = (Math.atan2(b[0] - a[0], b[2] - a[2]) * 180) / Math.PI
      return Number.isNaN(k.yawDeg) ? { ...k, yawDeg: yaw } : k
    }),
  }
}

function check(
  placed: Record<string, Placed>,
  operations: Operation[] = [],
  options: { world?: Partial<World>; waivers?: Waiver[]; room?: RoomBounds; frames?: number; cuts?: number[] } = {},
) {
  const facing = operations.map((o) => facingTheirWay(o, !!placed[o.entityId]?.shape.clipSpeeds))
  // Whoever says nothing of it stands turned the way they first go.
  const firstYaw = (id: string): number | undefined => facing.flatMap((o) => (o.op === 'move' && o.entityId === id ? [o.keys[0]!.yawDeg] : []))[0]
  const turned = Object.fromEntries(Object.entries(placed).map(([id, p]) => [id, p.shape.clipSpeeds ? { ...p, yawDeg: p.yawDeg ?? firstYaw(id) } : p]))
  const base = sceneOf(turned as Record<string, Placed>, options.frames ?? 120)
  return checkPhysics({
    fps: FPS,
    scene: facing.reduce(applyOperation, base),
    shapes: Object.fromEntries(Object.entries(placed).map(([id, p]) => [id, p.shape])),
    room: options.room ?? ROOM,
    world: { ...REAL_WORLD, ...options.world },
    waivers: options.waivers ?? [],
    cut: { id: 'cut', shots: [0, ...(options.cuts ?? [])].map((startFrame, i) => ({ shotId: `s${i}`, cameraId: 'cam', startFrame })) },
  })
}

const details = (r: { problems: PhysicsProblem[] }): string[] => r.problems.map((p) => `${p.entityId} ${p.detail}`)
const move = (entityId: string, ...keys: [number, Vec3, number?][]): Operation => ({
  op: 'move',
  entityId,
  keys: keys.map(([frame, position, yawDeg]) => ({ frame, position, yawDeg: yawDeg ?? NaN })),
})
// A path sampled the way the fix text asks for: a key every 0.2 s (5 frames), the last one on the last frame.
function keyed(entityId: string, from: number, to: number, at: (seconds: number) => Vec3): Operation {
  const frames = [...Array.from({ length: Math.ceil((to - from) / 5) }, (_, i) => from + i * 5), to]
  return move(entityId, ...frames.map((f): [number, Vec3] => [f, at((f - from) / FPS)]))
}
// Lets go of something at a height; it lands on the floor.
const fall = (entityId: string, from: number, at: Vec3, g = 9.81, floor = 0): Operation => {
  const landing = from + Math.round(Math.sqrt((2 * Math.abs(at[1] - floor)) / Math.abs(g)) * FPS)
  return keyed(entityId, from, landing, (t) => [at[0], from + t * FPS >= landing ? floor : at[1] - (g * t * t) / 2, at[2]])
}

describe('a scene that keeps to the rules', () => {
  it('reports nothing for people standing and things at rest', () => {
    expect(check({ ann: person([0, 0, 0]), table: { shape: TABLE, at: [2, 0, 0] }, cup: { shape: CUP, at: [2, 0.8, 0] } })).toEqual({
      problems: [],
      staleWaivers: [],
    })
  })

  it.each([
    ['reading', readingSample],
    ['receiving', receivingSample],
    ['visitor', visitorSample],
  ])('reports nothing for the %s sample', (_name, make) => {
    const s = make()
    expect(s.waivers).toEqual([])
    expect(checkPhysics(s)).toEqual({ problems: [], staleWaivers: [] })
  })
})

describe('the reading scene as it was first built', () => {
  it('reports the door that opens by itself, the letter that opens at once and the walk into the chair', () => {
    const found = checkPhysics(prototypeScene()).problems.map((p) => `${p.entityId} ${p.detail} ${p.startFrame}-${p.endFrame}`)
    expect(found).toEqual(
      expect.arrayContaining([
        'door spinsUp 54-60',
        'letter nobody 120-120',
        'letter tooQuick 120-120',
        expect.stringMatching(/^lin overlapsThing/),
        'tao clipPace 7-225',
      ]),
    )
  })
})

describe('time left out at a cut', () => {
  // Walks up to a crate in the first shot and is beyond it as the second begins.
  const crate: Shape = { size: [1, 1, 1], attachPoints: {}, fixed: true }
  const past = (cuts: number[]) =>
    check(
      { ann: person([-3, 0, 0]), crate: { shape: crate, at: [0, 0, 0] } },
      [
        { op: 'play_clip', entityId: 'ann', clip: 'walk', startFrame: 0, frames: 47 },
        move('ann', [0, [-3, 0, 0]], [23, [-1.7, 0, 0]], [24, [1.2, 0, 0]], [46, [2.4, 0, 0]]),
      ],
      { cuts },
    )
  it('is no movement: nobody ran, turned at once or went through what lies between', () => {
    expect(details(past([24]))).toEqual([])
    expect(details(past([]))).toEqual(expect.arrayContaining(['ann tooFast', 'ann throughThing']))
    expect(details(past([30]))).toEqual(expect.arrayContaining(['ann tooFast', 'ann throughThing']))
  })
  it('does not excuse what goes on over the cut', () => {
    const run = [move('ann', [0, [-4, 0, 0]], [12, [2.4, 0, 0]])]
    expect(details(check({ ann: person([-4, 0, 0]) }, run, { cuts: [6], world: { maxAcceleration: 100 } }))).toEqual(['ann tooFast'])
    expect(details(check({ box: { shape: CUP, at: [0, 0, 0] } }, [move('box', [0, [0, 0, 0]], [24, [0, 0, 0]], [48, [1, 0, 0]])], { cuts: [24] }))).toEqual([
      'box speedsUp',
    ])
  })
})

describe('how fast people move', () => {
  it('reports a speed above the limit, with the speed, the limit and the frames', () => {
    const slow = check({ ann: person([-4, 0, 0]) }, [move('ann', [0, [-4, 0, 0]], [12, [2.24, 0, 0]])], { world: { maxAcceleration: 100 } })
    expect(slow.problems).toEqual([])
    const fast = check({ ann: person([-4, 0, 0]) }, [move('ann', [0, [-4, 0, 0]], [12, [2.26, 0, 0]])], { world: { maxAcceleration: 100 } })
    expect(fast.problems).toEqual([expect.objectContaining({ rule: 'speed', detail: 'tooFast', entityId: 'ann', startFrame: 0, endFrame: 12, limit: 12.5 })])
    expect(fast.problems[0]!.measured).toBeCloseTo(12.52, 2)
  })

  it('lets a creature have limits of its own', () => {
    const run = [move('ann', [0, [-4, 0, 0]], [12, [2.26, 0, 0]])]
    expect(details(check({ ann: person([-4, 0, 0], { limits: { maxSpeed: 20, maxAcceleration: 100 } }) }, run))).toEqual([])
  })

  it('reports a walk clip whose pace does not fit the distance, both ways', () => {
    const walk = (to: number) =>
      check({ ann: person([0, 0, 0]) }, [
        move('ann', [0, [0, 0, 0]], [48, [to, 0, 0]]),
        { op: 'play_clip', entityId: 'ann', clip: 'walk', startFrame: 0, frames: 48, loop: true },
      ])
    expect(details(walk(2))).toEqual([])
    // Over the first half second and the last 1.1 s the slowest pace asked rises from nothing and falls back to it.
    expect(walk(0.6).problems).toEqual([expect.objectContaining({ detail: 'clipPace', clip: 'walk', limitMin: 0.5, limit: 2.1, startFrame: 8, endFrame: 32 })])
    expect(details(walk(4.4))).toEqual(['ann clipPace'])
  })

  it('lets a walk start off from standing and slow down to a stop', () => {
    // Up to 1.35 m/s in 0.5 s, on at that pace for 1 s, then down to a stop in 1.1 s.
    const [up, down, v] = [1.35 / 0.5, 1.35 / 1.1, 1.35]
    const x = (t: number): number =>
      t < 0.5 ? (up * t * t) / 2 : t < 1.5 ? (up * 0.25) / 2 + v * (t - 0.5) : (up * 0.25) / 2 + v + v * (t - 1.5) - (down * (t - 1.5) ** 2) / 2
    const steps = [
      keyed('ann', 0, 62, (t) => [Math.round(x(t) * 1000) / 1000, 0, 0]),
      { op: 'play_clip' as const, entityId: 'ann', clip: 'walk', startFrame: 0, frames: 62, loop: true },
    ]
    expect(details(check({ ann: person([0, 0, 0]) }, steps))).toEqual([])
  })

  it('reports going from standing to a run at once, not to a walk', () => {
    const start = (metresPerSecond: number) =>
      check({ ann: person([-4, 0, 0]) }, [move('ann', [24, [-4, 0, 0]], [48, [-4 + metresPerSecond, 0, 0]], [72, [-4 + metresPerSecond * 2, 0, 0]])], {
        frames: 72,
      })
    expect(details(start(1.3))).toEqual([])
    expect(details(start(2.9))).toEqual([])
    expect(details(start(3.1))).toContain('ann sudden')
  })

  it('counts a person already moving when the scene begins as under way', () => {
    expect(details(check({ ann: person([-4, 0, 0]) }, [move('ann', [0, [-4, 0, 0]], [47, [4, 0, 0]])], { frames: 48 }))).toEqual([])
  })
})

describe('which way people face', () => {
  const at = (z: number): Vec3 => [0, 0, z]
  it("reports a turn faster than a person can make, by the project's limit", () => {
    const turn = (frames: number, world = {}) => check({ ann: person(at(0)) }, [move('ann', [24, at(0), 0], [24 + frames, at(0), 90])], { world })
    expect(turn(4).problems).toEqual([
      expect.objectContaining({ rule: 'speed', detail: 'turnsFast', entityId: 'ann', startFrame: 24, endFrame: 28, limit: 400 }),
    ])
    expect(turn(4).problems[0]!.measured).toBeCloseTo(540)
    expect(details(turn(6))).toEqual([])
    expect(details(turn(4, { maxTurnSpeed: 540 }))).toEqual([])
    // Facing another way from one frame to the next is the fastest turn of all.
    expect(details(turn(1))).toEqual(['ann turnsFast'])
  })

  it('reports a turn the long way round, however many keys it is written in', () => {
    const ann = { ann: person(at(0)) }
    const long = check(ann, [move('ann', [0, at(0), -148], [40, at(0), 180])])
    expect(long.problems).toEqual([expect.objectContaining({ rule: 'facing', detail: 'turnsRound', entityId: 'ann', startFrame: 0, limit: 180 })])
    expect(long.problems[0]!.measured).toBeCloseTo(328)
    expect(details(check(ann, [move('ann', [0, at(0), 0], [30, at(0), 100], [60, at(0), 200], [90, at(0), 300])]))).toEqual(['ann turnsRound'])
    expect(details(check(ann, [move('ann', [0, at(0), -148], [40, at(0), -180])]))).toEqual([])
    // Half round and back again, and a walk round a table.
    expect(details(check(ann, [move('ann', [0, at(0), 0], [40, at(0), 180], [80, at(0), 0])]))).toEqual([])
    const round = Array.from({ length: 25 }, (_, i): [number, Vec3, number] => [
      i * 10,
      [Math.sin((i * Math.PI) / 12) * 2, 0, Math.cos((i * Math.PI) / 12) * 2],
      90 + i * 15,
    ])
    expect(details(check({ ann: person([0, 0, 2]) }, [move('ann', ...round)], { frames: 260 }))).toEqual([])
  })
  it('reports a walk that goes another way than the walker faces, but not a step aside', () => {
    expect(details(check({ ann: person(at(0)) }, [move('ann', [0, at(0), 90], [72, at(3), 90])]))).toContain('ann walksAside')
    expect(details(check({ ann: person(at(0)) }, [move('ann', [0, at(0), 90], [24, at(0.6), 90])]))).toEqual([])
    expect(details(check({ ann: person(at(0)) }, [move('ann', [0, at(0), 360], [72, at(3), 360])]))).toEqual([])
  })
})

describe('how far apart people stand', () => {
  const two = (apart: number, yawDeg = 180): Record<string, Placed> => ({ ann: person([0, 0, 0]), ben: { ...person([0, 0, apart]), yawDeg } })
  it('reports two people who face each other nearer than people stand, unless there is a reason', () => {
    const near = check(two(0.67))
    expect(near.problems).toEqual([
      expect.objectContaining({ rule: 'distance', detail: 'tooClose', entityId: 'ann', otherId: 'ben', startFrame: 0, endFrame: 119, limit: 0.9 }),
    ])
    expect(near.problems[0]!.measured).toBeCloseTo(0.67)
    expect(
      check(two(0.67), [], { waivers: [{ id: 'w', rule: 'distance', entityId: 'ann', startFrame: 0, endFrame: 119, reason: 'They embrace' }] }).problems[0]!
        .waiver,
    ).toBeDefined()
  })
  it("leaves alone those who stand at arm's length, side by side, one behind the other, or pass by", () => {
    expect(details(check(two(1.1)))).toEqual([])
    expect(details(check({ ann: person([0, 0, 0]), ben: person([0.6, 0, 0]) }))).toEqual([])
    expect(details(check(two(0.7, 0)))).toEqual([])
    expect(
      details(check({ ann: person([0, 0, 0]), ben: { ...person([0.6, 0, 3]), yawDeg: 180 } }, [move('ben', [0, [0.6, 0, 3], 180], [100, [0.6, 0, -3], 180])])),
    ).toEqual([])
  })
})

describe('things moving with nobody touching them', () => {
  const cupOnFloor = { cup: { shape: CUP, at: [1, 0, 0] as Vec3 } }

  it('reports a thing that sets off by itself, and not one pushed by someone within reach', () => {
    const slide = move('cup', [24, [1, 0, 0]], [48, [1.5, 0, 0]])
    const alone = check({ ann: person([0.5, 0, 0]), ...cupOnFloor }, [slide])
    expect(alone.problems).toEqual([expect.objectContaining({ rule: 'untouched', detail: 'speedsUp', entityId: 'cup', startFrame: 24, endFrame: 48 })])
    const push: Operation = { op: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'cup' }, startFrame: 12, frames: 36 }
    expect(details(check({ ann: person([0.5, 0, 0]), ...cupOnFloor }, [slide, push]))).toEqual([])
    // A hand still on its way when the thing sets off does not push it.
    const late: Operation = { ...push, startFrame: 24, frames: 24 }
    expect(details(check({ ann: person([0.5, 0, 0]), ...cupOnFloor }, [slide, late]))).toEqual(['cup speedsUp'])
    // A reach aimed from across the room does not push anything.
    expect(details(check({ ann: person([-4, 0, 0]), ...cupOnFloor }, [slide, push]))).toEqual(['cup speedsUp'])
  })

  it('lets a pushed thing slide to a stop after the hand leaves it', () => {
    const push: Operation = { op: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'cup' }, startFrame: 12, frames: 18 }
    expect(
      details(
        check({ ann: person([0.5, 0, 0]), ...cupOnFloor }, [push, move('cup', [24, [1, 0, 0]], [30, [1.3, 0, 0]], [42, [1.6, 0, 0]], [60, [1.7, 0, 0]])]),
      ),
    ).toEqual([])
  })

  it('reports a door that turns by itself, and not one somebody pushes open', () => {
    const door: Placed = { shape: { size: [0.9, 2, 0.05], attachPoints: {}, fixed: true }, at: [0, 0, 0] }
    const swing = move('door', [24, [0, 0, 0], 0], [48, [0, 0, 0], 60])
    expect(details(check({ door }, [swing]))).toEqual(['door spinsUp'])
    const push: Operation = { op: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'door' }, startFrame: 12, frames: 36 }
    expect(details(check({ door, ann: person([0, 0, -0.8]) }, [swing, push]))).toEqual([])
  })

  it('judges what is carried by what carries it', () => {
    const tray: Placed = {
      shape: { size: [0.4, 0.02, 0.3], attachPoints: { top: { position: [0, 0.02, 0], rotationDeg: [0, 0, 0] } } },
      at: [0, 0, 0],
      on: { entityId: 'ann', point: 'hand_r' },
    }
    const cup: Placed = { shape: CUP, at: [0, 0, 0], on: { entityId: 'tray', point: 'top' } }
    expect(details(check({ ann: person([0, 0, 0]), tray, cup }, [move('ann', [24, [0, 0, 0]], [72, [2, 0, 0]])]))).toEqual([])
    // A table that moves by itself is one report, about the table and not the lamp on it.
    const lamp: Placed = { shape: CUP, at: [0, 0, 0], on: { entityId: 'table', point: 'top' } }
    const alone = check({ table: { shape: TABLE, at: [0, 0, 0] }, lamp }, [move('table', [24, [0, 0, 0]], [72, [1, 0, 0]])])
    expect(details(alone)).toEqual(['table speedsUp'])
  })

  it('reports a thing that jumps across the room when it is let go or picked up', () => {
    const held: Placed = { shape: CUP, at: [3, 0, 3], on: { entityId: 'ann', point: 'hand_r' } }
    const letGo: Operation = { op: 'attach', entityId: 'cup', to: { entityId: 'ann', point: 'hand_r' }, startFrame: 0, endFrame: 48 }
    expect(check({ ann: person([0, 0, 0]), cup: held }, [letGo]).problems).toEqual([
      expect.objectContaining({ rule: 'untouched', detail: 'takenFar', entityId: 'cup', otherId: 'ann', startFrame: 47, endFrame: 48, limit: 0.9 }),
    ])
  })
})

describe('moving freely under gravity', () => {
  const held = (x = 0): Record<string, Placed> => ({
    ann: person([x, 0, 0]),
    cup: { shape: CUP, at: [x - 0.25, 0.9, 0.2], on: { entityId: 'ann', point: 'hand_r' } },
  })
  const release = (frame: number): Operation => ({ op: 'attach', entityId: 'cup', to: { entityId: 'ann', point: 'hand_r' }, startFrame: 0, endFrame: frame })

  it('lets a dropped cup fall, and reports one that stays in the air', () => {
    expect(details(check(held(), [release(24), fall('cup', 24, [-0.25, 0.9, 0.2])]))).toEqual([])
    const stays = check(held(), [release(24), move('cup', [24, [-0.25, 0.9, 0.2]])])
    expect(stays.problems).toEqual([expect.objectContaining({ rule: 'support', detail: 'floats', entityId: 'cup', startFrame: 24, endFrame: 119 })])
  })

  it('reports a cup that falls at an even speed', () => {
    expect(details(check(held(), [release(24), move('cup', [24, [-0.25, 0.9, 0.2]], [72, [-0.25, 0, 0.2]])]))).toEqual(['cup floats'])
  })

  it('lets things drift without gravity', () => {
    expect(details(check(held(), [release(24), move('cup', [24, [-0.25, 0.9, 0.2]], [96, [1, 2, 0.2]])], { world: { gravity: 0 } }))).toEqual([])
  })

  it('lets a ball bounce lower each time, and reports one that bounces higher', () => {
    const ball = { ball: { shape: CUP, at: [0, 1.2, 0] as Vec3 } }
    const bounces = (heights: number[]): Operation[] => {
      let from = 0
      return heights.map((h, i): Operation => {
        const half = Math.sqrt((2 * h) / 9.81)
        const start = from
        const seconds = i === 0 ? half : 2 * half
        const end = start + Math.round(seconds * FPS)
        from = end
        return keyed('ball', start, end, (t) => [
          0,
          start + t * FPS >= end ? 0 : Math.max(0, i === 0 ? h - (9.81 * t * t) / 2 : t * Math.sqrt(2 * 9.81 * h) - (9.81 * t * t) / 2),
          0,
        ])
      })
    }
    expect(details(check(ball, bounces([1.2, 0.8, 0.5])))).toEqual([])
    expect(details(check(ball, bounces([1.2, 2])))).toContain('ball speedsUp')
  })

  it('lets a person jump 1 m, and step off a 2 m wall', () => {
    const v = Math.sqrt(2 * 9.81)
    const up = keyed('ann', 24, 24 + Math.round((2 * v * FPS) / 9.81), (t) => [t, Math.max(0, v * t - (9.81 * t * t) / 2), 0])
    expect(details(check({ ann: person([0, 0, 0]) }, [up]))).toEqual([])
    // She walks off the edge of the wall, at x = 0, and goes on at the same pace as she falls.
    const wall: Placed = { shape: { size: [2, 2, 2], attachPoints: {} }, at: [-1, 0, 0] }
    const landing = 24 + Math.round(Math.sqrt(4 / 9.81) * FPS)
    const off = keyed('ann', 24, landing, (t) => [0.15 + t, 24 + t * FPS >= landing ? 0 : 2 - (9.81 * t * t) / 2, 0])
    expect(details(check({ ann: person([-0.85, 2, 0]), wall }, [move('ann', [0, [-0.85, 2, 0]], [24, [0.15, 2, 0]]), off]))).toEqual([])
  })
})

describe('falls and jumps of every height', () => {
  const heights = Array.from({ length: 28 }, (_, i) => 0.2 + i * 0.1)
  const tall: RoomBounds = { ...ROOM, max: [5, 8, 5] }

  it.each([
    ['real', 9.81],
    ['low', 1.62],
    ['reversed', -9.81],
  ])('reports none of them in %s gravity', (_name, g) => {
    const base = g > 0 ? 0 : 8
    const up = Math.sign(g)
    const wrong = heights.flatMap((h) => {
      const v = Math.sqrt(2 * Math.abs(g) * h)
      const end = 24 + Math.round((2 * v * FPS) / Math.abs(g))
      const jump = keyed('ann', 24, end, (t) => [0, base + up * (24 + t * FPS >= end ? 0 : Math.max(0, v * t - (Math.abs(g) * t * t) / 2)), 0])
      const world = { world: { gravity: g }, room: tall, frames: end + 24 }
      const hand: Placed = {
        shape: { size: [0.45, 1.7, 0.3], attachPoints: { high: { position: [0.5, h, 0], rotationDeg: [0, 0, 0] } }, clipSpeeds: {} },
        at: [0, base, 0],
      }
      const from: Vec3 = [g > 0 ? 0.5 : -0.5, base + up * h, 0]
      const cup: Placed = { shape: CUP, at: from, on: { entityId: 'ann', point: 'high' } }
      const dropped = [
        { op: 'attach', entityId: 'cup', to: { entityId: 'ann', point: 'high' }, startFrame: 0, endFrame: 24 } as Operation,
        fall('cup', 24, from, g, base),
      ]
      return [
        ...details(check({ ann: person([0, base, 0]) }, [jump], world)).map((d) => `jump ${h} ${d}`),
        ...details(check({ ann: hand, cup }, dropped, { ...world, frames: 200 })).map((d) => `drop ${h} ${d}`),
      ]
    })
    expect(wrong).toEqual([])
  })

  it('reports hanging in the air for a third of a second before falling', () => {
    const cup: Placed = { shape: CUP, at: [-0.25, 0.9, 0.2], on: { entityId: 'ann', point: 'hand_r' } }
    const letGo: Operation = { op: 'attach', entityId: 'cup', to: { entityId: 'ann', point: 'hand_r' }, startFrame: 0, endFrame: 24 }
    expect(details(check({ ann: person([0, 0, 0]), cup }, [letGo, fall('cup', 36, [-0.25, 0.9, 0.2])]))).toEqual(['cup floats'])
  })
})

describe('what holds things up', () => {
  it('lets nothing stay up on a thing it is only attached to', () => {
    // A bag against the back of a chair, as an agent had it filmed; on the seat, lying or standing, it is carried.
    const chair: Shape = {
      size: [0.5, 0.45, 0.5],
      attachPoints: {
        back: { position: [0, 0.61, -0.35], rotationDeg: [0, 180, 0] },
        seat: { position: [0, 0.45, 0], rotationDeg: [0, 0, 0] },
        flat: { position: [0, 0.525, 0], rotationDeg: [90, 0, 0] },
      },
    }
    const on = (point: string, yaw = 0) =>
      check({
        chair: { shape: chair, at: [0, 0, 0], yawDeg: yaw },
        bag: { shape: { size: [0.35, 0.3, 0.15], attachPoints: {} }, at: [0, 0.61, -0.35], on: { entityId: 'chair', point } },
      })
    expect(on('back').problems).toEqual([
      expect.objectContaining({ rule: 'support', detail: 'hangs', entityId: 'bag', otherId: 'chair', startFrame: 0, endFrame: 119 }),
    ])
    expect(on('back').problems[0]!.measured).toBeCloseTo(0.61, 2)
    expect(details(on('back', 45))).toEqual(['bag hangs'])
    expect(details(on('seat'))).toEqual([])
    expect(details(on('flat'))).toEqual([])
  })

  it('reports a person in the air and one sunk into the floor, just past the tolerance', () => {
    const at = (y: number) => details(check({ ann: person([0, y, 0]) }))
    expect(at(0.04)).toEqual([])
    expect(at(0.06)).toEqual(['ann floats'])
    // What it says is how far above the ground she is.
    expect(check({ ann: person([0, 1.5, 0]) }).problems[0]!.measured).toBeCloseTo(1.5, 2)
    expect(check({ ann: person([0, 1.5, 0]), table: { shape: TABLE, at: [0, 0, 0] } }).problems[0]!.measured).toBeCloseTo(0.7, 2)
    expect(at(-0.04)).toEqual([])
    expect(at(-0.06)).toEqual(['ann sinks'])
  })

  it('follows the direction of gravity', () => {
    const at = (y: number, gravity: number) => details(check({ ann: person([0, y, 0]) }, [], { world: { gravity } }))
    expect(at(4, -9.81)).toEqual([])
    expect(at(0, -9.81)).toContain('ann floats')
    expect(at(2, 0)).toEqual([])
  })

  it('lets things fixed to the building hang where they are', () => {
    expect(details(check({ lamp: { shape: { ...CUP, fixed: true }, at: [0, 3, 0] } }))).toEqual([])
  })

  it('accepts a place on another thing, and the point a clip is done on', () => {
    expect(details(check({ table: { shape: TABLE, at: [0, 0, 0] }, ann: person([0, 0.8, 0]) }))).toEqual([])
    const chair: Placed = { shape: { size: [0.5, 0.45, 0.5], attachPoints: { seat: { position: [0, 0.45, 0], rotationDeg: [0, 0, 0] } } }, at: [0, 0, 0] }
    const sit = (on?: { entityId: string; point: string }): Operation => ({
      op: 'play_clip',
      entityId: 'ann',
      clip: 'sit',
      startFrame: 0,
      frames: 24,
      ...(on ? { on } : {}),
    })
    expect(details(check({ chair, ann: person([0, 0, 0]) }, [sit({ entityId: 'chair', point: 'seat' })]))).toEqual([])
    expect(details(check({ chair, ann: person([0, 0, 0]) }, [sit()]))).toEqual(['ann overlapsThing'])
  })
})

describe('bodies passing through each other', () => {
  it('reports people inside each other past the tolerance, once for the pair', () => {
    // Each body is 0.15 m in radius.
    const apart = (x: number) => check({ ann: person([0, 0, 0]), bob: person([x, 0, 0]) })
    expect(details(apart(0.26))).toEqual([])
    const r = apart(0.24)
    expect(r.problems).toEqual([expect.objectContaining({ rule: 'overlap', detail: 'overlapsThing', entityId: 'ann', otherId: 'bob', limit: 0.05 })])
    expect(r.problems[0]!.measured).toBeCloseTo(0.06, 2)
  })

  it('reports walking through a wall and not through its doorway', () => {
    const through = [move('ann', [0, [0, 0, -6]], [72, [0, 0, -3]])]
    expect(check({ ann: person([0, 0, -6]) }, through).problems).toEqual([expect.objectContaining({ detail: 'overlapsRoom', entityId: 'ann' })])
    expect(details(check({ ann: person([0, 0, -6]) }, through, { room: { ...ROOM, openings: [{ wall: 'minZ', from: -0.5, to: 0.5, height: 2 }] } }))).toEqual(
      [],
    )
  })

  it('leaves out what a person holds and what is fixed in a wall', () => {
    const held: Placed = { shape: { ...CUP, size: [0.4, 0.4, 0.4] }, at: [0, 0, 0], on: { entityId: 'ann', point: 'hand_r' } }
    const door: Placed = { shape: { size: [0.9, 2, 0.05], attachPoints: {}, fixed: true }, at: [0, 0, -5] }
    expect(details(check({ ann: person([0, 0, 0]), held, door }))).toEqual([])
  })
})

describe('changes of state', () => {
  const box: Placed = { shape: { size: [0.3, 0.3, 0.3], attachPoints: {} }, at: [1, 0, 0], states: ['closed', 'open'] }
  const open = {
    op: 'change_state',
    entityId: 'box',
    state: 'open',
    startFrame: 24,
    endFrame: 36,
    actor: 'ann',
    hands: ['hand_r'],
  } as const satisfies Operation

  it('accepts one made by someone within reach who takes long enough', () => {
    expect(details(check({ box, ann: person([0.5, 0, 0]) }, [open]))).toEqual([])
  })

  it('reports one nobody makes, one without a hand, one too quick and one out of reach', () => {
    const near = { box, ann: person([0.5, 0, 0]) }
    const { actor: _a, hands: _h, ...byNobody } = open
    expect(details(check(near, [byNobody]))).toEqual(['box nobody'])
    expect(details(check(near, [{ ...byNobody, actor: 'ann' }]))).toEqual(['box noHands'])
    expect(check(near, [{ ...open, endFrame: 35 }]).problems).toEqual([
      expect.objectContaining({ detail: 'tooQuick', limit: 0.5, startFrame: 24, endFrame: 35 }),
    ])
    expect(check({ box, ann: person([-0.5, 0, 0]) }, [open]).problems).toEqual([
      expect.objectContaining({ detail: 'outOfReach', entityId: 'box', otherId: 'ann', limit: 0.9 }),
    ])
  })

  it('accepts a change to something its maker holds', () => {
    expect(details(check({ box: { ...box, on: { entityId: 'ann', point: 'hand_r' } }, ann: person([-3, 0, 0]) }, [open]))).toEqual([])
  })
})

describe('story reasons', () => {
  const reason = (over: Partial<Waiver>): Waiver => ({
    id: 'w1',
    rule: 'support',
    entityId: 'ann',
    startFrame: 0,
    endFrame: 10,
    reason: 'she is a ghost',
    ...over,
  })

  it('marks the problem it matches and keeps it in the list', () => {
    const r = check({ ann: person([0, 1, 0]) }, [], { waivers: [reason({})] })
    expect(r.problems).toEqual([expect.objectContaining({ detail: 'floats', waiver: reason({}) })])
    expect(r.staleWaivers).toEqual([])
  })

  it.each([
    ['another rule', { rule: 'speed' }],
    ['another object', { entityId: 'bob' }],
  ] as const)('is no longer needed when it is for %s', (_name, over) => {
    const r = check({ ann: person([0, 1, 0]) }, [], { waivers: [reason(over)] })
    expect(r.problems[0]!.waiver).toBeUndefined()
    expect(r.staleWaivers).toEqual([reason(over)])
  })

  it('is no longer needed for frames where nothing is wrong', () => {
    const r = check({ ann: person([0, 0, 0]) }, [], { waivers: [reason({})] })
    expect(r).toEqual({ problems: [], staleWaivers: [reason({})] })
  })
})

describe('taking, putting down and getting on', () => {
  const cup: Placed = { shape: CUP, at: [0, 0, 0.4] }
  const take = (frame: number): Operation => ({ op: 'attach', entityId: 'cup', to: { entityId: 'ann', point: 'hand_r' }, startFrame: frame })
  const car: Placed = { shape: { size: [1.6, 0.5, 3], attachPoints: { seat: { position: [0, 0.5, 0], rotationDeg: [0, 0, 0] } } }, at: [-3, 0, 0] }
  const ride = (from: number, to?: number): Operation => ({
    op: 'attach',
    entityId: 'ann',
    to: { entityId: 'car', point: 'seat' },
    startFrame: from,
    ...(to ? { endFrame: to } : {}),
  })

  it('lets someone pick up and put down a thing on the floor beside them, and off a high shelf', () => {
    expect(details(check({ ann: person([0, 0, 0]), cup }, [take(36)]))).toEqual([])
    expect(
      details(
        check(
          { ann: person([0, 0, 0]), shelf: { shape: { size: [1, 1.9, 0.3], attachPoints: {} }, at: [0, 0, 0.5] }, cup: { shape: CUP, at: [0, 1.9, 0.4] } },
          [take(36)],
        ),
      ),
    ).toEqual([])
    const bag: Placed = { shape: { ...CUP, size: [0.2, 0.4, 0.5] }, at: [0, 0, 0], on: { entityId: 'ann', point: 'hand_r' } }
    expect(details(check({ ann: person([0, 0, 0]), cup: bag }, [{ ...take(0), endFrame: 48 } as Operation, move('cup', [48, [-0.5, 0, 0.2]])]))).toEqual([])
  })

  it('lets a cup be taken from under a table, though the straight way to the hand goes through it', () => {
    const table: Placed = { shape: { size: [1, 0.04, 1], attachPoints: {}, fixed: true }, at: [0, 0.7, 0.7] }
    expect(details(check({ ann: person([0, 0, 0]), table, cup: { shape: CUP, at: [-0.25, 0, 0.5] } }, [take(36)]))).toEqual([])
  })

  it('reports one taken from across the room, with how far it was', () => {
    const r = check({ ann: person([-4, 0, 0]), cup }, [take(36)])
    expect(r.problems).toEqual([expect.objectContaining({ detail: 'takenFar', entityId: 'cup', otherId: 'ann', startFrame: 35, endFrame: 36 })])
    expect(r.problems[0]!.measured).toBeCloseTo(3.95, 1)
  })

  it('reports a person who is suddenly on, or suddenly off, a car across the room', () => {
    const drive = move('car', [24, [-3, 0, 0]], [96, [3, 0, 0]])
    const off = check({ ann: { ...person([-4.5, 0, 3]) }, car }, [
      ride(0, 100),
      drive,
      { op: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'car' }, startFrame: 24, frames: 72 },
    ])
    expect(details(off)).toContain('ann takenFar')
    expect(details(check({ ann: person([4, 0, 3]), car }, [ride(48)]))).toEqual(['ann takenFar'])
    expect(details(check({ ann: person([-1.9, 0, 0]), car }, [ride(48)]))).toEqual([])
  })

  it('reports a thing that jumps while somebody is touching it', () => {
    const chair: Placed = { shape: { size: [0.4, 0.45, 0.4], attachPoints: {} }, at: [0.6, 0, 0] }
    const push: Operation = { op: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'chair' }, startFrame: 12, frames: 36 }
    expect(check({ ann: person([0, 0, 0]), chair }, [push, move('chair', [36, [-4, 0, 4]])]).problems).toEqual([
      expect.objectContaining({ detail: 'jumps', entityId: 'chair', startFrame: 35, endFrame: 36 }),
    ])
  })
})

describe('steps, stools and creatures', () => {
  const stairs = (rise: number): Record<string, Placed> =>
    Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`s${i}`, { shape: { size: [1, i * rise, 0.3], attachPoints: {} }, at: [0, 0, i * 0.3 + 0.15] as Vec3 }]))

  it.each([0.15, 0.17, 0.2])('lets people walk up and down stairs of %s m, fast and slowly', (rise) => {
    const [foot, top]: [Vec3, Vec3] = [
      [0, 0, 0],
      [0, rise * 5, 1.65],
    ]
    for (const frames of [36, 48, 72, 96]) {
      expect(details(check({ ann: person(foot), ...stairs(rise) }, [move('ann', [0, foot], [frames, top])])), `up in ${frames}`).toEqual([])
      expect(details(check({ ann: person(top), ...stairs(rise) }, [move('ann', [0, top], [frames, foot])])), `down in ${frames}`).toEqual([])
    }
  })

  it('still reports walking into furniture, and hanging a little above a flat floor', () => {
    expect(details(check({ ann: person([0, 0, -1.5]), table: { shape: TABLE, at: [0, 0, 0] } }, [move('ann', [0, [0, 0, -1.5]], [48, [0, 0, 0]])]))).toEqual([
      'ann overlapsThing',
    ])
    expect(details(check({ ann: person([0, 0.2, 0]) }))).toEqual(['ann floats'])
    expect(details(check({ ann: person([0, 0.2, 0]), table: { shape: TABLE, at: [0.75, 0, 0] } }))).toEqual(['ann floats'])
  })

  it('lets someone get onto a stool they say they are getting onto, and not sit in the air beside nothing', () => {
    const stool: Placed = { shape: { size: [0.4, 0.7, 0.4], attachPoints: { seat: { position: [0, 0.7, 0], rotationDeg: [0, 0, 0] } } }, at: [0, 0, 0] }
    const on: Operation = { op: 'play_clip', entityId: 'ann', clip: 'sit', startFrame: 0, frames: 120, on: { entityId: 'stool', point: 'seat' } }
    expect(details(check({ ann: person([0, 0, 0.35]), stool }, [on, move('ann', [0, [0, 0, 0.35], 0], [24, [0, 0.7, 0], 0])]))).toEqual([])
    expect(details(check({ ann: person([0, 0.7, 0]), stool: { ...stool, at: [4, 0, 4] } }, [on]))).toEqual(['ann floats'])
  })

  it('lets someone move the chair they sit on', () => {
    const chair: Placed = { shape: { size: [0.5, 0.45, 0.5], attachPoints: { seat: { position: [0, 0.45, 0], rotationDeg: [0, 0, 0] } } }, at: [0, 0, 0] }
    const on: Operation = { op: 'play_clip', entityId: 'ann', clip: 'sit', startFrame: 0, frames: 120, on: { entityId: 'chair', point: 'seat' } }
    expect(
      details(
        check({ ann: person([0, 0, 0]), chair }, [on, move('ann', [24, [0, 0, 0]], [48, [0.5, 0, 0]]), move('chair', [24, [0, 0, 0]], [48, [0.5, 0, 0]])]),
      ),
    ).toEqual([])
  })

  it('measures the reach of a box-bodied creature from its body', () => {
    const ox: Placed = { shape: { ...PERSON, size: [1.2, 1.6, 2.6], body: 'box' }, at: [0, 0, 0] }
    const gate: Placed = { shape: { size: [0.9, 1.2, 0.05], attachPoints: {}, fixed: true }, at: [0, 0, 2] }
    const push: Operation = { op: 'reach', entityId: 'ox', limb: 'head', target: { entityId: 'gate' }, startFrame: 12, frames: 36 }
    expect(details(check({ ox, gate }, [push, move('gate', [24, [0, 0, 2], 0], [48, [0, 0, 2], 20])]))).toEqual([])
  })
})

describe('passing right through things between two frames', () => {
  const thrown = (size: number, from: Vec3, to: Vec3, others: Record<string, Placed> = {}) =>
    details(
      check({ ball: { shape: { size: [size, size, size], attachPoints: {} }, at: from }, ...others }, [move('ball', [0, from], [24, to])], {
        world: { gravity: 0 },
      }),
    )

  it('reports small and fast things going through a wall, wherever the frames fall', () => {
    for (const size of [0.03, 0.07, 0.1, 0.22]) {
      for (let k = 0; k < 10; k++)
        expect(thrown(size, [0, 1, 2 + k * 0.03], [0, 1, 10 + k * 0.03]).join(), `${size} m, offset ${k}`).toMatch(/^ball (overlaps|through)Room$/)
    }
    for (let k = 0; k < 10; k++)
      expect(details(check({ ann: person([0, 0, 1 + k * 0.05]) }, [move('ann', [0, [0, 0, 1 + k * 0.05]], [24, [0, 0, 11 + k * 0.05]])])).join()).toMatch(
        /ann (overlaps|through)Room/,
      )
  })

  it('reports a ball going through a screen standing in the room, and not one passing beside or over it', () => {
    const screen: Placed = { shape: { size: [1, 1.5, 0.04], attachPoints: {} }, at: [0, 0, 0] }
    for (let k = 0; k < 8; k++) {
      const [from, to]: [Vec3, Vec3] = [
        [0, 1, -4 + k * 0.04],
        [0, 1, 4 + k * 0.04],
      ]
      expect(thrown(0.07, from, to, { screen }).join(), `offset ${k}`).toMatch(/^ball (overlaps|through)Thing$/)
      // Whichever of the two is listed first.
      const ball: Placed = { shape: { size: [0.07, 0.07, 0.07], attachPoints: {} }, at: from }
      expect(check({ screen, ball }, [move('ball', [0, from], [24, to])], { world: { gravity: 0 } }).problems, `offset ${k}`).toEqual([
        expect.objectContaining({ rule: 'overlap' }),
      ])
    }
    expect(thrown(0.07, [0.6, 1, -4], [0.6, 1, 4], { screen })).toEqual([])
    expect(thrown(0.07, [0, 1.6, -4], [0, 1.6, 4], { screen })).toEqual([])
  })

  it('lets someone run through a doorway', () => {
    const room: RoomBounds = { ...ROOM, openings: [{ wall: 'maxZ', from: -0.5, to: 0.5, height: 2.1 }] }
    expect(details(check({ ann: person([0, 0, 1]) }, [move('ann', [0, [0, 0, 1]], [24, [0, 0, 8]])], { room, frames: 24 }))).toEqual([])
  })
})

describe('motion an agent writes to the centimetre', () => {
  const cm = (n: number): number => Math.round(n * 100) / 100

  it('lets things roll on at an even speed after a push', () => {
    const wrong = [0.2, 0.3, 0.4, 0.5, 0.7, 1, 1.3, 1.7, 2, 3].flatMap((v) =>
      [3, 5, 8, 12].flatMap((every) => {
        const push: Operation = { op: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'ball' }, startFrame: 0, frames: 14 }
        const last = Math.min(110, Math.floor((7 / v) * 24))
        const keys = Array.from({ length: Math.floor(last / every) + 1 }, (_, i): [number, Vec3] => [
          12 + i * every,
          [-3 + cm((v * i * every) / 24), 0, cm((v * 0.3 * i * every) / 24)],
        ])
        return details(check({ ann: person([-3.4, 0, 0]), ball: { shape: CUP, at: [-3, 0, 0] } }, [push, move('ball', ...keys)], { frames: 240 })).map(
          (d) => `${v} m/s every ${every}: ${d}`,
        )
      }),
    )
    expect(wrong).toEqual([])
  })

  it('still reports a thing that creeps across the floor by itself', () => {
    const keys = Array.from({ length: 24 }, (_, i): [number, Vec3] => [24 + i * 5, [cm(1 + (0.2 * i * 5) / 24), 0, 0]])
    expect(details(check({ ball: { shape: CUP, at: [1, 0, 0] } }, [move('ball', ...keys)], { frames: 240 }))).toEqual(['ball speedsUp'])
  })

  it.each([
    ['real', 9.81],
    ['low', 1.62],
  ])('lets a ball be thrown in %s gravity, landing on the frame before or after', (_name, g) => {
    const wrong = [1, 2, 3, 4].flatMap((vx) =>
      [0, 1, 2, 3].flatMap((vy) =>
        ([Math.round, Math.ceil, Math.floor] as const).flatMap((land) => {
          const start: Vec3 = [-3.75, 1.2, 0.2]
          const seconds = (vy + Math.sqrt(vy * vy + 2 * g * start[1])) / g
          const landing = land(seconds * 24)
          if (start[0] + (vx * landing) / 24 > 4.5) return []
          const keys = [...Array.from({ length: Math.ceil(landing / 5) }, (_, i) => i * 5), landing].map((f): [number, Vec3] => [
            24 + f,
            [cm(start[0] + (vx * f) / 24), f === landing ? 0 : cm(Math.max(0, start[1] + (vy * f) / 24 - (g * (f / 24) ** 2) / 2)), 0.2],
          ])
          const hand: Placed = { shape: { ...PERSON, attachPoints: { high: { position: [0.25, 1.2, 0.2], rotationDeg: [0, 0, 0] } } }, at: [-4, 0, 0] }
          const ball: Placed = { shape: CUP, at: start, on: { entityId: 'ann', point: 'high' } }
          return details(
            check(
              { ann: hand, ball },
              [{ op: 'attach', entityId: 'ball', to: { entityId: 'ann', point: 'high' }, startFrame: 0, endFrame: 24 }, move('ball', ...keys)],
              { world: { gravity: g }, frames: 240, room: { ...ROOM, max: [5, 12, 5] } },
            ),
          ).map((d) => `vx ${vx} vy ${vy} ${land.name}: ${d}`)
        }),
      ),
    )
    expect(wrong).toEqual([])
  })
})

describe('what is already going on when the scene begins', () => {
  it('reports a door that opens by itself, and a chair that slides by itself, from the first frame', () => {
    const door: Placed = { shape: { size: [0.9, 2, 0.05], attachPoints: {}, fixed: true }, at: [0, 0, 0] }
    expect(details(check({ door }, [move('door', [0, [0, 0, 0], 0], [24, [0, 0, 0], 90])]))).toEqual(['door spinsUp'])
    expect(details(check({ table: { shape: TABLE, at: [-3, 0, 0] } }, [move('table', [0, [-3, 0, 0]], [110, [3, 0, 0]])]))).toEqual(['table speedsUp'])
  })

  it('lets a ball already in the air fly on, and things drift without gravity', () => {
    expect(details(check({ ball: { shape: CUP, at: [0, 1.2, 0] } }, [fall('ball', 0, [0, 1.2, 0])]))).toEqual([])
    expect(details(check({ ball: { shape: CUP, at: [0, 1, 0] } }, [move('ball', [0, [0, 1, 0]], [110, [2, 2, 0]])], { world: { gravity: 0 } }))).toEqual([])
  })
})

describe('where a problem is', () => {
  it('stays inside the scene for a change of state on its very end', () => {
    const box: Placed = { shape: { size: [0.3, 0.3, 0.3], attachPoints: {} }, at: [1, 0, 0], states: ['closed', 'open'] }
    const r = check({ box, ann: person([-3, 0, 0]) }, [
      { op: 'change_state', entityId: 'box', state: 'open', startFrame: 120, endFrame: 120, actor: 'ann', hands: ['hand_r'] },
    ])
    expect(details(r).sort()).toEqual(['box outOfReach', 'box tooQuick'])
    for (const p of r.problems) expect([p.startFrame, p.endFrame]).toEqual([119, 119])
  })

  it('does not match a story reason for frames after it', () => {
    const waiver: Waiver = { id: 'w', rule: 'state-actor', entityId: 'box', startFrame: 60, endFrame: 80, reason: 'magic' }
    const box: Placed = { shape: { size: [0.3, 0.3, 0.3], attachPoints: {} }, at: [1, 0, 0], states: ['closed', 'open'] }
    expect(check({ box }, [{ op: 'change_state', entityId: 'box', state: 'open', startFrame: 10, endFrame: 40 }], { waivers: [waiver] }).staleWaivers).toEqual([
      waiver,
    ])
  })
})

describe('steps are climbed, not stood in', () => {
  const table: Placed = { shape: TABLE, at: [0, 0, 0] }

  it('reports someone standing sunk into furniture or a low box, and walking level through a platform', () => {
    expect(details(check({ ann: person([0, 0.6, 0]), table }))).toEqual(['ann overlapsThing'])
    expect(details(check({ ann: person([0, 0, 0]), box: { shape: { size: [1.2, 0.24, 0.6], attachPoints: {} }, at: [0, 0, 0] } }))).toEqual([
      'ann overlapsThing',
    ])
    const platform: Placed = { shape: { size: [3, 0.4, 3], attachPoints: {} }, at: [0, 0, 0] }
    expect(details(check({ ann: person([0, 0.2, -1.3]), platform }, [move('ann', [0, [0, 0.2, -1.3]], [100, [0, 0.2, 1.3]])]))).toContain('ann overlapsThing')
  })

  it('reports someone beside the edge of a table, standing or walking off it', () => {
    for (const x of [0.7, 0.9, 1]) expect(details(check({ ann: person([x, 0.8, 0]), table })), `x ${x}`).toEqual(['ann floats'])
    expect(details(check({ ann: person([0, 0.8, 0]), table }, [move('ann', [0, [0, 0.8, 0]], [40, [0.95, 0.8, 0]])]))).toContain('ann floats')
  })

  const flight = (rise: number, run: number, count: number): Record<string, Placed> =>
    Object.fromEntries([
      ...Array.from({ length: count }, (_, i): [string, Placed] => [
        `s${i + 1}`,
        { shape: { size: [1.2, (i + 1) * rise, run], attachPoints: {} }, at: [0, 0, i * run + run / 2] },
      ]),
      ['landing', { shape: { size: [1.2, count * rise, 2], attachPoints: {} }, at: [0, 0, count * run + 1] }],
    ])

  it.each([
    [0.15, 0.3],
    [0.17, 0.28],
    [0.18, 0.25],
    [0.2, 0.3],
  ])('lets people and a dog take stairs of %s by %s m up to the landing and back', (rise, run) => {
    const [foot, top]: [Vec3, Vec3] = [
      [0, 0, -0.3],
      [0, 8 * rise, 8 * run + 0.3],
    ]
    // The dog is 0.9 m long: it stands clear of the first step with its middle 0.6 m before it.
    const dog: Placed = { shape: { ...PERSON, size: [0.3, 0.6, 0.9], body: 'box' }, at: [0, 0, -0.6] }
    for (const frames of [48, 72, 120]) {
      for (const [who, body] of [
        ['ann', person(foot)],
        ['dog', dog],
      ] as const) {
        const start = body.at
        expect(
          details(check({ [who]: body, ...flight(rise, run, 8) }, [move(who, [0, start], [frames, top])], { frames: 150 })),
          `${who} up in ${frames}`,
        ).toEqual([])
        expect(
          details(check({ [who]: { ...body, at: top }, ...flight(rise, run, 8) }, [move(who, [0, top], [frames, start])], { frames: 150 })),
          `${who} down in ${frames}`,
        ).toEqual([])
      }
    }
  })
})

describe('things moving freely, keyed on every frame', () => {
  const cm = (n: number): number => Math.round(n * 100) / 100

  it.each([
    [9.81, 24, 1],
    [9.81, 60, 1],
    [9.81, 24, 2],
    [1.62, 60, 6],
    [1.62, 24, 6],
  ])('lets a ball fly as gravity %s says at %s fps, a key every %s frames', (g, fps, every) => {
    const wrong = [0, 1, 2].flatMap((vx) =>
      [0, 1, 2, 3].flatMap((vy) => {
        const seconds = (vy + Math.sqrt(vy * vy + 2 * g * 0.9)) / g
        const landing = Math.round(seconds * fps)
        const keys = [...Array.from({ length: Math.ceil(landing / every) }, (_, i) => i * every), landing].map((f): [number, Vec3] => [
          10 + f,
          [cm(-4 + (vx * f) / fps), f === landing ? 0 : cm(Math.max(0, 0.9 + (vy * f) / fps - (g * (f / fps) ** 2) / 2)), 0.2],
        ])
        const ball: Placed = { shape: CUP, at: [-4, 0.9, 0.2], on: { entityId: 'ann', point: 'hand_r' } }
        const hand: Placed = {
          ...person([-3.75, 0, 0]),
          shape: { ...PERSON, attachPoints: { hand_r: { position: [-0.25, 0.9, 0.2], rotationDeg: [0, 0, 0] } } },
        }
        const r = checkPhysics({
          fps,
          scene: [
            { op: 'attach', entityId: 'ball', to: { entityId: 'ann', point: 'hand_r' }, startFrame: 0, endFrame: 10 } as Operation,
            facingTheirWay(move('ball', ...keys), false),
          ].reduce(applyOperation, sceneOf({ ann: hand, ball }, 600)),
          shapes: { ann: hand.shape, ball: CUP },
          room: { ...ROOM, max: [5, 12, 5] },
          world: { ...REAL_WORLD, gravity: g },
          waivers: [],
        })
        return r.problems.filter((p) => p.entityId === 'ball').map((p) => `vx ${vx} vy ${vy}: ${p.detail}`)
      }),
    )
    expect(wrong).toEqual([])
  })

  it('lets a ball bounce lower each time with a key on every frame', () => {
    const keys: [number, Vec3][] = []
    let [h, frame] = [1.2, 0]
    for (let bounce = 0; bounce < 4; bounce++) {
      const v = bounce === 0 ? 0 : Math.sqrt(2 * 9.81 * h)
      const seconds = bounce === 0 ? Math.sqrt((2 * h) / 9.81) : (2 * v) / 9.81
      const frames = Math.round(seconds * 24)
      for (let i = 0; i < frames; i++) keys.push([frame + i, [0, cm(Math.max(0, (bounce === 0 ? h : 0) + v * (i / 24) - (9.81 * (i / 24) ** 2) / 2)), 0]])
      frame += frames
      h *= 0.6
    }
    keys.push([frame, [0, 0, 0]])
    expect(details(check({ ball: { shape: CUP, at: [0, 1.2, 0] } }, [move('ball', ...keys)], { frames: frame + 24 }))).toEqual([])
  })

  it('reports a box that eases into a slide by itself, on the frames it moves', () => {
    for (const [rest, metres, frames] of [
      [48, 0.3, 36],
      [96, 0.15, 12],
      [48, 0.6, 24],
    ] as const) {
      const keys = Array.from({ length: frames + 1 }, (_, i): [number, Vec3] => [rest + i, [metres * (1 - (1 - i / frames) ** 2), 0, 0]])
      const r = check({ box: { shape: CUP, at: [0, 0, 0] } }, [move('box', ...keys)], { frames: 240 })
      expect(
        r.problems.map((p) => p.detail),
        `${metres} m in ${frames}`,
      ).toEqual(['speedsUp'])
      expect(r.problems[0]!.startFrame).toBeGreaterThanOrEqual(rest)
    }
    const door: Placed = { shape: { size: [0.9, 2, 0.05], attachPoints: {}, fixed: true }, at: [0, 0, 0] }
    expect(check({ door }, [move('door', [24, [0, 0, 0], 0], [48, [0, 0, 0], 30])]).problems).toEqual([
      expect.objectContaining({ detail: 'spinsUp', startFrame: 24, endFrame: 48 }),
    ])
  })

  it('reports someone running through a low fence away from its middle, wherever the frames fall', () => {
    const fence: Placed = { shape: { size: [3, 0.8, 0.05], attachPoints: {} }, at: [0, 0, 0] }
    for (const v of [6, 8, 10]) {
      for (let k = 0; k < 20; k++)
        expect(
          details(
            check({ ann: person([1, 0, -5 + k * 0.02]), fence }, [move('ann', [0, [1, 0, -5 + k * 0.02]], [24, [1, 0, -5 + k * 0.02 + v]])], { frames: 25 }),
          ).join(),
          `${v} m/s offset ${k}`,
        ).toMatch(/Thing/)
    }
  })
})

describe('third review', () => {
  const flight = (rise: number, run: number, count: number): Record<string, Placed> =>
    Object.fromEntries(
      Array.from({ length: count }, (_, i): [string, Placed] => [
        `s${i + 1}`,
        { shape: { size: [1.2, (i + 1) * rise, run], attachPoints: {} }, at: [0, 0, i * run + run / 2] },
      ]),
    )
  const hand: Placed = { ...person([0.6, 0, 0.5]) }

  it('lets a pushed door coast to a stop keyed in whole degrees, at every frame rate', () => {
    const wrong: string[] = []
    for (const fps of [24, 30, 60]) {
      for (const degrees of [30, 90, 110]) {
        for (const push of [5, 8]) {
          const coast = 2 * fps
          const end = push + coast
          const top = degrees / ((push / 2 + coast / 2) / fps)
          const angle = (f: number): number => {
            const [t, pushed] = [f / fps, push / fps]
            if (f <= push) return (top * t * t) / (2 * pushed)
            const u = t - pushed
            return (top * pushed) / 2 + top * u - ((top / (coast / fps)) * (u * u)) / 2
          }
          const keys = Array.from({ length: end + 1 }, (_, f) => ({ frame: 24 + f, position: [0, 0, 0] as Vec3, yawDeg: Math.round(angle(f)) }))
          const door: Placed = { shape: { size: [0.9, 2, 0.05], attachPoints: {}, fixed: true }, at: [0, 0, 0] }
          const r = checkPhysics({
            fps,
            scene: [
              { op: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'door' }, startFrame: 12, frames: push + 12 } as Operation,
              { op: 'move', entityId: 'door', keys } as Operation,
            ].reduce(applyOperation, sceneOf({ ann: hand, door }, end + 48)),
            shapes: { ann: hand.shape, door: door.shape },
            room: ROOM,
            world: REAL_WORLD,
            waivers: [],
          })
          wrong.push(...r.problems.filter((p) => p.entityId === 'door').map((p) => `${fps} fps ${degrees} deg: ${p.detail}`))
        }
      }
    }
    expect(wrong).toEqual([])
  })

  it('reports a box easing to half a metre a second by itself, keyed to the centimetre at 60 fps', () => {
    const keys: [number, Vec3][] = [
      [0, [0, 0, 0]],
      ...Array.from({ length: 61 }, (_, f): [number, Vec3] => [60 + f, [Math.round(25 * (f / 60) ** 2) / 100, 0, 0]]),
    ]
    const r = checkPhysics({
      fps: 60,
      scene: applyOperation(sceneOf({ box: { shape: CUP, at: [0, 0, 0] } }, 150), facingTheirWay(move('box', ...keys), false)),
      shapes: { box: CUP },
      room: ROOM,
      world: REAL_WORLD,
      waivers: [],
    })
    expect(r.problems.map((p) => p.detail)).toEqual(['speedsUp'])
  })

  it('reports a let-go thing that drifts down in zero gravity and then flies off by itself', () => {
    const cup: Placed = { shape: CUP, at: [-0.25, 0.9, 0.2], on: { entityId: 'ann', point: 'hand_r' } }
    const r = check(
      { ann: person([0, 0, 0]), cup },
      [
        { op: 'attach', entityId: 'cup', to: { entityId: 'ann', point: 'hand_r' }, startFrame: 0, endFrame: 24 } as Operation,
        move('cup', [24, [-0.25, 0.9, 0.2]], [72, [0.15, 0.6, 0.2]], [96, [3, 0.3, 0.2]]),
      ],
      { world: { gravity: 0 } },
    )
    expect(details(r)).toEqual(['cup speedsUp'])
  })

  it('reports someone rising into the air beside a friend, a table or the side of a flight', () => {
    const bob = [move('ann', [0, [0, 0, 0]], [12, [0, 0.2, 0]], [24, [0, 0, 0]], [36, [0, 0.2, 0]], [48, [0, 0, 0]])]
    expect(details(check({ ann: person([0, 0, 0]), bo: person([0.45, 0, 0]) }, bob))).toContain('ann floats')
    const rise = check({ ann: person([0, 0, 0]), table: { shape: TABLE, at: [0.75, 0, 0] } }, [move('ann', [0, [0, 0, 0]], [48, [0, 0.2, 0]])])
    expect(rise.problems.find((p) => p.detail === 'floats')?.startFrame).toBeLessThan(20)
    const beside = check({ ann: person([0.9, 0, -0.3]), ...flight(0.17, 0.28, 8) }, [move('ann', [0, [0.9, 0, -0.3]], [72, [0.9, 1.36, 2.54]])], {
      frames: 100,
    })
    expect(beside.problems.find((p) => p.detail === 'floats')?.startFrame).toBeLessThan(30)
  })

  it('lets someone pause on a flight, and a dog stand on a step', () => {
    const stairs = { ...flight(0.17, 0.28, 8), landing: { shape: { size: [1.2, 1.36, 2], attachPoints: {} }, at: [0, 0, 8 * 0.28 + 1] } as Placed }
    expect(
      details(
        check({ ann: person([0, 0, -0.3]), ...stairs }, [move('ann', [0, [0, 0, -0.3]], [36, [0, 0.68, 1.12]], [60, [0, 0.68, 1.12]], [96, [0, 1.36, 2.54]])]),
      ),
    ).toEqual([])
    const dog: Placed = { shape: { ...PERSON, size: [0.3, 0.6, 0.9], body: 'box' }, at: [0, 0.68, 3 * 0.28 + 0.14] }
    expect(details(check({ dog, ...stairs }, [], { frames: 48 }))).toEqual([])
  })
})
