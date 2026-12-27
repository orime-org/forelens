import type * as THREE from 'three'
import { FloatType, MeshDepthMaterial, Vector2, WebGLRenderTarget } from 'three'
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  canEncodeVideo,
  getFirstEncodableAudioCodec,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  type AudioCodec,
} from 'mediabunny'
import { exportPlan, type ExportProblemCode, type SceneTarget } from '../../../shared/export-plan.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { createExportRenderer, forPreview } from './renderers.js'
import type { DrawnAs } from './scene-graph.js'
import { mixSounds, type SoundBuffers } from './sound.js'
import { buildWorld, type World } from './world.js'

const EXPORT_SAMPLE_RATE = 48000

// Draws frame t of an export plan. Export and the S1 measurement both go through here.
export function renderExportFrame(world: World, renderer: THREE.WebGLRenderer, bundle: SceneBundle, plan: string[], t: number): void {
  world.show(t)
  renderer.render(world.scene, world.cameras[plan[t]!]!)
}

// A known reason this computer cannot export; the window names it in the user's language.
export class ExportProblem extends Error {
  constructor(readonly code: ExportProblemCode) {
    super(code)
  }
}

// The sound format this computer exports in; it throws when it can encode no sound, or no picture of this size.
export async function exportCodec({ width, height }: { width: number; height: number }): Promise<AudioCodec> {
  if (!(await canEncodeVideo('avc', { width, height }))) throw new ExportProblem('noVideoEncoder')
  const codec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: EXPORT_SAMPLE_RATE })
  if (!codec) throw new ExportProblem('noAudioEncoder')
  return codec
}

// Renders every frame in order at the project size and encodes it to H.264 MP4 with the sound tracks mixed in.
// It is the white model a video model reads, or the preview people watch.
export async function exportVideo(
  bundle: SceneBundle,
  target: SceneTarget,
  sounds: SoundBuffers,
  onProgress: (done: number) => void,
  as: DrawnAs = 'white',
): Promise<Uint8Array> {
  const { width, height, fps } = bundle
  const audioCodec = await exportCodec(bundle)
  const plan = exportPlan(bundle, target)
  const world = buildWorld(bundle, { grid: false, as })
  await world.ready
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const renderer = createExportRenderer(canvas, width, height)
  if (as === 'preview') forPreview(renderer)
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

// The near and the far end of the greys of a depth video for each frame of a plan, both as 1 / metres: one pair for
// each run of frames through the same camera, so that the greys stay put while a shot lasts. `seen` holds 1 / metres of
// every point looked at in each frame, 0 where there is nothing; the outermost hundredth on both ends is left out, or a
// sliver of a door beside the lens would take all the greys.
export function depthRanges(plan: string[], seen: Map<number, Float32Array>): { near: number; far: number }[] {
  const ranges: { near: number; far: number }[] = []
  for (let from = 0; from < plan.length;) {
    let to = from
    while (to < plan.length && plan[to] === plan[from]) to++
    const all = Float32Array.from([...seen].flatMap(([t, points]) => (t >= from && t < to ? [...points.filter((v) => v > 0)] : []))).sort()
    const far = all[Math.floor(all.length * 0.01)] ?? 0
    const near = all[Math.floor(all.length * 0.99)] ?? 1
    // A wall seen straight on has one distance only.
    const range = near > far ? { near, far } : { near: far + 1e-3, far: 0 }
    while (from < to) ranges[from++] = range
  }
  return ranges
}

const LOOK = { width: 96, height: 54, every: 6 }

// 1 / distance, the nearest white and the farthest black, the way depth estimators draw a depth map and models read one:
// people and things in front get most of the greys, the wall far behind them few.
function depthPass(world: World): {
  measure(renderer: THREE.WebGLRenderer, plan: string[], from: number, to: number): { near: number; far: number }[]
  setRange(range: { near: number; far: number }): void
} {
  const material = new MeshDepthMaterial()
  const range = { value: new Vector2(0, 1) }
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uRange'] = range
    shader.fragmentShader = `uniform vec2 uRange;\n${shader.fragmentShader}`.replace(
      'vec3( 1.0 - fragCoordZ )',
      'vec3( ( -1.0 / perspectiveDepthToViewZ( fragCoordZ, 0.1, 1000.0 ) - uRange.x ) / ( uRange.y - uRange.x ) )',
    )
  }
  world.scene.overrideMaterial = material
  for (const camera of Object.values(world.cameras)) {
    camera.near = 0.1
    camera.far = 1000
    camera.updateProjectionMatrix()
  }
  return {
    measure: (renderer, plan, from, to) => {
      const target = new WebGLRenderTarget(LOOK.width, LOOK.height, { type: FloatType })
      const seen = new Map<number, Float32Array>()
      range.value.set(0, 1)
      renderer.setRenderTarget(target)
      for (let t = from; t < to; t++) {
        if ((t - from) % LOOK.every && plan[t] === plan[t - 1]) continue
        world.show(t)
        renderer.render(world.scene, world.cameras[plan[t]!]!)
        const pixels = new Float32Array(LOOK.width * LOOK.height * 4)
        renderer.readRenderTargetPixels(target, 0, 0, LOOK.width, LOOK.height, pixels)
        seen.set(
          t,
          pixels.filter((_, i) => i % 4 === 0),
        )
      }
      renderer.setRenderTarget(null)
      target.dispose()
      return depthRanges(plan, seen)
    },
    setRange: ({ near, far }) => void range.value.set(far, near),
  }
}

// The white-model or depth video of a scene, or of its frames `from` up to `to`, with no sound, for a model to generate
// the real video from.
export async function recordVideo(bundle: SceneBundle, target: SceneTarget, depth: boolean, from = 0, to = bundle.scene.lengthFrames): Promise<Uint8Array> {
  const { width, height, fps } = bundle
  if (!(await canEncodeVideo('avc', { width, height }))) throw new ExportProblem('noVideoEncoder')
  const plan = exportPlan(bundle, target)
  const world = buildWorld(bundle, { grid: false, as: 'white' })
  await world.ready
  const pass = depth ? depthPass(world) : null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const renderer = createExportRenderer(canvas, width, height)
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate: QUALITY_HIGH })
  output.addVideoTrack(source, { frameRate: fps })
  await output.start()
  try {
    const ranges = pass?.measure(renderer, plan, from, to)
    for (let t = from; t < to; t++) {
      if (ranges) pass!.setRange(ranges[t]!)
      renderExportFrame(world, renderer, bundle, plan, t)
      await source.add((t - from) / fps, 1 / fps)
    }
    await output.finalize()
  } finally {
    renderer.dispose()
  }
  return new Uint8Array(output.target.buffer!)
}
