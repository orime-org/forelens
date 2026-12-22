import * as THREE from 'three'
import type { EntityFrame } from '../../../shared/evaluate.js'
import { wallAt, WALLS, wallPieces, type RoomBounds, type Wall } from '../../../shared/room.js'
import type { SceneModel } from '../../../shared/scene-file.js'
import { loadModel } from './models.js'
import type { SceneData, Vec3 } from '../../../shared/operations.js'
import { REAL_WORLD } from '../../../shared/world.js'
import { poses, sizeAt } from '../../../shared/pose.js'
import type { Shape, Shapes } from '../../../shared/prefab.js'

export type { Shape, Shapes }

export interface SceneGraph {
  root: THREE.Group
  nodes: Record<string, THREE.Group>
  shapes: Shapes
  // The project's gravity: it decides which way up everything stands.
  gravity: number
  // Settles when every model file of the scene has been read and placed.
  ready: Promise<void>
}

// Fixed, well-separated colours so a prompt can name each entity by colour.
const PALETTE = [0x1f77b4, 0xd62728, 0x2ca02c, 0xff7f0e, 0x9467bd, 0x17becf, 0xe377c2, 0xbcbd22, 0x8c564b, 0x7f7f7f, 0x00429d, 0xffd700]

const hslHex = (h: number, s: number, l: number): number => {
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number): number => {
    const k = (n + h * 12) % 12
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255)
  }
  return (channel(0) << 16) | (channel(8) << 8) | channel(4)
}

// Extra colours to pick from once the palette runs out: 36 hues, three lightnesses, two saturations.
const CANDIDATES = Array.from({ length: 36 }, (_, h) => [0.3, 0.5, 0.7].flatMap((l) => [0.7, 0.4].map((s) => hslHex(h / 36, s, l)))).flat()

const distance = (a: number, b: number): number => Math.hypot((a >> 16) - (b >> 16), ((a >> 8) & 0xff) - ((b >> 8) & 0xff), (a & 0xff) - (b & 0xff))

// The palette first, then each time the candidate farthest from every colour already given, so no two look alike.
export function entityColors(count: number): number[] {
  const colors = PALETTE.slice(0, count)
  while (colors.length < count) {
    const nearest = (c: number): number => Math.min(...colors.map((u) => distance(c, u)))
    const next = CANDIDATES.reduce((best, c) => (nearest(c) > nearest(best) ? c : best))
    if (nearest(next) === 0) throw new Error(`a scene can show at most ${PALETTE.length + CANDIDATES.length} entities in distinct colours`)
    colors.push(next)
  }
  return colors
}

// How a person is drawn: a figure the user recognises in the preview, or the pillar of the white-model video a video
// model is given, since a figure with limbs gets its stiff motion copied.
export type PeopleAs = 'figure' | 'pillar'

export function buildSceneGraph(scene: SceneData, shapes: Shapes, room?: RoomBounds, gravity = REAL_WORLD.gravity, models: SceneModel[] = [], people: PeopleAs = 'figure'): SceneGraph {
  const root = new THREE.Group()
  root.add(groundGrid())
  const loading = models.map((model) => {
    const holder = modelHolder(model)
    root.add(holder)
    return loadModel(model.file).then((loaded) => void (loaded && holder.add(loaded)))
  })
  if (room) root.add(roomMeshes(room))
  const nodes: Record<string, THREE.Group> = {}
  const colors = entityColors(Object.keys(scene.entities).length)
  Object.entries(scene.entities).forEach(([id, entity], i) => {
    const shape = shapes[id]
    if (!shape) throw new Error(`no shape for entity ${id}`)
    const material = new THREE.MeshStandardMaterial({ color: colors[i]! })
    const node = new THREE.Group()
    node.name = id
    if (entity.kind === 'character' && shape.body !== 'box') node.add(...personMeshes(shape.size, material, people))
    else if (entity.states.length === 0) node.add(boxMesh('box', shape.size, material))
    else for (const state of entity.states) node.add(boxMesh(`state:${state}`, shape.stateSizes?.[state] ?? shape.size, material))
    root.add(node)
    nodes[id] = node
  })
  return { root, nodes, shapes, gravity, ready: Promise.all(loading).then(() => undefined) }
}

// The whole 3D space: a ground grid one metre to a square, which shows depth by growing finer into the distance. A room
// stands on it; the grid sits a millimetre under the room's floor so the floor covers it inside and it shows outside.
function groundGrid(): THREE.Object3D {
  const grid = new THREE.GridHelper(200, 200, 0x707070, 0x3d3d3d)
  grid.name = 'ground-grid'
  grid.position.y = -0.001
  return grid
}

// Where a model stands in the scene; its file's contents are added once read.
function modelHolder(model: SceneModel): THREE.Group {
  const holder = new THREE.Group()
  holder.name = `model:${model.id}`
  holder.position.set(...model.position)
  holder.rotation.set(...(model.rotation.map((d) => THREE.MathUtils.degToRad(d)) as [number, number, number]))
  holder.scale.set(...model.scale)
  return holder
}

// Grey-box room. Every surface faces inwards, so a camera standing outside looks straight through the nearest wall.
// The turn that makes each wall's plane face into the room.
const WALL_FACING: Record<Wall, number> = { minZ: 0, maxZ: Math.PI, minX: Math.PI / 2, maxX: -Math.PI / 2 }
const ROOM_GREY = { floor: 0x3d3d3d, wall: 0x313131, ceiling: 0x4e4e4e }

function roomMeshes(bounds: RoomBounds): THREE.Group {
  const { min, max } = bounds
  const [w, d] = [max[0] - min[0], max[2] - min[2]]
  const [cx, cz] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2]
  const plane = (name: string, width: number, height: number, color: number): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ color }))
    m.name = name
    return m
  }
  const room = new THREE.Group()
  room.name = 'room'
  const floor = plane('floor', w, d, ROOM_GREY.floor)
  floor.rotation.x = -Math.PI / 2
  floor.position.set(cx, min[1], cz)
  const ceiling = plane('ceiling', w, d, ROOM_GREY.ceiling)
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.set(cx, max[1], cz)
  for (const { wall, span, rise } of wallPieces(bounds)) {
    const piece = plane('wall', span[1] - span[0], rise[1] - rise[0], ROOM_GREY.wall)
    const mid = (span[0] + span[1]) / 2
    const at = wallAt(bounds, wall)
    piece.position.set(WALLS[wall].along === 0 ? mid : at, (rise[0] + rise[1]) / 2, WALLS[wall].along === 0 ? at : mid)
    piece.rotation.y = WALL_FACING[wall]
    room.add(piece)
  }
  room.add(floor, ceiling)
  return room
}

// The cone sits at eye height, this fraction of the body height.
const EYE_HEIGHT = 0.92

function personMeshes([w, h, d]: Vec3, material: THREE.Material, people: PeopleAs): THREE.Object3D[] {
  const radius = Math.min(w, d) / 2
  // placePillar fits either body to the current body height: the pillar, one unit high, is scaled; the figure bends.
  const body = people === 'pillar' ? new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 16), material) : figure([w, h, d], material)
  body.name = 'pillar'
  // The cone points where the person faces (+Z); on the pillar it is a long beak, so the facing reads at any distance.
  const length = people === 'pillar' ? radius * 3 : radius * 1.2
  const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.45, length, 12), material)
  cone.name = 'cone'
  cone.rotation.x = Math.PI / 2
  cone.position.z = radius + length / 2
  placePillar(body, cone, h)
  return [body, cone]
}

// Where the figure bends, in body heights: the hips from the floor, and half a leg.
const HIPS = 0.48
const HALF_LEG = HIPS / 2

// A plain figure in metres, its origin at the hips: head, body, arms, and legs that bend at the hip and the knee, so
// the user tells the actors apart in the preview and sees who sits.
function figure([w, h, d]: Vec3, material: THREE.Material): THREE.Group {
  const part = (size: Vec3, at: Vec3): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
    mesh.position.set(...at)
    return mesh
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), material)
  head.scale.set(w * 0.24, h * 0.065, d * 0.4)
  head.position.y = h * (0.935 - HIPS)
  const leg = (x: number): THREE.Group => {
    const half = (): THREE.Mesh => part([w * 0.3, h * HALF_LEG, d * 0.6], [0, (-h * HALF_LEG) / 2, 0])
    const thigh = new THREE.Group()
    const shin = new THREE.Group()
    thigh.name = 'thigh'
    shin.name = 'shin'
    thigh.position.x = x
    shin.position.y = -h * HALF_LEG
    shin.add(half())
    thigh.add(half(), shin)
    return thigh
  }
  const group = new THREE.Group()
  group.userData.fullHeight = h
  group.add(
    head,
    part([w * 0.78, h * 0.32, d * 0.8], [0, h * (0.66 - HIPS), 0]),
    part([w * 0.18, h * 0.32, d * 0.45], [w * 0.5, h * (0.65 - HIPS), 0]),
    part([w * 0.18, h * 0.32, d * 0.45], [-w * 0.5, h * (0.65 - HIPS), 0]),
    leg(w * 0.2),
    leg(-w * 0.2),
  )
  return group
}

function placePillar(pillar: THREE.Object3D, cone: THREE.Object3D, height: number): void {
  const full = pillar.userData.fullHeight as number | undefined
  if (full === undefined) {
    pillar.scale.y = height
    pillar.position.y = height / 2
    cone.position.y = height * EYE_HEIGHT
    return
  }
  // A figure keeps its size: made lower, it bends its legs by as much as keeps the feet where they are, up to sitting;
  // lower than that, its shins shorten so the feet stay on the floor.
  const lowered = THREE.MathUtils.clamp((full - height) / (full * HALF_LEG), 0, 1)
  const bend = Math.acos(1 - lowered)
  const hips = height - full * (1 - HIPS)
  pillar.position.y = hips
  pillar.traverse((o) => {
    if (o.name === 'thigh') o.rotation.x = -bend
    if (o.name === 'shin') {
      o.rotation.x = bend
      o.scale.y = lowered === 1 ? Math.max(0.1, hips / (full * HALF_LEG)) : 1
    }
  })
  cone.position.y = height - full * (1 - EYE_HEIGHT)
}

function boxMesh(name: string, [w, h, d]: Vec3, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.name = name
  mesh.position.y = h / 2
  return mesh
}

export function applyFrame(graph: SceneGraph, frame: Record<string, EntityFrame>): void {
  for (const [id, pose] of Object.entries(poses(frame, graph.shapes, graph.gravity))) {
    const node = graph.nodes[id]
    const shape = graph.shapes[id]
    const f = frame[id]
    if (!node || !shape || !f) continue
    node.position.copy(pose.position)
    node.quaternion.copy(pose.quaternion)
    const size = sizeAt(shape, f)
    const pillar = node.getObjectByName('pillar')
    const cone = node.getObjectByName('cone')
    if (pillar && cone) placePillar(pillar, cone, size[1])
    for (const child of node.children) {
      if (!child.name.startsWith('state:')) continue
      child.visible = child.name === `state:${f.state}`
      const own = shape.stateSizes?.[child.name.slice('state:'.length)] ?? shape.size
      if (child.visible) {
        child.scale.set(size[0] / own[0], size[1] / own[1], size[2] / own[2])
        child.position.y = size[1] / 2
      }
    }
    node.updateMatrixWorld(true)
  }
}
