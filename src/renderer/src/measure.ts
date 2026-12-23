// Measurement page for spikes S1 and S5, built only by `pnpm build:test` and opened only by e2e/s1.spec.ts and e2e/s5.spec.ts. It drives the same renderer
// factories, view painter and world builder as the app, so a mismatch here is a mismatch the user would see.
import './zod-config.js'
import { cameraAt } from '../../shared/edit-version.js'
import { exportPlan } from '../../shared/export-plan.js'
import { shotCast } from '../../shared/id-analysis.js'
import { prototypeScene } from '../../shared/samples/prototype.js'
import { readingSample } from '../../shared/samples/reading.js'
import type { SceneBundle } from '../../shared/scene-file.js'
import { paintView } from './engine/paint.js'
import { createExportRenderer, createPreviewRenderer, forPreview } from './engine/renderers.js'
import { exportVideo, renderExportFrame } from './engine/export-video.js'
import { loadSoundBuffers } from './engine/sound.js'
import { sceneBundle } from './app/media.js'
import { sampleWorkspace } from './sample/project.js'
import { createIdPass } from './engine/id-buffer.js'
import { buildWorld } from './engine/world.js'

// The reading scene every spike measures: the same scene the sample film plays as its second scene.
function readingScene(): SceneBundle {
  const { audioFiles: _audio, ...bundle } = readingSample()
  return bundle
}

export interface S1Result {
  frame: number
  camera: string
  differingPixels: number
  firstDifference: { x: number; y: number } | null
  matricesEqual: boolean
}

function read(gl: WebGLRenderingContext | WebGL2RenderingContext, width: number, height: number): Uint8Array {
  const pixels = new Uint8Array(width * height * 4)
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  return pixels
}

async function s1(targets: number[], scrubsPerTarget: number, seed: number): Promise<S1Result[]> {
  const bundle = readingScene()
  const { width, height, scene, cut } = bundle
  const length = scene.lengthFrames
  const aspect = width / height
  let state = seed >>> 0
  const random = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state % length
  }

  const previewCanvas = document.createElement('canvas')
  const preview = createPreviewRenderer(previewCanvas)
  preview.setPixelRatio(1)
  preview.setSize(width, height, false)
  // Without the ground grid, which only the preview draws.
  const previewWorld = buildWorld(bundle, { grid: false })
  const showPreview = (frame: number): void => {
    previewWorld.show(frame)
    preview.shadowMap.needsUpdate = true
    paintView(preview, previewWorld.scene, previewWorld.cameras[cameraAt(cut, length, frame)]!, { x: 0, y: 0, width, height }, height, aspect)
  }

  const exportCanvas = document.createElement('canvas')
  const exporter = forPreview(createExportRenderer(exportCanvas, width, height))
  const exportWorld = buildWorld(bundle, { grid: false })
  await Promise.all([previewWorld.ready, exportWorld.ready])
  const exported = new Map<number, Uint8Array>()
  const wanted = new Set(targets)
  const plan = exportPlan(bundle, { kind: 'cut' })
  for (let t = 0; t <= Math.max(...targets); t++) {
    renderExportFrame(exportWorld, exporter, bundle, plan, t)
    if (wanted.has(t)) exported.set(t, read(exporter.getContext(), width, height))
  }

  const results: S1Result[] = []
  for (const t of targets) {
    for (let k = 0; k < scrubsPerTarget; k++) showPreview(random())
    showPreview(t)
    const a = read(preview.getContext(), width, height)
    const b = exported.get(t)!
    let differing = 0
    let first: S1Result['firstDifference'] = null
    for (let i = 0; i < a.length; i += 4) {
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) {
        differing++
        first ??= { x: (i / 4) % width, y: height - 1 - Math.floor(i / 4 / width) }
      }
    }
    const camera = cameraAt(cut, length, t)
    const pc = previewWorld.cameras[camera]!
    const ec = exportWorld.cameras[camera]!
    const matricesEqual =
      pc.projectionMatrix.equals(ec.projectionMatrix) && pc.matrixWorldInverse.equals(ec.matrixWorldInverse)
    results.push({ frame: t, camera, differingPixels: differing, firstDifference: first, matricesEqual })
  }
  preview.dispose()
  exporter.dispose()
  return results
}

export interface S5Sample {
  frame: number
  camera: string
}

export interface S5Result extends S5Sample {
  // Which entities show in the picture; each one that shows gets its whole reference sheet.
  visible: Record<string, boolean>
  pixels: Record<string, number>
}

// Spike S5: which entities each camera shows, read from the ID pass at export size.
async function s5(samples: S5Sample[]): Promise<S5Result[]> {
  const pass = createIdPass(prototypeScene())
  await pass.ready
  const results = samples.map(({ frame, camera }) => {
    const pixels = pass.pixelsAt(frame, camera)
    const visible = Object.fromEntries(Object.entries(pixels).map(([id, n]) => [id, n > 0]))
    return { frame, camera, visible, pixels }
  })
  pass.dispose()
  return results
}

// Spike S5: which entities each shot of the final cut shows, every frame looked at.
async function s5Shots(): Promise<Record<string, string[]>> {
  const bundle = prototypeScene()
  const pass = createIdPass(bundle)
  await pass.ready
  const cast = shotCast(bundle.cut, bundle.scene.lengthFrames, pass.pixelsAt)
  pass.dispose()
  return cast
}

// Pictures for the person labelling S5 by eye: the normal render of each sample.
async function s5Pictures(samples: S5Sample[], width: number, height: number): Promise<string[]> {
  const bundle = prototypeScene()
  const world = buildWorld(bundle)
  await world.ready
  const canvas = document.createElement('canvas')
  const r = forPreview(createExportRenderer(canvas, width, height))
  const pictures = samples.map(({ frame, camera }) => {
    world.show(frame)
    r.render(world.scene, world.cameras[camera]!)
    return canvas.toDataURL('image/png')
  })
  r.dispose()
  return pictures
}

// The sample film's media (scripts/build-sample-media.ts): the final cut of each sample scene version that has a
// video, and still pictures standing in for reference sheets, drawn by the same exporter and renderer as the app.
async function sampleMedia(): Promise<Record<string, string>> {
  const ws = sampleWorkspace((key) => key)
  const out: Record<string, string> = {}
  const toBase64 = (bytes: Uint8Array): string => {
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
  }
  const ctx = new OfflineAudioContext(2, 48000, 48000)
  const audio = readingSample().audioFiles
  for (const s of ws.scenes) {
    const full = sceneBundle(ws, s.id)!
    const bundle = { ...full, width: 854, height: 480 }
    const buffers = await loadSoundBuffers(ctx, bundle.sounds, (sound) => Promise.resolve(audio[sound.file!]!))
    const bytes = await exportVideo(bundle, { kind: 'cut' }, buffers, () => undefined)
    for (const g of ws.generations) if (g.target.kind === 'scene' && g.target.sceneId === s.id && g.status !== 'generating') out[`${s.id}-v${g.version}.mp4`] = toBase64(bytes)
  }
  const stills: [string, string, string, number][] = [
    ['ref-lin', 'reading', 'cam-c', 110],
    ['ref-letter', 'reading', 'cam-b', 140],
    ['ref-tao', 'receiving', 'cam-a', 60],
    ['room-1', 'reading', 'cam-a', 0],
    ['room-2', 'reading', 'cam-e', 0],
    ['light-lamp', 'reading', 'cam-f', 0],
    ['upload-coat', 'reading', 'cam-d', 30],
  ]
  for (const [name, sceneId, camera, frame] of stills) {
    const bundle = sceneBundle(ws, sceneId)!
    const world = buildWorld(bundle)
    await world.ready
    const canvas = document.createElement('canvas')
    const r = forPreview(createExportRenderer(canvas, 640, 360))
    world.show(frame)
    r.render(world.scene, world.cameras[camera]!)
    out[`${name}.png`] = canvas.toDataURL('image/png').split(',')[1]!
    r.dispose()
  }
  out['steps.wav'] = toBase64(audio['letter-rustle.wav']!)
  return out
}

;(window as unknown as { forelensMeasure: unknown }).forelensMeasure = { s1, s5, s5Shots, s5Pictures, sampleMedia }
