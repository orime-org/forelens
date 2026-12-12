import * as THREE from 'three'
import type { World } from './world.js'

// Distinct for the first 31 entities; 0 (black) is the room and the background.
const idColor = (i: number): number => (((i * 40) % 256) << 16) | ((i * 8) << 8) | 0x80

const flat = (hex: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace) })

// Repaints a world for the ID pass (design 6.8): every entity one flat colour, everything else black, so the pixels
// read back say which entities a camera shows. Returns the colour of each entity.
export function paintIds(world: World): Record<string, number> {
  const colors: Record<string, number> = {}
  const entityMeshes = new Set<THREE.Object3D>()
  Object.entries(world.graph.nodes).forEach(([id, node], i) => {
    colors[id] = idColor(i + 1)
    const material = flat(colors[id])
    node.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      entityMeshes.add(o)
      o.material = material
    })
  })
  world.scene.traverse((o) => {
    if (o instanceof THREE.Mesh && !entityMeshes.has(o)) o.material = flat(0)
  })
  return colors
}
