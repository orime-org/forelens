import { cameraAt } from '../../../shared/edit-version.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { createExportRenderer, forPreview } from './renderers.js'
import { buildWorld } from './world.js'

const COVER_WIDTH = 640

// The picture on a project's card: the middle of the scene through the camera that is on air there.
export async function drawCover(bundle: SceneBundle): Promise<Uint8Array | null> {
  const frame = Math.floor(bundle.scene.lengthFrames / 2)
  const world = buildWorld(bundle, { grid: false })
  await world.ready
  const camera = world.cameras[cameraAt(bundle.cut, bundle.scene.lengthFrames, frame)]
  if (!camera) return null
  const canvas = document.createElement('canvas')
  const renderer = forPreview(createExportRenderer(canvas, COVER_WIDTH, Math.round((COVER_WIDTH * bundle.height) / bundle.width)))
  try {
    world.show(frame)
    renderer.render(world.scene, camera)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    return blob && new Uint8Array(await blob.arrayBuffer())
  } finally {
    world.dispose()
    renderer.dispose()
  }
}
