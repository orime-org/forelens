import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { ACTS } from '../../../../shared/acts.js'
import { BUILT_IN_PREFABS } from '../../../../shared/builtin-prefabs.js'
import { evaluateFrame } from '../../../../shared/evaluate.js'
import type { SceneBundle } from '../../../../shared/scene-file.js'
import { SceneFileSchema, toBundle } from '../../../../shared/scene-file.js'
import { REAL_WORLD } from '../../../../shared/world.js'
import { actsOf, doingAt } from '../acts.js'
import { buildWorld, type World } from '../world.js'

const bytesOf = (name: string): ArrayBuffer => {
  const b = readFileSync(new URL(`../assets/${name}`, import.meta.url))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
beforeAll(() => {
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader, url: string) {
    return this.parseAsync(bytesOf(url.includes('acts') ? 'acts.glb' : 'person.glb'), '')
  })
})

const phone = { kind: 'prop' as const, clips: [], states: [], attachPoints: {}, size: [0.07, 0.15, 0.01] as [number, number, number] }
const stage = (people: string[], tracks: Record<string, unknown[]>, held = false): SceneBundle =>
  toBundle(
    { fps: 24, width: 1280, height: 720, world: REAL_WORLD },
    SceneFileSchema.parse({
      id: 's',
      entities: {
        ...Object.fromEntries(people.map((id) => [id, { prefab: 'man', name: id }])),
        ...(held ? { thing: { prefab: 'phone', name: 'thing' } } : {}),
        chair: { prefab: 'chair', name: 'chair' },
      },
      startState: {
        transforms: {
          ...Object.fromEntries(people.map((id, i) => [id, { position: [0, 0, i * 0.75], yawDeg: i * 180 }])),
          ...(held ? { thing: { position: [0, 0, 0], yawDeg: 0 } } : {}),
          chair: { position: [3, 0, 0], yawDeg: 0 },
        },
        propStates: {},
        attachments: held ? { thing: { entityId: people[0], point: 'hand_r' } } : {},
      },
      tracks,
      cameras: [{ id: 'c', position: [4, 1.6, 3], target: [0, 1, 0], focalLength: 35, sensor: 'super35' }],
      editVersions: [{ id: 'v', name: 'v', shots: [{ shotId: 'a', cameraId: 'c', startFrame: 0, madeBy: 'model' }] }],
      finalCutId: 'v',
      sounds: [],
    }),
    { man: BUILT_IN_PREFABS.man!, chair: BUILT_IN_PREFABS.chair!, phone },
  )
const played = async (b: SceneBundle): Promise<World> => {
  const world = buildWorld(b)
  await world.ready
  return world
}
const at = (world: World, id: string, bone: string): THREE.Vector3 => world.graph.nodes[id]!.getObjectByName(bone)!.getWorldPosition(new THREE.Vector3())

it('has every movement the agents are told of, as long as they are told', async () => {
  const clips = [
    ...(await new GLTFLoader().parseAsync(bytesOf('acts.glb'), '')).animations,
    ...(await new GLTFLoader().parseAsync(bytesOf('person.glb'), '')).animations,
  ]
  for (const [name, { seconds }] of Object.entries(ACTS)) {
    const clip = clips.find((c) => c.name === name)
    expect(clip, name).toBeDefined()
    if (!['crouch', 'lie'].includes(name)) expect(Math.abs(clip!.duration - seconds), name).toBeLessThan(0.04)
  }
})

it('names what somebody can do when a clip is not one of them', () => {
  expect(() => stage(['a'], { a: [{ op: 'play_clip', entityId: 'a', clip: 'fly', startFrame: 0, frames: 10 }] })).toThrow(/knocked-down/)
})

describe('what is done over the way somebody stands, walks or sits', () => {
  it('leaves them seated', () => {
    const on = { entityId: 'chair', point: 'seat' }
    const b = stage(['a'], {
      a: [
        { op: 'play_clip', id: 'sit', entityId: 'a', clip: 'sit', on, startFrame: 1 },
        { op: 'play_clip', id: 'sip', entityId: 'a', clip: 'drink', after: { id: 'sit' } },
      ],
    })
    expect(evaluateFrame(b.scene, b.scene.lengthFrames - 1).a?.lastClip).toBe('sit')
  })

  it('leaves the legs walking, and takes along what the hand holds', async () => {
    const go = {
      op: 'go',
      entityId: 'a',
      startFrame: 0,
      path: [
        [0, 0, 0],
        [0, 0, 2],
      ],
    }
    const walk = await played(stage(['a'], { a: [go] }, true))
    const talk = await played(stage(['a'], { a: [go, { op: 'play_clip', entityId: 'a', clip: 'phone', startFrame: 0, frames: 60 }] }, true))
    for (const frame of [20, 27, 34]) {
      walk.show(frame)
      talk.show(frame)
      for (const foot of ['foot_l', 'foot_r']) expect(at(walk, 'a', foot).distanceTo(at(talk, 'a', foot))).toBeLessThan(0.01)
      const ear = at(talk, 'a', 'Head')
      expect(talk.graph.nodes.thing!.position.distanceTo(ear)).toBeLessThan(0.3)
      expect(walk.graph.nodes.thing!.position.distanceTo(ear)).toBeGreaterThan(0.4)
    }
  })
})

it('lands a blow on the frame the other one is struck', async () => {
  const b = stage(['a', 'b'], {
    a: [{ op: 'play_clip', entityId: 'a', clip: 'punch', startFrame: 10, frames: 40 }],
    b: [{ op: 'play_clip', entityId: 'b', clip: 'knocked-down', startFrame: 30 }],
  })
  const punch = actsOf(b.scene, 'a', 24, () => true)
  expect(punch[0]!.landsOn).toBe(30)
  expect(doingAt(punch, 30, 24)[0]!.second).toBeCloseTo(ACTS.punch.lands)
  const world = await played(b)
  const reach = (frame: number): number => {
    world.show(frame)
    return at(world, 'a', 'hand_r').z
  }
  expect(reach(30)).toBeGreaterThan(0.5)
  expect(reach(20)).toBeLessThan(0.3)
  world.show(b.scene.lengthFrames - 1)
  expect(at(world, 'b', 'Head').y).toBeLessThan(0.35)
})

it('lets a thing fly from the hand that throws it', async () => {
  const keys = [24, 30].map((frame, i) => ({ frame, position: [-0.25, 1.5, 1 + i], yawDeg: 0 }))
  const b = stage(
    ['a'],
    {
      a: [{ op: 'play_clip', entityId: 'a', clip: 'throw', startFrame: 12 }],
      thing: [
        { op: 'attach', entityId: 'thing', to: { entityId: 'a', point: 'hand_r' }, startFrame: 0, endFrame: 24 },
        { op: 'move', entityId: 'thing', keys },
      ],
    },
    true,
  )
  const world = await played(b)
  const on = (frame: number): { thing: THREE.Vector3; hand: THREE.Vector3 } => {
    world.show(frame)
    return { thing: world.graph.nodes.thing!.position.clone(), hand: at(world, 'a', 'hand_r') }
  }
  // In the hand until it opens, however fast that goes.
  for (let frame = 18; frame < 24; frame++) expect(on(frame).thing.distanceTo(on(frame).hand), `frame ${frame}`).toBeLessThan(0.2)
  // From there it flies on at once, without a jump to where the scene has its flight begin and without hanging in the air.
  for (let frame = 24; frame < 30; frame++) {
    const step = on(frame + 1).thing.z - on(frame).thing.z
    expect(step, `frame ${frame}`).toBeGreaterThan(0.1)
    expect(step, `frame ${frame}`).toBeLessThan(0.4)
  }
  expect(on(24).thing.distanceTo(on(23).thing)).toBeLessThan(0.3)
})
