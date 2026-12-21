import type * as THREE from 'three'
import { Box3, MeshDepthMaterial, Vector3 } from 'three'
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
  const world = buildWorld(bundle, { grid: false, people: 'pillar' })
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

// Linear depth from the camera to the far side of the set: nearest is white, the farthest corner of the set's bounds
// is black, the way depth-to-video models read a depth map.
function depthMaterial(): { material: THREE.MeshDepthMaterial; setRange(metres: number): void } {
  const material = new MeshDepthMaterial()
  const range = { value: 10 }
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uNear'] = { value: 0.1 }
    shader.uniforms['uRange'] = range
    shader.fragmentShader = `uniform float uNear;\nuniform float uRange;\n${shader.fragmentShader}`.replace(
      'vec3( 1.0 - fragCoordZ )',
      'vec3( 1.0 - clamp( ( -perspectiveDepthToViewZ( fragCoordZ, uNear, 1000.0 ) - uNear ) / uRange, 0.0, 1.0 ) )',
    )
  }
  return { material, setRange: (metres) => void (range.value = Math.max(1, metres)) }
}

// The white-model or depth video of a scene with no sound, for a model to generate the real video from.
export async function recordVideo(bundle: SceneBundle, target: ExportTarget, depth: boolean): Promise<Uint8Array> {
  const { width, height, fps } = bundle
  if (!(await canEncodeVideo('avc', { width, height }))) throw new ExportProblem('noVideoEncoder')
  const plan = exportPlan(bundle, target)
  const world = buildWorld(bundle, { grid: false, people: 'pillar' })
  await world.graph.ready
  const depthPass = depth ? depthMaterial() : null
  const bounds = new Box3()
  if (depthPass) {
    world.scene.overrideMaterial = depthPass.material
    for (const camera of Object.values(world.cameras)) {
      camera.near = 0.1
      camera.far = 1000
      camera.updateProjectionMatrix()
    }
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const renderer = createExportRenderer(canvas, width, height)
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() })
  const source = new CanvasSource(canvas, { codec: 'avc', bitrate: QUALITY_HIGH })
  output.addVideoTrack(source, { frameRate: fps })
  await output.start()
  try {
    for (let t = 0; t < plan.length; t++) {
      if (depthPass) {
        applyFrame(world.graph, evaluateFrame(bundle.scene, t))
        bounds.setFromObject(world.scene)
        const eye = world.cameras[plan[t]!]!.position
        const corners = [bounds.min.x, bounds.max.x].flatMap((x) => [bounds.min.y, bounds.max.y].flatMap((y) => [bounds.min.z, bounds.max.z].map((z) => eye.distanceTo(new Vector3(x, y, z)))))
        depthPass.setRange(Math.max(...corners))
      }
      renderExportFrame(world, renderer, bundle, plan, t)
      await source.add(t / fps, 1 / fps)
    }
    await output.finalize()
  } finally {
    renderer.dispose()
  }
  return new Uint8Array(output.target.buffer!)
}
