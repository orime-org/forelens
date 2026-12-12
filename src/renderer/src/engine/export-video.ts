import { BufferTarget, CanvasSource, canEncodeVideo, Mp4OutputFormat, Output, QUALITY_HIGH } from 'mediabunny'
import * as THREE from 'three'
import { evaluateFrame } from '../../../shared/evaluate.js'
import { exportPlan, type ExportTarget } from '../../../shared/export-plan.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { applyFrame } from './scene-graph.js'
import { buildWorld } from './world.js'

// Renders every frame in order at the project size and encodes it to H.264 MP4.
export async function exportVideo(bundle: SceneBundle, target: ExportTarget, onProgress: (done: number) => void): Promise<Uint8Array> {
  const { width, height, fps } = bundle
  if (!(await canEncodeVideo('avc', { width, height }))) throw new Error(`this computer cannot encode H.264 at ${width}x${height}`)
  const plan = exportPlan(bundle, target)
  const world = buildWorld(bundle)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(width, height, false)
  renderer.setClearColor(0x000000, 1)
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate: QUALITY_HIGH })
  output.addVideoTrack(source, { frameRate: fps })
  await output.start()
  try {
    for (let t = 0; t < plan.length; t++) {
      applyFrame(world.graph, evaluateFrame(bundle.scene, t))
      renderer.render(world.scene, world.cameras[plan[t]!]!)
      await source.add(t / fps, 1 / fps)
      onProgress((t + 1) / plan.length)
    }
    await output.finalize()
  } finally {
    renderer.dispose()
  }
  return new Uint8Array(output.target.buffer!)
}
