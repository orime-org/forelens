import * as THREE from 'three'
import { countColors } from '../../../shared/id-analysis.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { createIdRenderer, letGo } from './renderers.js'
import { buildWorld, type World } from './world.js'

const flat = (hex: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace) })

// Repaints a world for the ID pass (design 6.8): every entity one flat colour, everything else black, so the pixels
// read back say which entities a camera shows. Returns the colour of each entity.
export function paintIds(world: World): Record<string, number> {
  const colors: Record<string, number> = {}
  const entityMeshes = new Set<THREE.Object3D>()
  Object.entries(world.graph.nodes).forEach(([id, node], i) => {
    // The entity's number is its colour; 0 (black) is the room and the background.
    colors[id] = i + 1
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
  // The entity drawn at a point of the picture (0-1 from the top-left), or null for the room and the background.
  // The camera is a scene camera's id, or a camera of the window's own (the free view).
  entityAt(frame: number, camera: string | THREE.Camera, x: number, y: number): string | null
  ready: Promise<void>
  dispose(): void
}

// An ID pass over its own world and canvas, so the preview and export are never repainted.
export function createIdPass(bundle: SceneBundle): IdPass {
  const { width, height } = bundle
  const world = buildWorld(bundle)
  const colors = paintIds(world)
  // Models and people read later arrive in their own materials.
  void world.ready.then(() => paintIds(world))
  const r = createIdRenderer(document.createElement('canvas'), width, height)
  const gl = r.getContext()
  const pixels = new Uint8Array(width * height * 4)
  const byColor = new Map(Object.entries(colors).map(([id, c]) => [c, id]))
  const render = (frame: number, cameraOrId: string | THREE.Camera): void => {
    const camera = typeof cameraOrId === 'string' ? world.cameras[cameraOrId] : cameraOrId
    if (!camera) throw new Error(`${String(cameraOrId)} is not a camera in this scene`)
    world.show(frame)
    r.render(world.scene, camera)
  }
  return {
    ready: world.ready,
    pixelsAt(frame, cameraId) {
      render(frame, cameraId)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return countColors(pixels, colors)
    },
    entityAt(frame, camera, x, y) {
      render(frame, camera)
      const px = new Uint8Array(4)
      gl.readPixels(Math.min(width - 1, Math.floor(x * width)), Math.min(height - 1, Math.floor((1 - y) * height)), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      return byColor.get((px[0]! << 16) | (px[1]! << 8) | px[2]!) ?? null
    },
    dispose: () => {
      world.dispose()
      letGo(r)
    },
  }
}
