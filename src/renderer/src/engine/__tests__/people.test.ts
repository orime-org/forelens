import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { readingSample } from '../../../../shared/samples/reading.js'
import { bendLimb, holdsOf, lowPose, strength, strideAt } from '../people.js'

describe('the legs of a walking person', () => {
  const go = (z: number, yawDeg = 0) => [
    {
      op: 'move' as const,
      entityId: 'a',
      keys: [
        { frame: 0, position: [0, 0, 0] as [number, number, number], yawDeg },
        { frame: 20, position: [0, 0, z] as [number, number, number], yawDeg },
      ],
    },
  ]
  it('move with the ground covered and stop with it', () => {
    expect(strideAt(go(2), 10)).toBeCloseTo(1)
    expect(strideAt(go(2), 50)).toBeCloseTo(2)
  })
  it('go backwards when the person does', () => {
    expect(strideAt(go(-2), 20)).toBeCloseTo(-2)
    expect(strideAt(go(-2, 180), 20)).toBeCloseTo(2)
  })
  it('do not take a step for a jump between two moves', () => {
    expect(strideAt([...go(2), { op: 'move', entityId: 'a', keys: [{ frame: 30, position: [9, 0, 9], yawDeg: 0 }] }], 40)).toBeCloseTo(2)
  })
})

it('lowers a body the way its clip is named, and lays it down when it is on the floor', () => {
  expect([lowPose('sit', 0.73), lowPose('read', 0.73), lowPose('kneel-down', 0.7), lowPose('sleep', 0.6), lowPose('rest', 0.2)]).toEqual([
    'sit',
    'sit',
    'crouch',
    'lie',
    'lie',
  ])
})

it('finds what the hands of the reading scene are on', () => {
  const { scene } = readingSample()
  const { hand_l, hand_r } = holdsOf(scene, 'lin')
  // Her right hand reaches for the letter, holds it from then on and opens it; her left helps to open it.
  expect(hand_r.map((h) => h.at)).toEqual([{ entityId: 'letter' }, { entityId: 'letter' }, { entityId: 'letter' }])
  expect(hand_r.some((h) => h.to === Infinity)).toBe(true)
  expect(hand_l).toHaveLength(1)
  expect(holdsOf(scene, 'mei').hand_r).toMatchObject([{ at: { entityId: 'door' } }])
})

it('takes a hand from one thing straight to the next, and to the side of the body when nothing follows soon', () => {
  const { scene } = readingSample()
  const reach = (startFrame: number) => ({
    op: 'reach' as const,
    entityId: 'lin',
    limb: 'hand_l' as const,
    startFrame,
    frames: 20,
    target: { position: [0, 1, 0] as [number, number, number] },
  })
  const between = (second: number): number[] => {
    const { hand_l } = holdsOf({ ...scene, tracks: { lin: [reach(0), reach(second)] } }, 'lin')
    return Array.from({ length: second - 12 }, (_, i) => hand_l.reduce((n, h) => n + strength(h, 12 + i), 0))
  }
  expect(Math.min(...between(30))).toBeCloseTo(1)
  expect(Math.min(...between(80))).toBe(0)
})

describe('a bent limb', () => {
  const arm = (): [THREE.Object3D, THREE.Object3D, THREE.Object3D] => {
    const [a, b, c] = [new THREE.Object3D(), new THREE.Object3D(), new THREE.Object3D()]
    new THREE.Group().add(a.add(b.add(c)))
    b.position.y = -0.3
    c.position.set(0, -0.25, 0.02)
    a.parent!.updateMatrixWorld(true)
    return [a, b, c]
  }
  it('puts its end on what it reaches for, its bones keeping their length', () => {
    const [a, b, c] = arm()
    bendLimb([a, b, c], new THREE.Vector3(0.1, -0.2, 0.3), 1)
    const at = (o: THREE.Object3D): THREE.Vector3 => o.getWorldPosition(new THREE.Vector3())
    expect(at(c).distanceTo(new THREE.Vector3(0.1, -0.2, 0.3))).toBeLessThan(1e-3)
    expect(at(b).length()).toBeCloseTo(0.3)
  })
  it('points at what is out of reach', () => {
    const limb = arm()
    bendLimb(limb, new THREE.Vector3(0, 0, 5), 1)
    const end = limb[2].getWorldPosition(new THREE.Vector3())
    expect(end.normalize().z).toBeGreaterThan(0.99)
  })
})
