import * as THREE from 'three'
import type { EntityFrame } from '../../../shared/evaluate.js'
import type { SceneData, Vec3 } from '../../../shared/operations.js'

export interface Shape {
  size: Vec3
  attachPoints: Record<string, Vec3>
}
export type Shapes = Record<string, Shape>

export interface SceneGraph {
  root: THREE.Group
  nodes: Record<string, THREE.Group>
}

// Fixed, well-separated colours so a prompt can name each entity by colour.
const PALETTE = [0x1f77b4, 0xd62728, 0x2ca02c, 0xff7f0e, 0x9467bd, 0x17becf, 0xe377c2, 0xbcbd22, 0x8c564b, 0x7f7f7f, 0x00429d, 0xffd700]

export function buildSceneGraph(scene: SceneData, shapes: Shapes): SceneGraph {
  const root = new THREE.Group()
  const nodes: Record<string, THREE.Group> = {}
  Object.entries(scene.entities).forEach(([id, entity], i) => {
    const shape = shapes[id]
    if (!shape) throw new Error(`no shape for entity ${id}`)
    const material = new THREE.MeshStandardMaterial({ color: PALETTE[i % PALETTE.length]! })
    const node = new THREE.Group()
    node.name = id
    if (entity.kind === 'character') node.add(...personMeshes(shape.size, material))
    else if (entity.states.length === 0) node.add(boxMesh('box', shape.size, material))
    else for (const state of entity.states) node.add(boxMesh(`state:${state}`, shape.size, material))
    for (const [point, position] of Object.entries(shape.attachPoints)) {
      const marker = new THREE.Object3D()
      marker.name = `point:${point}`
      marker.position.set(...position)
      node.add(marker)
    }
    root.add(node)
    nodes[id] = node
  })
  return { root, nodes }
}

function personMeshes([w, h, d]: Vec3, material: THREE.Material): THREE.Mesh[] {
  const radius = Math.min(w, d) / 2
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, h, 16), material)
  pillar.name = 'pillar'
  pillar.position.y = h / 2
  // The cone points where the person faces (+Z), at eye height.
  const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.5, radius * 1.2, 12), material)
  cone.name = 'cone'
  cone.rotation.x = Math.PI / 2
  cone.position.set(0, h * 0.92, radius + radius * 0.6)
  return [pillar, cone]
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
    for (const child of node.children) if (child.name.startsWith('state:')) child.visible = child.name === `state:${f.state}`
    placed.add(id)
  }
  for (const id of Object.keys(graph.nodes)) place(id, [])
}
