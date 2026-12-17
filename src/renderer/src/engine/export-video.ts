import type * as THREE from 'three'
import { AudioBufferSource, BufferTarget, CanvasSource, canEncodeVideo, getFirstEncodableAudioCodec, Mp4OutputFormat, Output, QUALITY_HIGH } from 'mediabunny'
import { evaluateFrame } from '../../../shared/evaluate.js'
import { exportPlan, type ExportProblemCode, type ExportTarget } from '../../../shared/export-plan.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { createExportRenderer } from './renderers.js'
import { applyFrame } from './scene-graph.js'
import { mixSounds, type SoundBuffers } from './sound.js'
import { buildWorld, type World } from './world.js'

const EXPORT_SAMPLE_RATE = 48000

// Draws frame t of an export plan. Export and the S1 measurement both go through here.
export function renderExportFrame(world: World, renderer: THREE.WebGLRenderer, bundle: SceneBundle, plan: string[], t: number): void {
  applyFrame(world.graph, evaluateFrame(bundle.scene, t))
  renderer.render(world.scene, world.cameras[plan[t]!]!)
}

// A known reason this computer cannot export; the window names it in the user's language.
export class ExportProblem extends Error {
  constructor(readonly code: ExportProblemCode) {
    super(code)
  }
}

// Renders every frame in order at the project size and encodes it to H.264 MP4 with the three sound tracks mixed in.
export async function exportVideo(bundle: SceneBundle, target: ExportTarget, sounds: SoundBuffers, onProgress: (done: number) => void): Promise<Uint8Array> {
  const { width, height, fps } = bundle
  if (!(await canEncodeVideo('avc', { width, height }))) throw new ExportProblem('noVideoEncoder')
  const audioCodec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: EXPORT_SAMPLE_RATE })
  if (!audioCodec) throw new ExportProblem('noAudioEncoder')
  const plan = exportPlan(bundle, target)
  const world = buildWorld(bundle, { grid: false })
  await world.graph.ready
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const renderer = createExportRenderer(canvas, width, height)
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate: QUALITY_HIGH })
  output.addVideoTrack(source, { frameRate: fps })
  const audio = new AudioBufferSource({ codec: audioCodec, bitrate: QUALITY_HIGH })
  output.addAudioTrack(audio)
  await output.start()
  try {
    await audio.add(await mixSounds(bundle.sounds, sounds, fps, bundle.scene.lengthFrames, EXPORT_SAMPLE_RATE))
    for (let t = 0; t < plan.length; t++) {
      renderExportFrame(world, renderer, bundle, plan, t)
      await source.add(t / fps, 1 / fps)
      onProgress((t + 1) / plan.length)
    }
    await output.finalize()
  } finally {
    renderer.dispose()
  }
  return new Uint8Array(output.target.buffer!)
}
