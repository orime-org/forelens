import * as THREE from 'three'
import { countColors, shotCast } from '../../../shared/id-analysis.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { createIdRenderer, letGo } from './renderers.js'
import { buildWorld, type World } from './world.js'

const flat = (hex: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace) })

// Repaints a world for the ID pass (design 6.8): every entity one flat colour, everything else black, so the pixels
// read back say which entities a camera shows. Returns the colour of each entity. `count`: models get a colour too, as
// "model:<id>", and what is behind clear glass is seen.
export function paintIds(world: World, count = false): Record<string, number> {
  const colors: Record<string, number> = {}
  const entityMeshes = new Set<THREE.Object3D>()
  const models = count ? world.graph.root.children.filter((o) => o.name.startsWith('model:')).map((o) => [o.name, o] as const) : []
  ;[...Object.entries(world.graph.nodes), ...models].forEach(([id, node], i) => {
    // The entity's number is its colour; 0 (black) is the room and the background.
    colors[id] = i + 1
    const material = flat(colors[id])
    node.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return
      entityMeshes.add(o)
      if (count && (o.material as THREE.Material).transparent) o.visible = false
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
export function createIdPass(bundle: SceneBundle, count = false): IdPass {
  const { width, height } = bundle
  const world = buildWorld(bundle, count ? { grid: false, as: 'white' } : {})
  const colors = paintIds(world, count)
  // Models and people read later arrive in their own materials.
  void world.ready.then(() => paintIds(world, count))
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

// What each shot of the final cut shows, by entity id or "model:<id>", as far as somebody watching could make it out, or
// takes up this `share` of the picture.
// ponytail: every third frame; what is in the picture for less than an eighth of a second is not counted.
export async function seenInShots(bundle: SceneBundle, share = 1 / 10_000): Promise<Record<string, string[]>> {
  const small = { ...bundle, width: 640, height: Math.round((640 * bundle.height) / bundle.width) }
  const least = small.width * small.height * share
  const pass = createIdPass(small, true)
  try {
    await pass.ready
    return shotCast(bundle.cut, bundle.scene.lengthFrames, (frame, camera) =>
      frame % 3 === 0 ? Object.fromEntries(Object.entries(pass.pixelsAt(frame, camera)).map(([id, n]) => [id, n > least ? n : 0])) : {},
    )
  } finally {
    pass.dispose()
  }
}
