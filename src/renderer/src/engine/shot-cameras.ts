import * as THREE from 'three'
import type { Camera } from '../../../shared/camera.js'
import { resolveSegments, type Segment } from '../../../shared/edit-version.js'
import { evaluateFrame } from '../../../shared/evaluate.js'
import type { Vec3 } from '../../../shared/operations.js'
import { sizeAt } from '../../../shared/pose.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { SHOT_LIBRARY, type Placing, type Stance } from '../../../shared/shot-library.js'
import { SENSORS, SHOT_SIZES, verticalFov } from '../../../shared/vendor/blockout/camera.js'
import { corners } from './set-corners.js'
import type { World } from './world.js'

// Where the camera of a shot of the library stands in this scene: worked out from where the people are, where they face
// and what is around them, so that the user sees their own scene shot that way and an agent gets the very same camera.

// Who or what a shot is of, by id; `other` is the second person of a shot of two.
export interface ShotOf {
  who: string | null
  other: string | null
}
export interface PlacedShot extends ShotOf {
  camera: Camera
  // What still stands before them from the best place there is; 'wall' for the walls of the room.
  behind: string[]
}

const UP = new THREE.Vector3(0, 1, 0)
const deg = THREE.MathUtils.degToRad
// Metres a camera keeps from walls and from the ground.
const ROOM_AIR = 0.12
const GROUND_AIR = 0.15
// How far round the camera may go, and how much nearer with a shorter lens, to see past what is in the way.
const ROUNDS = [0, 20, -20, 40, -40, 60, -60]
const NEARER = [1, 0.65, 0.4]

interface Body {
  base: THREE.Vector3
  crown: THREE.Vector3
  eyes: THREE.Vector3
  ahead: THREE.Vector3
  height: number
  hand: THREE.Vector3
}
interface Place {
  from: THREE.Vector3
  at: THREE.Vector3
  lens: number
}
type Placed = (frame: number) => Place

export const segmentOf = (bundle: SceneBundle, shotId: string): Segment => {
  const found = resolveSegments(bundle.cut, bundle.scene.lengthFrames).find((s) => s.shotId === shotId)
  if (!found) throw new Error(`the final cut has no shot ${shotId}`)
  return found
}

// Everybody of the scene, those the shot shows first and largest at the front.
export function peopleOf(world: World, bundle: SceneBundle, segment: Segment): string[] {
  const frame = middleOf(segment)
  world.show(frame)
  const camera = world.cameras[segment.cameraId]!
  const shown = (id: string): number => {
    const body = bodyOf(world, bundle, id, frame)
    const on = body.eyes.clone().project(camera)
    const inside = on.z < 1 && Math.abs(on.x) < 1.1 && Math.abs(on.y) < 1.3
    return (inside ? 0 : 1000) + camera.position.distanceTo(body.eyes) * (1 + Math.abs(on.x))
  }
  return Object.entries(bundle.scene.entities)
    .filter(([, e]) => e.kind === 'character')
    .map(([id]) => ({ id, far: shown(id) }))
    .sort((a, b) => a.far - b.far)
    .map((p) => p.id)
}

const middleOf = (s: Segment): number => Math.floor((s.startFrame + s.endFrame - 1) / 2)

function bodyOf(world: World, bundle: SceneBundle, id: string, frame: number): Body {
  const node = world.graph.nodes[id]!
  const shape = bundle.shapes[id]!
  node.updateWorldMatrix(true, true)
  const base = node.getWorldPosition(new THREE.Vector3())
  const tall = sizeAt(shape, evaluateFrame(bundle.scene, frame)[id]!)[1]
  const bone = (name: string): THREE.Vector3 | undefined => node.getObjectByName(name)?.getWorldPosition(new THREE.Vector3())
  const grown = shape.size[1] / 1.78
  // The bone of the head sits where it joins the neck.
  const crown = bone('Head')?.addScaledVector(UP, 0.26 * grown) ?? node.localToWorld(new THREE.Vector3(0, tall, 0))
  const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(node.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize()
  const point = shape.attachPoints.hand_r?.position
  return {
    base,
    crown,
    eyes: crown.clone().addScaledVector(UP, -0.13 * grown),
    ahead,
    height: shape.size[1],
    hand: bone('hand_r') ?? (point ? node.localToWorld(new THREE.Vector3(...point)) : crown.clone().lerp(base, 0.5)),
  }
}

export function placeShot(world: World, bundle: SceneBundle, shotId: string, libraryId: string, of: Partial<ShotOf> = {}): PlacedShot | null {
  const placing = SHOT_LIBRARY.find((s) => s.id === libraryId)?.place
  if (!placing) return null
  const segment = segmentOf(bundle, shotId)
  const now = bundle.cameras.find((c) => c.id === segment.cameraId)!
  const middle = middleOf(segment)
  const [start, end] = [segment.startFrame, segment.endFrame - 1]
  const people = peopleOf(world, bundle, segment)
  const thing = placing.of === 'thing'
  const who =
    of.who && bundle.scene.entities[of.who] && (bundle.scene.entities[of.who]!.kind === 'character') !== thing
      ? of.who
      : thing
        ? nearestThing(world, bundle, people[0], middle)
        : (people[0] ?? null)
  const others = people.filter((p) => p !== who)
  const near = (id: string): number => world.graph.nodes[id]!.position.distanceTo(world.graph.nodes[who!]!.position)
  const other = of.other && others.includes(of.other) ? of.other : who ? (others.sort((a, b) => near(a) - near(b))[0] ?? null) : null
  if (!who && placing.of !== 'set' && placing.of !== 'corner') return null
  if (!other && (placing.of === 'shoulder' || placing.of === 'profile')) return null

  const aspect = bundle.width / bundle.height
  const { sensor } = now
  const tan = (lens: number): number => Math.tan(verticalFov(sensor, lens, aspect) / 2)
  // The lens that shows this many metres from top to bottom at a distance.
  const lensFor = (metres: number, distance: number): number => (Math.min(SENSORS[sensor].height, SENSORS[sensor].width / aspect) * distance) / metres
  const bodies = new Map<string, Body>()
  const stood = (id: string, frame: number): Body => {
    const key = `${id} ${frame}`
    if (!bodies.has(key)) {
      world.show(frame)
      bodies.set(key, bodyOf(world, bundle, id, frame))
    }
    return bodies.get(key)!
  }
  // Where somebody is, evened out over a second: a camera that goes along does not bob with every step.
  const body = (id: string, frame: number): Body => {
    const here = stood(id, frame)
    const around = [-3, -2, -1, 0, 1, 2, 3].map((n) => stood(id, THREE.MathUtils.clamp(Math.round(frame + (n * bundle.fps) / 6), start, end)))
    const mean = (of: (b: Body) => THREE.Vector3): THREE.Vector3 => around.reduce((sum, b) => sum.add(of(b)), new THREE.Vector3()).divideScalar(around.length)
    return { ...here, base: mean((b) => b.base), crown: mean((b) => b.crown), eyes: mean((b) => b.eyes), hand: here.hand }
  }
  world.show(middle)
  const seenFrom = world.cameras[segment.cameraId]!.position.clone()
  // The side of a line the camera is on now, so that the shots beside this one keep their left and right.
  const sideOf = (at: THREE.Vector3, along: THREE.Vector3): 1 | -1 => (seenFrom.clone().sub(at).dot(new THREE.Vector3().crossVectors(UP, along)) >= 0 ? 1 : -1)

  const goes = who !== null && !thing && body(who, start).base.distanceTo(body(who, end).base) > 0.3
  const progress = (frame: number): number => (end > start ? (frame - start) / (end - start) : 0)
  const tries: { placed: Placed; cost: number }[] = []

  if (placing.of === 'person' || placing.of === 'whip') {
    const p: Extract<Placing, { of: 'person' }> = placing.of === 'person' ? placing : { of: 'person', from: { size: 'MS', lens: 32, round: 35, up: 0 } }
    const side = sideOf(body(who!, middle).base, body(who!, middle).ahead)
    const last = { ...p.from, ...p.to }
    const mix = (a: number, b: number, u: number): number => a + (b - a) * u
    const tall = (size: Stance['size']): number => SHOT_SIZES[size].visibleFraction / SHOT_SIZES[size].fillFraction
    for (const sign of [side, -side])
      for (const turn of ROUNDS)
        for (const nearer of NEARER) {
          const placed: Placed = (frame) => {
            const u = p.quick ? THREE.MathUtils.smoothstep(frame, start + (end - start) * 0.45, start + (end - start) * 0.45 + bundle.fps / 3) : progress(frame)
            // A camera that comes nearer or goes round does so to them, wherever they have got to.
            const [stands, seen] = [body(who!, p.follow || p.to || p.at ? frame : middle), body(who!, goes ? frame : middle)]
            const metres = seen.height * Math.exp(mix(Math.log(tall(p.from.size)), Math.log(tall(last.size)), u))
            const aim = (b: Body): THREE.Vector3 => {
              if (p.at === 'hand') return b.hand.clone()
              if (p.at === 'feet') return b.base.clone().addScaledVector(UP, metres * 0.4)
              // The middle of what shows of them, from the crown down; of the eyes alone, the eyes.
              return metres < 0.2 * b.height
                ? b.eyes.clone().addScaledVector(UP, metres * -0.1)
                : b.crown.clone().addScaledVector(UP, -Math.min(metres * 0.45, (b.crown.y - b.base.y) / 2))
            }
            const lens = mix(p.from.lens, last.lens, u) * nearer
            const distance = metres / (2 * tan(lens))
            const facing = Math.atan2(body(who!, middle).ahead.x, body(who!, middle).ahead.z)
            const [round, up] = [facing + sign * deg(mix(p.from.round, last.round, u) + turn), deg(mix(p.from.up, last.up, u))]
            const at = aim(seen)
            const from = aim(stands).add(
              new THREE.Vector3(Math.sin(round) * Math.cos(up), Math.sin(up), Math.cos(round) * Math.cos(up)).multiplyScalar(distance),
            )
            if (p.shaky) {
              const s = frame / bundle.fps
              from.add(new THREE.Vector3(Math.sin(s * 5.1), Math.sin(s * 7.3 + 1), Math.sin(s * 4.3 + 2)).multiplyScalar(0.012))
              at.add(new THREE.Vector3(Math.sin(s * 6.1 + 3), Math.sin(s * 8.7), Math.sin(s * 5.3 + 1)).multiplyScalar(0.018 * distance))
            }
            if (placing.of === 'whip') {
              const swung = THREE.MathUtils.smoothstep(frame, start + (end - start) * 0.4, start + (end - start) * 0.4 + bundle.fps / 4)
              const first = other ? body(other, middle).eyes : from.clone().add(at.clone().sub(from).applyAxisAngle(UP, deg(80)))
              // Swung round the camera, not drawn straight across, or it would look through what lies between.
              const [a, b] = [first.clone().sub(from), at.clone().sub(from)]
              const angle = new THREE.Vector2(a.x, a.z).angleTo(new THREE.Vector2(b.x, b.z)) * (a.z * b.x - a.x * b.z >= 0 ? 1 : -1)
              at.copy(from).add(a.setLength(mix(a.length(), b.length(), swung)).applyAxisAngle(UP, angle * swung))
              at.y = mix(first.y, aim(seen).y, swung)
            }
            return { from, at, lens }
          }
          tries.push({ placed, cost: Math.abs(turn) / 20 + (1 - nearer) * 6 + (sign === side ? 0 : 4) })
        }
  } else if (placing.of === 'shoulder') {
    // The camera is this far beside the one it looks past, and their near shoulder this far beside its line of sight.
    const [aside, shoulder, metres] = [0.34, 0.13, 0.36 * bundle.shapes[who!]!.size[1]]
    // The shoulder stands at this share of the way from the middle of the picture to its edge.
    const share = 0.6
    for (const flip of [1, -1])
      for (const nearer of NEARER) {
        const placed: Placed = (frame) => {
          const [front, back] = [body(who!, goes ? frame : middle), body(other!, goes ? frame : middle)]
          const line = back.eyes.clone().sub(front.eyes).setY(0)
          const apart = line.length()
          const away = line.normalize()
          const side = sideOf(front.base, away) * flip
          // The further they are from each other, the further behind the shoulder: only so are both in a picture this near.
          const wide = (share * aspect * metres) / 2
          const behind = THREE.MathUtils.clamp((wide > shoulder ? (shoulder * apart) / (wide - shoulder) : 2) * nearer, 0.45, 2.2)
          const from = back.eyes
            .clone()
            .addScaledVector(away, behind)
            .addScaledVector(new THREE.Vector3().crossVectors(UP, away), side * aside)
          from.y = Math.max(back.eyes.y, front.eyes.y - 0.3) + 0.06
          const longest = lensFor((2 * shoulder) / (share * aspect), behind)
          return {
            from,
            at: front.eyes.clone().addScaledVector(UP, -0.08),
            lens: THREE.MathUtils.clamp(lensFor(metres, from.distanceTo(front.eyes)), 20, Math.max(20, longest)),
          }
        }
        tries.push({ placed, cost: (1 - nearer) * 3 + (flip === 1 ? 0 : 4) })
      }
  } else if (placing.of === 'profile') {
    for (const flip of [1, -1])
      for (const nearer of NEARER) {
        const placed: Placed = (frame) => {
          const [a, b] = [body(who!, goes ? frame : middle), body(other!, goes ? frame : middle)]
          const at = a.eyes.clone().add(b.eyes).multiplyScalar(0.5).addScaledVector(UP, -0.12)
          const line = b.eyes.clone().sub(a.eyes)
          const metres = Math.max(0.7, (line.length() + 0.9) / aspect, Math.abs(line.y) + 0.6)
          line.setY(0).normalize()
          const lens = 45 * nearer
          return {
            from: at.clone().addScaledVector(new THREE.Vector3().crossVectors(UP, line), (sideOf(at, line) * flip * metres) / (2 * tan(lens))),
            at,
            lens,
          }
        }
        tries.push({ placed, cost: (1 - nearer) * 6 + (flip === 1 ? 0 : 4) })
      }
  } else if (placing.of === 'eyes') {
    const placed: Placed = (frame) => {
      const self = body(who!, frame)
      const seen = other ? body(other, frame).eyes : self.eyes.clone().addScaledVector(self.ahead, 3)
      return { from: self.eyes.clone().addScaledVector(seen.clone().sub(self.eyes).normalize(), 0.18), at: seen, lens: 28 }
    }
    tries.push({ placed, cost: 0 })
  } else if (placing.of === 'thing') {
    const box = new THREE.Box3().setFromObject(world.graph.nodes[who!]!)
    const [size, at] = [box.getSize(new THREE.Vector3()), box.getCenter(new THREE.Vector3())]
    const metres = Math.max(0.08, 1.6 * Math.max(size.y, Math.hypot(size.x, size.z) / aspect))
    const towards = Math.atan2(seenFrom.x - at.x, seenFrom.z - at.z)
    for (const turn of [...ROUNDS, 90, -90, 180])
      for (const up of [30, 55, 10]) {
        const from = new THREE.Vector3(Math.sin(towards + deg(turn)) * Math.cos(deg(up)), Math.sin(deg(up)), Math.cos(towards + deg(turn)) * Math.cos(deg(up)))
        const lens = metres > 1.5 ? 35 : 70
        tries.push({
          placed: () => ({
            from: from
              .clone()
              .multiplyScalar(metres / (2 * tan(lens)))
              .add(at),
            at,
            lens,
          }),
          cost: Math.abs(turn) / 20 + Math.abs(up - 30) / 10,
        })
      }
  } else {
    const things = Object.entries(world.graph.nodes).flatMap(([id, node]) =>
      bundle.scene.entities[id]!.kind === 'character' ? [] : [{ node, box: new THREE.Box3().setFromObject(node) }],
    )
    corners(things, bundle).forEach(({ from, at }, i) =>
      tries.push({
        placed: () => ({
          from,
          at: placing.of === 'corner' && who ? body(who, middle).crown.clone().lerp(body(who, middle).base, 0.4) : at,
          lens: placing.of === 'corner' ? 18 : 20,
        }),
        cost: i,
      }),
    )
  }

  // From the wished place outwards, the first from where nothing stands before them all through the shot.
  const free = clearance(world, bundle, [who, ...(placing.of === 'shoulder' || placing.of === 'profile' || placing.of === 'whip' ? [other] : [])])
  const moments = [...new Set([start, middle, end])]
  let best: { placed: Placed; behind: string[] } | null = null
  for (const { placed } of tries.sort((a, b) => a.cost - b.cost)) {
    const behind = placing.of === 'set' || placing.of === 'corner' ? [] : moments.flatMap((frame) => free(frame, placed(frame)))
    if (!best || behind.length < best.behind.length) best = { placed, behind }
    if (behind.length === 0) break
  }
  if (!best) return null
  return {
    who,
    other,
    camera: written(
      now,
      best.placed,
      start,
      end,
      placing.of === 'person' && placing.shaky ? 4 : Math.max(4, Math.ceil((end - start) / 12)),
      GROUND_AIR + lowest(bundle),
    ),
    behind: [...new Set(best.behind)].map((id) => (id === 'wall' ? id : (bundle.names[id] ?? id))),
  }
}

const lowest = (bundle: SceneBundle): number => bundle.room?.min[1] ?? 0

// The camera as a scene file has it: still, or with its place on frames all through the shot.
function written(now: Camera, placed: Placed, start: number, end: number, every: number, floor: number): Camera {
  const round = (v: THREE.Vector3): Vec3 => v.toArray().map((n) => Math.round(n * 1000) / 1000) as Vec3
  const frames = [...Array.from({ length: Math.ceil((end - start) / every) }, (_, i) => start + i * every), end].filter((f, i, all) => all.indexOf(f) === i)
  const keys = frames.map((frame) => {
    const { from, at, lens } = placed(frame)
    return { frame, position: round(from.setY(Math.max(from.y, floor))), target: round(at), focalLength: Math.round(lens * 10) / 10 }
  })
  const first = keys[0]!
  const still = keys.every(
    (k) =>
      Math.hypot(...k.position.map((n, i) => n - first.position[i]!)) < 0.02 &&
      Math.hypot(...k.target.map((n, i) => n - first.target[i]!)) < 0.02 &&
      k.focalLength === first.focalLength,
  )
  const { position, target, focalLength } = first
  return { id: now.id, sensor: now.sensor, position, target, focalLength, ...(still || keys.length < 2 ? {} : { moves: keys }) }
}

// What stands between a camera and the people it is there for, one entry for each line of sight that is cut.
function clearance(world: World, bundle: SceneBundle, of: (string | null)[]): (frame: number, place: Place) => string[] {
  const ray = new THREE.Raycaster()
  let [shown, solid]: [number, { mesh: THREE.Mesh; id: string }[]] = [-1, []]
  const gather = (frame: number): void => {
    if (shown === frame) return
    shown = frame
    world.show(frame)
    world.graph.root.updateWorldMatrix(true, true)
    const at = evaluateFrame(bundle.scene, frame)
    // What they hold or wear goes with them.
    const theirs = (id: string): boolean => of.includes(id) || (!!at[id]?.attachedTo && theirs(at[id]!.attachedTo!.entityId))
    solid = []
    const add = (o: THREE.Object3D, id: string): void => {
      // Hidden parts, such as the other states of a thing, are not there; a person's hidden pillar stands for them.
      if (!o.visible && o.name !== 'pillar') return
      if (
        o instanceof THREE.Mesh &&
        !(o instanceof THREE.SkinnedMesh) &&
        !(Array.isArray(o.material) ? o.material : [o.material as THREE.Material]).some((m) => m.transparent)
      )
        solid.push({ mesh: o as THREE.Mesh, id })
      for (const child of o.children) add(child, id)
    }
    const nodes = new Map(Object.entries(world.graph.nodes).map(([id, node]) => [node as THREE.Object3D, id]))
    for (const child of world.graph.root.children) {
      const id = nodes.get(child)
      if (child.name !== 'ground-grid' && !(id && theirs(id))) add(child, id ?? 'wall')
    }
  }
  return (frame, { from, at }) => {
    gather(frame)
    const { room } = bundle
    if (room && [0, 1, 2].some((i) => from.getComponent(i) < room.min[i]! + (i === 1 ? 0 : ROOM_AIR) || from.getComponent(i) > room.max[i]! - ROOM_AIR))
      return Array<string>(4).fill('wall')
    const inside = solid.find(({ mesh, id }) => {
      if (id === 'wall') return false
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      return mesh.geometry.boundingBox!.distanceToPoint(mesh.worldToLocal(from.clone())) < 0.03
    })
    if (inside) return Array<string>(4).fill(inside.id)
    const across = new THREE.Vector3().crossVectors(at.clone().sub(from), UP).setLength(0.12)
    return [at, at.clone().add(across), at.clone().sub(across)].flatMap((point) => {
      const way = point.clone().sub(from)
      ray.set(from, way.clone().normalize())
      ray.far = way.length() - 0.15
      const hit = ray.intersectObjects(
        solid.map((s) => s.mesh),
        false,
      )[0]
      return hit ? [solid.find((s) => s.mesh === hit.object)!.id] : []
    })
  }
}

// The thing somebody holds, or else the small one nearest to them that they do not wear.
function nearestThing(world: World, bundle: SceneBundle, person: string | undefined, frame: number): string | null {
  const at = evaluateFrame(bundle.scene, frame)
  const things = Object.entries(bundle.scene.entities)
    .filter(([, e]) => e.kind !== 'character')
    .map(([id]) => id)
  const held = things.find((id) => person && at[id]?.attachedTo?.entityId === person && /hand/.test(at[id]!.attachedTo!.point))
  const here = person ? world.graph.nodes[person]!.position : new THREE.Vector3()
  const far = (id: string): number => world.graph.nodes[id]!.position.distanceTo(here) + 2 * Math.max(...bundle.shapes[id]!.size)
  return (
    held ??
    things
      .filter((id) => !at[id]?.attachedTo || bundle.scene.entities[at[id]!.attachedTo!.entityId]?.kind !== 'character')
      .sort((a, b) => far(a) - far(b))[0] ??
    null
  )
}
