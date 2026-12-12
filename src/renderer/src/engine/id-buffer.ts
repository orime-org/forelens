import * as THREE from 'three'
import type { World } from './world.js'

// BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z. A prop's top (+Y) is its front, e.g. the written side of a letter.
const BOX_FACES = ['side', 'side', 'top', 'bottom', 'side', 'side'] as const

// Distinct for the first 31 parts; 0 (black) is the room and the background.
const idColor = (i: number): number => (((i * 40) % 256) << 16) | ((i * 8) << 8) | 0x80

const flat = (hex: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace) })

// Repaints a world for the ID pass (design 6.8): every part of every entity one flat colour, everything else black.
// Returns the colour of each part, keyed `entity:part`; a person is one `body` part, a box has top, bottom and side.
export function paintIds(world: World): Record<string, number> {
  const colors: Record<string, number> = {}
  let next = 1
  const colorOf = (key: string): number => (colors[key] ??= idColor(next++))
  const parts = new Set<THREE.Object3D>()
  for (const [id, node] of Object.entries(world.graph.nodes)) {
    node.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      parts.add(o)
      o.material = o.geometry instanceof THREE.BoxGeometry ? BOX_FACES.map((face) => flat(colorOf(`${id}:${face}`))) : flat(colorOf(`${id}:body`))
    })
  }
  world.scene.traverse((o) => {
    if (o instanceof THREE.Mesh && !parts.has(o)) o.material = flat(0)
  })
  return colors
}

// Tints the top and bottom of an entity's boxes so a person can tell which face a picture shows.
export function tintFaces(world: World, entityId: string, top: number, bottom: number): void {
  world.graph.nodes[entityId]?.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.geometry instanceof THREE.BoxGeometry)) return
    const base = o.material as THREE.Material
    o.material = BOX_FACES.map((face) => (face === 'top' ? new THREE.MeshStandardMaterial({ color: top }) : face === 'bottom' ? new THREE.MeshStandardMaterial({ color: bottom }) : base))
  })
}
