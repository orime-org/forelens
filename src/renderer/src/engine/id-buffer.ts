import * as THREE from 'three'
import { evaluateFrame } from '../../../shared/evaluate.js'
import { countColors } from '../../../shared/id-analysis.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { createIdRenderer } from './renderers.js'
import { applyFrame } from './scene-graph.js'
import { buildWorld, type World } from './world.js'

// The entity's number as the colour itself; 0 (black) is the room and the background.
export const idColor = (n: number): number => n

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

export interface IdPass {
  // Pixels of each entity in one frame through one camera, at export size.
  pixelsAt(frame: number, cameraId: string): Record<string, number>
  dispose(): void
}

// An ID pass over its own world and canvas, so the preview and export are never repainted.
export function createIdPass(bundle: SceneBundle): IdPass {
  const { width, height, scene } = bundle
  const world = buildWorld(bundle)
  const colors = paintIds(world)
  const r = createIdRenderer(document.createElement('canvas'), width, height)
  const gl = r.getContext()
  const pixels = new Uint8Array(width * height * 4)
  return {
    pixelsAt(frame, cameraId) {
      const camera = world.cameras[cameraId]
      if (!camera) throw new Error(`${cameraId} is not a camera in this scene`)
      applyFrame(world.graph, evaluateFrame(scene, frame))
      r.render(world.scene, camera)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return countColors(pixels, colors)
    },
    dispose: () => r.dispose(),
  }
}
