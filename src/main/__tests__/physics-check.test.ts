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
const hands = { hand_r: { position: [-0.25, 0.9, 0.2] as Vec3, rotationDeg: [0, 0, 0] as Vec3 }, hand_l: { position: [0.25, 0.9, 0.2] as Vec3, rotationDeg: [0, 0, 0] as Vec3 } }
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

function check(placed: Record<string, Placed>, operations: Operation[] = [], options: { world?: Partial<World>; waivers?: Waiver[]; room?: RoomBounds; frames?: number } = {}) {
  const base: SceneData = {
    id: 's',
    lengthFrames: options.frames ?? 120,
    entities: Object.fromEntries(
      Object.entries(placed).map(([id, p]) => [id, { kind: p.shape.clipSpeeds ? 'character' : 'prop', clips: p.shape.clipSpeeds ? ['walk', 'sit', 'stand'] : [], attachPoints: Object.keys(p.shape.attachPoints), states: p.states ?? [] }]),
    ),
    startState: {
      transforms: Object.fromEntries(Object.entries(placed).map(([id, p]) => [id, { position: p.at, yawDeg: p.yawDeg ?? 0 }])),
      propStates: {},
      attachments: Object.fromEntries(Object.entries(placed).flatMap(([id, p]) => (p.on ? [[id, p.on]] : []))),
    },
    tracks: {},
  }
  return checkPhysics({
    fps: FPS,
    scene: operations.reduce(applyOperation, base),
    shapes: Object.fromEntries(Object.entries(placed).map(([id, p]) => [id, p.shape])),
    room: options.room ?? ROOM,
    world: { ...REAL_WORLD, ...options.world },
    waivers: options.waivers ?? [],
  })
}

const details = (r: { problems: PhysicsProblem[] }): string[] => r.problems.map((p) => `${p.entityId} ${p.detail}`)
const move = (entityId: string, ...keys: [number, Vec3, number?][]): Operation => ({ op: 'move', entityId, keys: keys.map(([frame, position, yawDeg]) => ({ frame, position, yawDeg: yawDeg ?? 0 })) })
// A path sampled the way the fix text asks for: a key every 0.2 s (5 frames), the last one on the last frame.
function keyed(entityId: string, from: number, to: number, at: (seconds: number) => Vec3): Operation {
  const frames = [...Array.from({ length: Math.ceil((to - from) / 5) }, (_, i) => from + i * 5), to]
  return move(entityId, ...frames.map((f): [number, Vec3] => [f, at((f - from) / FPS)]))
}
// Lets go of something at a height; it lands on the floor.
const fall = (entityId: string, from: number, at: Vec3, g = 9.81, floor = 0): Operation => {
  const landing = from + Math.round(Math.sqrt((2 * Math.abs(at[1] - floor)) / Math.abs(g)) * FPS)
  return keyed(entityId, from, landing, (t) => [at[0], (from + t * FPS >= landing ? floor : at[1] - (g * t * t) / 2), at[2]])
}

describe('a scene that keeps to the rules', () => {
  it('reports nothing for people standing and things at rest', () => {
    expect(check({ ann: person([0, 0, 0]), table: { shape: TABLE, at: [2, 0, 0] }, cup: { shape: CUP, at: [2, 0.8, 0] } })).toEqual({ problems: [], staleWaivers: [] })
  })

  it.each([['reading', readingSample], ['receiving', receivingSample], ['visitor', visitorSample]])('reports nothing for the %s sample', (_name, make) => {
    const s = make()
    expect(s.waivers).toEqual([])
    expect(checkPhysics(s)).toEqual({ problems: [], staleWaivers: [] })
  })
})

describe('the reading scene as it was first built', () => {
  it('reports the door that opens by itself, the letter that opens at once and the walk into the chair', () => {
    const found = checkPhysics(prototypeScene()).problems.map((p) => `${p.entityId} ${p.detail} ${p.startFrame}-${p.endFrame}`)
    expect(found).toEqual(expect.arrayContaining(['door spinsUp 54-60', 'letter nobody 120-120', 'letter tooQuick 120-120', expect.stringMatching(/^lin overlapsThing/), 'tao clipPace 0-239']))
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
    const walk = (to: number) => check({ ann: person([0, 0, 0]) }, [move('ann', [0, [0, 0, 0]], [48, [to, 0, 0]]), { op: 'play_clip', entityId: 'ann', clip: 'walk', startFrame: 0, frames: 48, loop: true }])
    expect(details(walk(2))).toEqual([])
    expect(walk(0.6).problems).toEqual([expect.objectContaining({ detail: 'clipPace', clip: 'walk', limitMin: 0.5, limit: 2.1, startFrame: 0, endFrame: 48 })])
    expect(details(walk(4.4))).toEqual(['ann clipPace'])
  })

  it('reports going from standing to a run at once, not to a walk', () => {
    const start = (metresPerSecond: number) => check({ ann: person([-4, 0, 0]) }, [move('ann', [24, [-4, 0, 0]], [48, [-4 + metresPerSecond, 0, 0]], [72, [-4 + metresPerSecond * 2, 0, 0]])], { frames: 72 })
    expect(details(start(1.3))).toEqual([])
    expect(details(start(2.9))).toEqual([])
    expect(details(start(3.1))).toContain('ann sudden')
  })

  it('counts a person already moving when the scene begins as under way', () => {
    expect(details(check({ ann: person([-4, 0, 0]) }, [move('ann', [0, [-4, 0, 0]], [47, [4, 0, 0]])], { frames: 48 }))).toEqual([])
  })
})

describe('things moving with nobody touching them', () => {
  const cupOnFloor = { cup: { shape: CUP, at: [1, 0, 0] as Vec3 } }

  it('reports a thing that sets off by itself, and not one pushed by someone within reach', () => {
    const slide = move('cup', [24, [1, 0, 0]], [48, [1.5, 0, 0]])
    const alone = check({ ann: person([0.5, 0, 0]), ...cupOnFloor }, [slide])
    expect(alone.problems).toEqual([expect.objectContaining({ rule: 'untouched', detail: 'speedsUp', entityId: 'cup', startFrame: 24, endFrame: 48 })])
    const push: Operation = { op: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'cup' }, startFrame: 24, frames: 24 }
    expect(details(check({ ann: person([0.5, 0, 0]), ...cupOnFloor }, [slide, push]))).toEqual([])
    // A reach aimed from across the room does not push anything.
    expect(details(check({ ann: person([-4, 0, 0]), ...cupOnFloor }, [slide, push]))).toEqual(['cup speedsUp'])
  })

  it('lets a pushed thing slide to a stop after the hand leaves it', () => {
    const push: Operation = { op: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'cup' }, startFrame: 24, frames: 6 }
    expect(details(check({ ann: person([0.5, 0, 0]), ...cupOnFloor }, [push, move('cup', [24, [1, 0, 0]], [30, [1.3, 0, 0]], [42, [1.6, 0, 0]], [60, [1.7, 0, 0]])]))).toEqual([])
  })

  it('reports a door that turns by itself, and not one somebody pushes open', () => {
    const door: Placed = { shape: { size: [0.9, 2, 0.05], attachPoints: {}, fixed: true }, at: [0, 0, 0] }
    const swing = move('door', [24, [0, 0, 0], 0], [48, [0, 0, 0], 60])
    expect(details(check({ door }, [swing]))).toEqual(['door spinsUp'])
    const push: Operation = { op: 'reach', entityId: 'ann', limb: 'hand_r', target: { entityId: 'door' }, startFrame: 24, frames: 24 }
    expect(details(check({ door, ann: person([0, 0, -0.8]) }, [swing, push]))).toEqual([])
  })

  it('judges what is carried by what carries it', () => {
    const tray: Placed = { shape: { size: [0.4, 0.02, 0.3], attachPoints: { top: { position: [0, 0.02, 0], rotationDeg: [0, 0, 0] } } }, at: [0, 0, 0], on: { entityId: 'ann', point: 'hand_r' } }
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
    expect(check({ ann: person([0, 0, 0]), cup: held }, [letGo]).problems).toEqual([expect.objectContaining({ detail: 'jumps', entityId: 'cup', startFrame: 47, endFrame: 48, limit: 0.9 })])
  })
})

describe('moving freely under gravity', () => {
  const held = (x = 0): Record<string, Placed> => ({ ann: person([x, 0, 0]), cup: { shape: CUP, at: [x - 0.25, 0.9, 0.2], on: { entityId: 'ann', point: 'hand_r' } } })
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
        return keyed('ball', start, end, (t) => [0, start + t * FPS >= end ? 0 : Math.max(0, i === 0 ? h - (9.81 * t * t) / 2 : t * Math.sqrt(2 * 9.81 * h) - (9.81 * t * t) / 2), 0])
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

  it.each([['real', 9.81], ['low', 1.62], ['reversed', -9.81]])('reports none of them in %s gravity', (_name, g) => {
    const base = g > 0 ? 0 : 8
    const up = Math.sign(g)
    const wrong = heights.flatMap((h) => {
      const v = Math.sqrt(2 * Math.abs(g) * h)
      const end = 24 + Math.round((2 * v * FPS) / Math.abs(g))
      const jump = keyed('ann', 24, end, (t) => [0, base + up * (24 + t * FPS >= end ? 0 : Math.max(0, v * t - (Math.abs(g) * t * t) / 2)), 0])
      const world = { world: { gravity: g }, room: tall, frames: end + 24 }
      const hand: Placed = { shape: { size: [0.45, 1.7, 0.3], attachPoints: { high: { position: [0.5, h, 0], rotationDeg: [0, 0, 0] } }, clipSpeeds: {} }, at: [0, base, 0] }
      const from: Vec3 = [g > 0 ? 0.5 : -0.5, base + up * h, 0]
      const cup: Placed = { shape: CUP, at: from, on: { entityId: 'ann', point: 'high' } }
      const dropped = [{ op: 'attach', entityId: 'cup', to: { entityId: 'ann', point: 'high' }, startFrame: 0, endFrame: 24 } as Operation, fall('cup', 24, from, g, base)]
      return [...details(check({ ann: person([0, base, 0]) }, [jump], world)).map((d) => `jump ${h} ${d}`), ...details(check({ ann: hand, cup }, dropped, { ...world, frames: 200 })).map((d) => `drop ${h} ${d}`)]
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
    const sit = (on?: { entityId: string; point: string }): Operation => ({ op: 'play_clip', entityId: 'ann', clip: 'sit', startFrame: 0, frames: 24, ...(on ? { on } : {}) })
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
    expect(details(check({ ann: person([0, 0, -6]) }, through, { room: { ...ROOM, openings: [{ wall: 'minZ', from: -0.5, to: 0.5, height: 2 }] } }))).toEqual([])
  })

  it('leaves out what a person holds and what is fixed in a wall', () => {
    const held: Placed = { shape: { ...CUP, size: [0.4, 0.4, 0.4] }, at: [0, 0, 0], on: { entityId: 'ann', point: 'hand_r' } }
    const door: Placed = { shape: { size: [0.9, 2, 0.05], attachPoints: {}, fixed: true }, at: [0, 0, -5] }
    expect(details(check({ ann: person([0, 0, 0]), held, door }))).toEqual([])
  })
})

describe('changes of state', () => {
  const box: Placed = { shape: { size: [0.3, 0.3, 0.3], attachPoints: {} }, at: [1, 0, 0], states: ['closed', 'open'] }
  const open = { op: 'change_state', entityId: 'box', state: 'open', startFrame: 24, endFrame: 36, actor: 'ann', hands: ['hand_r'] } as const satisfies Operation

  it('accepts one made by someone within reach who takes long enough', () => {
    expect(details(check({ box, ann: person([0.5, 0, 0]) }, [open]))).toEqual([])
  })

  it('reports one nobody makes, one without a hand, one too quick and one out of reach', () => {
    const near = { box, ann: person([0.5, 0, 0]) }
    const { actor: _a, hands: _h, ...byNobody } = open
    expect(details(check(near, [byNobody]))).toEqual(['box nobody'])
    expect(details(check(near, [{ ...byNobody, actor: 'ann' }]))).toEqual(['box noHands'])
    expect(check(near, [{ ...open, endFrame: 35 }]).problems).toEqual([expect.objectContaining({ detail: 'tooQuick', limit: 0.5, startFrame: 24, endFrame: 35 })])
    expect(check({ box, ann: person([-0.5, 0, 0]) }, [open]).problems).toEqual([expect.objectContaining({ detail: 'outOfReach', entityId: 'box', otherId: 'ann', limit: 0.9 })])
  })

  it('accepts a change to something its maker holds', () => {
    expect(details(check({ box: { ...box, on: { entityId: 'ann', point: 'hand_r' } }, ann: person([-3, 0, 0]) }, [open]))).toEqual([])
  })
})

describe('story reasons', () => {
  const reason = (over: Partial<Waiver>): Waiver => ({ id: 'w1', rule: 'support', entityId: 'ann', startFrame: 0, endFrame: 10, reason: 'she is a ghost', ...over })

  it('marks the problem it matches and keeps it in the list', () => {
    const r = check({ ann: person([0, 1, 0]) }, [], { waivers: [reason({})] })
    expect(r.problems).toEqual([expect.objectContaining({ detail: 'floats', waiver: reason({}) })])
    expect(r.staleWaivers).toEqual([])
  })

  it.each([['another rule', { rule: 'speed' }], ['another object', { entityId: 'bob' }]] as const)('is no longer needed when it is for %s', (_name, over) => {
    const r = check({ ann: person([0, 1, 0]) }, [], { waivers: [reason(over)] })
    expect(r.problems[0]!.waiver).toBeUndefined()
    expect(r.staleWaivers).toEqual([reason(over)])
  })

  it('is no longer needed for frames where nothing is wrong', () => {
    const r = check({ ann: person([0, 0, 0]) }, [], { waivers: [reason({})] })
    expect(r).toEqual({ problems: [], staleWaivers: [reason({})] })
  })
})
