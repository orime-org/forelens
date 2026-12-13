import * as THREE from 'three'
import type { EntityFrame } from '../../../shared/evaluate.js'
import type { RoomBounds } from '../../../shared/room.js'
import type { SceneData, Vec3 } from '../../../shared/operations.js'
import type { Shape, Shapes } from '../../../shared/prefab.js'

export type { Shape, Shapes }

export interface SceneGraph {
  root: THREE.Group
  nodes: Record<string, THREE.Group>
  shapes: Shapes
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

export function buildSceneGraph(scene: SceneData, shapes: Shapes, room?: RoomBounds): SceneGraph {
  const root = new THREE.Group()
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
    for (const [point, { position, rotationDeg }] of Object.entries(shape.attachPoints)) {
      const marker = new THREE.Object3D()
      marker.name = `point:${point}`
      marker.position.set(...position)
      marker.rotation.set(...(rotationDeg.map((d) => THREE.MathUtils.degToRad(d)) as Vec3))
      node.add(marker)
    }
    root.add(node)
    nodes[id] = node
  })
  return { root, nodes, shapes }
}

// Grey-box room. Every surface faces inwards, so a camera standing outside looks straight through the nearest wall.
const ROOM_GREY = { floor: 0x3a3d42, wall: 0x2e3135, ceiling: 0x4a4e55 }

function roomMeshes({ min, max }: RoomBounds): THREE.Group {
  const [w, h, d] = [max[0] - min[0], max[1] - min[1], max[2] - min[2]]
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
  const walls: [number, number, number, number, number][] = [
    [cx, cz - d / 2, 0, w, h],
    [cx, cz + d / 2, Math.PI, w, h],
    [cx - w / 2, cz, Math.PI / 2, d, h],
    [cx + w / 2, cz, -Math.PI / 2, d, h],
  ]
  for (const [x, z, yaw, width, height] of walls) {
    const wall = plane('wall', width, height, ROOM_GREY.wall)
    wall.position.set(x, min[1] + h / 2, z)
    wall.rotation.y = yaw
    room.add(wall)
  }
  room.add(floor, ceiling)
  return room
}

// The cone sits at eye height, this fraction of the body height.
const EYE_HEIGHT = 0.92

function personMeshes([w, h, d]: Vec3, material: THREE.Material): THREE.Mesh[] {
  const radius = Math.min(w, d) / 2
  // A unit-high pillar scaled to the current body height (setPillarHeight).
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

// Standing height, or the height of the clip last started (a seated clip keeps the pillar low until another starts).
function setPillarHeight(node: THREE.Object3D, shape: Shape, lastClip: string | null): void {
  const pillar = node.getObjectByName('pillar')
  const cone = node.getObjectByName('cone')
  if (pillar && cone) placePillar(pillar, cone, (lastClip && shape.clipHeights?.[lastClip]) || shape.size[1])
}

function boxMesh(name: string, [w, h, d]: Vec3, material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
  mesh.name = name
  mesh.position.y = h / 2
  return mesh
}

export function applyFrame(graph: SceneGraph, frame: Record<string, EntityFrame>): void {
  const placed = new Set<string>()
  const place = (id: string, chain: string[]): void => {
    if (placed.has(id)) return
    if (chain.includes(id)) throw new Error(`attachment cycle: ${[...chain, id].join(' -> ')}`)
    const node = graph.nodes[id]
    const f = frame[id]
    if (!node || !f) return
    if (f.attachedTo) {
      place(f.attachedTo.entityId, [...chain, id])
      const point = graph.nodes[f.attachedTo.entityId]?.getObjectByName(`point:${f.attachedTo.point}`)
      if (!point) throw new Error(`${f.attachedTo.entityId} has no attach point ${f.attachedTo.point}`)
      point.getWorldPosition(node.position)
      point.getWorldQuaternion(node.quaternion)
    } else {
      node.position.set(...f.position)
      node.rotation.set(0, THREE.MathUtils.degToRad(f.yawDeg), 0)
    }
    node.updateMatrixWorld(true)
    const shape = graph.shapes[id]
    if (shape) setPillarHeight(node, shape, f.lastClip)
    for (const child of node.children) if (child.name.startsWith('state:')) child.visible = child.name === `state:${f.state}`
    placed.add(id)
  }
  for (const id of Object.keys(graph.nodes)) place(id, [])
}
