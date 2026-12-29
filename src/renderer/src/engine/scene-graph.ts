import * as THREE from 'three'
import { entityColors } from '../../../shared/entity-colors.js'
import type { EntityFrame } from '../../../shared/evaluate.js'
import { wallAt, WALLS, wallPieces, type RoomBounds, type Wall } from '../../../shared/room.js'
import type { SceneModel } from '../../../shared/scene-file.js'
import { loadModel } from './models.js'
import { propMeshes } from './props.js'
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

// `preview`: what the user watches, with people and things as what they are, lit and shaded. `white`: the white-model
// video a video model is given, with people as pillars, since a figure with limbs gets its stiff motion copied, and
// things in their real form and one colour each: a chair shows where its back is, a pane what is behind it.
export type DrawnAs = 'preview' | 'white'

export function buildSceneGraph(
  scene: SceneData,
  shapes: Shapes,
  room?: RoomBounds,
  gravity = REAL_WORLD.gravity,
  models: SceneModel[] = [],
  as: DrawnAs = 'white',
  modelShadows = false,
): SceneGraph {
  const root = new THREE.Group()
  root.add(groundGrid())
  const loading = models.map((model) => {
    const holder = modelHolder(model)
    root.add(holder)
    return loadModel(model.file).then((loaded) => {
      if (!loaded) return
      if (as === 'preview') shade(loaded, modelShadows)
      holder.add(loaded)
    })
  })
  if (room) root.add(roomMeshes(room, as))
  const nodes: Record<string, THREE.Group> = {}
  const colors = entityColors(Object.keys(scene.entities).length)
  Object.entries(scene.entities).forEach(([id, entity], i) => {
    const shape = shapes[id]
    if (!shape) throw new Error(`no shape for entity ${id}`)
    const material = new THREE.MeshStandardMaterial({ color: colors[i]! })
    if (as === 'preview') {
      material.roughness = 0.8
      // The same colour as in the white model, as cloth or paint would have it; a letter is paper.
      if (shape.look === 'letter') material.color.set(0xf4efe2)
      else material.color.lerp(CLOTH, 0.3)
    }
    const node = new THREE.Group()
    node.name = id
    if (entity.kind === 'character' && shape.body !== 'box') node.add(...pillarMeshes(shape.size, material))
    else if (entity.states.length === 0 && entity.kind === 'prop' && (as === 'preview' || shape.look || shape.glass)) {
      node.add(...propMeshes(shape.look, shape, material))
      if (as === 'white') inOneColor(node, material)
    } else if (entity.states.length === 0) node.add(boxMesh('box', shape.size, material))
    else for (const state of entity.states) node.add(boxMesh(`state:${state}`, shape.stateSizes?.[state] ?? shape.size, material))
    if (as === 'preview') shade(node, true)
    root.add(node)
    nodes[id] = node
  })
  drawInOrder(scene, shapes, nodes)
  return { root, nodes, shapes, gravity, ready: Promise.all(loading).then(() => undefined) }
}

// Two walls that meet at a corner often lie a stretch in one plane, and which of them is in front there comes out
// different from dot to dot: stripes that crawl through the picture, and that a video model would copy. Each thing is
// drawn a hair behind those before it that it touches at the start, a few steps of the depth's own precision.
function drawInOrder(scene: SceneData, shapes: Shapes, nodes: SceneGraph['nodes']): void {
  const placed: { box: THREE.Box3; order: number }[] = []
  for (const [id, { position, yawDeg }] of Object.entries(scene.startState.transforms)) {
    if (!shapes[id] || !nodes[id]) continue
    const [w, h, d] = shapes[id].size
    const turn = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(yawDeg)).setPosition(...position)
    const box = new THREE.Box3(new THREE.Vector3(-w / 2, 0, -d / 2), new THREE.Vector3(w / 2, h, d / 2)).applyMatrix4(turn).expandByScalar(0.001)
    const taken = new Set(placed.filter((p) => p.box.intersectsBox(box)).map((p) => p.order))
    let order = 0
    while (taken.has(order)) order++
    placed.push({ box, order })
    nodes[id].traverse((o) => {
      if (o instanceof THREE.Mesh) Object.assign(o.material, { polygonOffset: order > 0, polygonOffsetFactor: 0, polygonOffsetUnits: order * 4 })
    })
  }
}

// Everything of a thing in its own colour; what is clear stays clear.
function inOneColor(node: THREE.Group, own: THREE.MeshStandardMaterial): void {
  const clear = Object.assign(own.clone(), { transparent: true, opacity: 0.15, depthWrite: false })
  node.traverse((o) => {
    if (o instanceof THREE.Mesh) o.material = (o.material as THREE.Material).transparent ? clear : own
  })
}

const CLOTH = new THREE.Color(0x9a948c)

const shade = (o: THREE.Object3D, casts: boolean): void =>
  o.traverse((m) => {
    if (m instanceof THREE.Mesh) [m.castShadow, m.receiveShadow] = [casts, true]
  })

// The whole 3D space: a ground grid one metre to a square, which shows depth by growing finer into the distance. A room
// stands on it; the grid sits a centimetre under the room's floor so the floor covers it inside and it shows outside.
function groundGrid(): THREE.Object3D {
  const grid = new THREE.GridHelper(200, 200, 0x707070, 0x3d3d3d)
  grid.name = 'ground-grid'
  grid.position.y = -0.01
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

// The room. Every surface faces inwards, so a camera standing outside looks straight through the nearest wall.
// The turn that makes each wall's plane face into the room.
const WALL_FACING: Record<Wall, number> = { minZ: 0, maxZ: Math.PI, minX: Math.PI / 2, maxX: -Math.PI / 2 }
const ROOM_COLORS: Record<DrawnAs, Record<'floor' | 'wall' | 'ceiling', number>> = {
  white: { floor: 0x3d3d3d, wall: 0x313131, ceiling: 0x4e4e4e },
  preview: { floor: 0x8d7760, wall: 0xcfc9be, ceiling: 0xe6e2da },
}

function roomMeshes(bounds: RoomBounds, as: DrawnAs): THREE.Group {
  const colors = ROOM_COLORS[as]
  const { min, max } = bounds
  const [w, d] = [max[0] - min[0], max[2] - min[2]]
  const [cx, cz] = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2]
  const plane = (name: string, width: number, height: number, color: number): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ color }))
    m.name = name
    m.receiveShadow = as === 'preview'
    return m
  }
  const room = new THREE.Group()
  room.name = 'room'
  const floor = plane('floor', w, d, colors.floor)
  floor.rotation.x = -Math.PI / 2
  floor.position.set(cx, min[1], cz)
  const ceiling = plane('ceiling', w, d, colors.ceiling)
  ceiling.rotation.x = Math.PI / 2
  ceiling.position.set(cx, max[1], cz)
  for (const { wall, span, rise } of wallPieces(bounds)) {
    const piece = plane('wall', span[1] - span[0], rise[1] - rise[0], colors.wall)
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

function pillarMeshes([w, h, d]: Vec3, material: THREE.Material): THREE.Object3D[] {
  const radius = Math.min(w, d) / 2
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 1, 16), material)
  pillar.name = 'pillar'
  // The cone points where the person faces (+Z): a long beak, so the facing reads at any distance.
  const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.45, radius * 3, 12), material)
  cone.name = 'cone'
  cone.rotation.x = Math.PI / 2
  cone.position.z = radius * 2.5
  placePillar(pillar, cone, h)
  return [pillar, cone]
}

// The pillar is one unit high and scaled to the body height.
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
