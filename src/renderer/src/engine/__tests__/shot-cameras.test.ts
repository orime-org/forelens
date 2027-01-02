import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { beforeAll, expect, it, vi } from 'vitest'
import { prototypeScene } from '../../../../shared/samples/prototype.js'
import { SHOT_LIBRARY } from '../../../../shared/shot-library.js'
import { poseCamera } from '../camera-view.js'
import { peopleOf, placeShot, segmentOf, type PlacedShot, type ShotOf } from '../shot-cameras.js'
import { buildWorld, type World } from '../world.js'

const bundle = prototypeScene()
let world: World
beforeAll(async () => {
  const bytes = readFileSync(new URL('../assets/person.glb', import.meta.url))
  vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(function (this: GLTFLoader) {
    return this.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '')
  })
  world = buildWorld(bundle, { grid: false })
  await world.ready
})

const shot = bundle.cut.shots[0]!.shotId
const segment = segmentOf(bundle, shot)
const middle = Math.floor((segment.startFrame + segment.endFrame - 1) / 2)
const place = (id: string, of: Partial<ShotOf> = {}): PlacedShot => placeShot(world, bundle, shot, id, of)!
// Where the head and the feet of somebody are in the picture: 1 its top and right edge, -1 its bottom and left one.
const inPicture = (placed: PlacedShot, id: string, frame: number): { head: THREE.Vector3; feet: THREE.Vector3; ahead: number } => {
  world.show(frame)
  const seen = new THREE.PerspectiveCamera(50, bundle.width / bundle.height, 0.05, 200)
  poseCamera(seen, placed.camera, frame, 24)
  seen.updateMatrixWorld()
  const node = world.graph.nodes[id]!
  node.updateWorldMatrix(true, true)
  const head = node.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3())
  const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(node.getWorldQuaternion(new THREE.Quaternion()))
  return {
    ahead: seen.position.clone().sub(head).setY(0).normalize().dot(facing),
    head: head.clone().project(seen),
    feet: node.getWorldPosition(new THREE.Vector3()).project(seen),
  }
}

it('finds a camera for every shot of the library that is a place for one', () => {
  for (const { id } of SHOT_LIBRARY.filter((s) => s.place)) {
    const { camera } = place(id)
    expect([...camera.position, ...camera.target, camera.focalLength].every(Number.isFinite), id).toBe(true)
    for (const m of camera.moves ?? []) expect(m.position[1], id).toBeGreaterThan(0)
    if (camera.moves) expect(camera.moves.at(-1)!.frame, id).toBe(segment.endFrame - 1)
  }
  // Over a hundred shots, one after the other: seconds on a machine that has other work too.
}, 30_000)

it('shows somebody as large as the shot says', () => {
  const who = peopleOf(world, bundle, segment)[0]!
  const full = inPicture(place('full', { who }), who, middle)
  expect(full.head.y).toBeLessThan(1)
  expect(full.feet.y).toBeGreaterThan(-1)
  expect(full.head.y - full.feet.y).toBeGreaterThan(1.2)
  const close = inPicture(place('close', { who }), who, middle)
  expect(Math.abs(close.head.x)).toBeLessThan(0.3)
  expect(close.head.y).toBeLessThan(1)
  expect(close.feet.y).toBeLessThan(-3)
  expect(close.ahead).toBeGreaterThan(0.5)
  expect(inPicture(place('from-behind', { who }), who, middle).ahead).toBeLessThan(-0.5)
  expect(inPicture(place('leading', { who }), who, middle).ahead).toBeGreaterThan(0.5)
  const { position, target } = place('overhead', { who }).camera
  expect(position[1] - target[1]).toBeGreaterThan(2 * Math.hypot(position[0] - target[0], position[2] - target[2]))
})

it('looks at one past the shoulder of the other', () => {
  const [who, other] = peopleOf(world, bundle, segment) as [string, string]
  const placed = place('over-shoulder', { who, other })
  const [seen, near] = [inPicture(placed, who, middle), inPicture(placed, other, middle)]
  expect(Math.abs(seen.head.x)).toBeLessThan(0.3)
  expect(near.head.z).toBeLessThan(seen.head.z)
  // They stand at the side of the picture and leave the face free.
  expect(Math.abs(near.head.x)).toBeGreaterThan(0.35)
})

it('goes nearer in a push-in, evenly, and changes the lens in a dolly zoom', () => {
  const who = peopleOf(world, bundle, segment)[0]!
  const keys = place('push-in', { who }).camera.moves!
  const far = keys.map((m) => Math.hypot(...m.position.map((n, i) => n - m.target[i]!)))
  expect(far.at(-1)!).toBeLessThan(0.5 * far[0]!)
  // Up as she walks nearer and down as she sits, never up and down with her steps.
  const turns = keys.slice(2).filter((m, i) => (m.position[1] - keys[i + 1]!.position[1]) * (keys[i + 1]!.position[1] - keys[i]!.position[1]) < -1e-4)
  expect(turns.length).toBeLessThanOrEqual(1)
  const lenses = place('dolly-zoom', { who }).camera.moves!.map((m) => m.focalLength)
  expect(Math.abs(lenses.at(-1)! - lenses[0]!)).toBeGreaterThan(10)
})
