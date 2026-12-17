import * as THREE from 'three'
import type { EntityFrame } from '../../../shared/evaluate.js'
import { wallAt, WALLS, wallPieces, type RoomBounds, type Wall } from '../../../shared/room.js'
import type { Ground, Sky } from '../../../shared/scene-file.js'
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

export function buildSceneGraph(scene: SceneData, shapes: Shapes, room?: RoomBounds, gravity = REAL_WORLD.gravity, placed: { ground?: Ground | undefined; sky?: Sky | undefined } = {}): SceneGraph {
  const root = new THREE.Group()
  root.add(groundGrid())
  if (placed.sky) root.add(skyDome(placed.sky))
  if (placed.ground) root.add(groundPlane(placed.ground))
  if (room) root.add(roomMeshes(room))
  const nodes: Record<string, THREE.Group> = {}
  const colors = entityColors(Object.keys(scene.entities).length)
  Object.entries(scene.entities).forEach(([id, entity], i) => {
    const shape = shapes[id]
    if (!shape) throw new Error(`no shape for entity ${id}`)
    const material = new THREE.MeshStandardMaterial({ color: colors[i]! })
    const node = new THREE.Group()
    node.name = id
    if (entity.kind === 'character' && shape.body !== 'box') node.add(...personMeshes(shape.size, material))
    else if (entity.states.length === 0) node.add(boxMesh('box', shape.size, material))
    else for (const state of entity.states) node.add(boxMesh(`state:${state}`, shape.stateSizes?.[state] ?? shape.size, material))
    root.add(node)
    nodes[id] = node
  })
  return { root, nodes, shapes, gravity }
}

// The whole 3D space: a ground grid one metre to a square, which shows depth by growing finer into the distance. A room
// stands on it; the grid sits a millimetre under the room's floor so the floor covers it inside and it shows outside.
function groundGrid(): THREE.Object3D {
  const grid = new THREE.GridHelper(200, 200, 0x6b7079, 0x3a3d42)
  grid.name = 'ground-grid'
  grid.position.y = -0.001
  return grid
}

// A ground placed in the space: a square at height 0 that covers the grid under it.
function groundPlane(ground: Ground): THREE.Object3D {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(ground.size, ground.size), new THREE.MeshStandardMaterial({ color: ground.color }))
  mesh.name = 'ground'
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

// A sky placed around the space: a dome, seen from inside, shading from the bottom colour at the horizon to the top.
// 150 m across keeps it inside the cameras' 200 m far plane and around the 200 m grid.
function skyDome(sky: Sky): THREE.Object3D {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { top: { value: new THREE.Color(sky.top) }, bottom: { value: new THREE.Color(sky.bottom) } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vDir; void main() { gl_FragColor = vec4(mix(bottom, top, clamp(vDir.y, 0.0, 1.0)), 1.0); }',
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), material)
  mesh.name = 'sky'
  mesh.renderOrder = -1
  return mesh
}

// Grey-box room. Every surface faces inwards, so a camera standing outside looks straight through the nearest wall.
// The turn that makes each wall's plane face into the room.
const WALL_FACING: Record<Wall, number> = { minZ: 0, maxZ: Math.PI, minX: Math.PI / 2, maxX: -Math.PI / 2 }
const ROOM_GREY = { floor: 0x3a3d42, wall: 0x2e3135, ceiling: 0x4a4e55 }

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

function personMeshes([w, h, d]: Vec3, material: THREE.Material): THREE.Mesh[] {
  const radius = Math.min(w, d) / 2
  // A unit-high pillar scaled to the current body height (placePillar).
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 16), material)
  pillar.name = 'pillar'
  // The cone points where the person faces (+Z).
  const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.5, radius * 1.2, 12), material)
  cone.name = 'cone'
  cone.rotation.x = Math.PI / 2
  cone.position.z = radius + radius * 0.6
  placePillar(pillar, cone, h)
  return [pillar, cone]
}

function placePillar(pillar: THREE.Object3D, cone: THREE.Object3D, height: number): void {
  pillar.scale.y = height
  pillar.position.y = height / 2
  cone.position.y = height * EYE_HEIGHT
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
