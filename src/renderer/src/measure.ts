// Spike S1 measurement page, opened only by the end-to-end tests (e2e/s1.spec.ts). It drives the same renderer
// factories, view painter and world builder as the app, so a mismatch here is a mismatch the user would see.
import './zod-config.js'
import { cameraAt } from '../../shared/edit-version.js'
import { evaluateFrame } from '../../shared/evaluate.js'
import { exportPlan } from '../../shared/export-plan.js'
import { shotCast } from '../../shared/id-analysis.js'
import { bridge } from './bridge.js'
import { paintView } from './engine/paint.js'
import { createExportRenderer, createPreviewRenderer } from './engine/renderers.js'
import { applyFrame } from './engine/scene-graph.js'
import { renderExportFrame } from './engine/export-video.js'
import { createIdPass } from './engine/id-buffer.js'
import { loadSoundBuffers, startPlayback } from './engine/sound.js'
import { buildWorld } from './engine/world.js'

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
  const bundle = await bridge.getScene()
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
  const previewWorld = buildWorld(bundle)
  const showPreview = (frame: number): void => {
    applyFrame(previewWorld.graph, evaluateFrame(scene, frame))
    paintView(preview, previewWorld.scene, previewWorld.cameras[cameraAt(cut, length, frame)]!, { x: 0, y: 0, width, height }, height, aspect)
  }

  const exportCanvas = document.createElement('canvas')
  const exporter = createExportRenderer(exportCanvas, width, height)
  const exportWorld = buildWorld(bundle)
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

export interface S3Trial {
  fromFrame: number
  sound: string
  pulseFrame: number
  // Audio-clock time the pulse passed through the graph minus the time it was scheduled for.
  scheduleErrorMs: number
  // When the pulse frame reaches the screen minus when the pulse reaches the speakers, both on the performance clock:
  // the frame is on screen at the display refresh after the playback loop draws it, and the browser's output
  // timestamp places the pulse's sample at the speakers.
  pictureErrorMs: number
}

const nextFrame = (): Promise<number> => new Promise((resolve) => requestAnimationFrame(resolve))

// Plays from each frame through the app's playback loop, waits for the next clip's pulse to pass through the audio
// graph, and records when the loop first shows that clip's first frame.
async function s3(fromFrames: number[]): Promise<{ trials: S3Trial[]; sampleRate: number; baseLatency: number; outputLatency: number; outputTimestamp: AudioTimestamp }> {
  const bundle = await bridge.getScene()
  const ctx = new AudioContext({ latencyHint: 'interactive' })
  await ctx.resume()
  await ctx.audioWorklet.addModule(new URL('./pulse-tap.js', location.href).href)
  const buffers = await loadSoundBuffers(ctx, bundle.sounds, bridge.getAudio)
  const mix = ctx.createGain()
  mix.connect(ctx.destination)
  const tap = new AudioWorkletNode(ctx, 'pulse-tap')
  mix.connect(tap)
  const ms = (sec: number): number => Math.round(sec * 1e6) / 1e3
  const trials: S3Trial[] = []
  for (const fromFrame of fromFrames) {
    const next = bundle.sounds.filter((s) => s.startFrame >= fromFrame).sort((a, b) => a.startFrame - b.startFrame)[0]
    if (!next) throw new Error(`no clip starts at or after frame ${fromFrame}`)
    // Trials start 0.2 s apart so the tap, which ignores pulses closer than 0.1 s, never drops the next one.
    await new Promise((resolve) => setTimeout(resolve, 200))
    const from = ctx.currentTime
    const heard = new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no pulse heard after frame ${fromFrame}`)), 5000)
      tap.port.onmessage = (e: MessageEvent<number>) => {
        if (e.data >= from) {
          clearTimeout(timer)
          resolve(e.data)
        }
      }
    })
    let drawn = false
    let onScreen: number | null = null
    const playback = startPlayback(ctx, mix, bundle, buffers, fromFrame, (p) => {
      if (drawn || p.frame < next.startFrame) return
      drawn = true
      requestAnimationFrame((vsync) => (onScreen = vsync))
    })
    const at = await heard
    for (let i = 0; onScreen === null && i < 120; i++) await nextFrame()
    playback.stop()
    if (onScreen === null) throw new Error(`frame ${next.startFrame} was never shown after frame ${fromFrame}`)
    const out = ctx.getOutputTimestamp()
    const atSpeakers = out.performanceTime! + (at - out.contextTime!) * 1000
    const expected = playback.startTime + (next.startFrame - fromFrame) / bundle.fps
    trials.push({ fromFrame, sound: next.id, pulseFrame: next.startFrame, scheduleErrorMs: ms(at - expected), pictureErrorMs: Math.round((onScreen - atSpeakers) * 1000) / 1000 })
  }
  const result = { trials, sampleRate: ctx.sampleRate, baseLatency: ctx.baseLatency, outputLatency: ctx.outputLatency, outputTimestamp: ctx.getOutputTimestamp() }
  await ctx.close()
  return result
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
  const pass = createIdPass(await bridge.getScene())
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
  const bundle = await bridge.getScene()
  const pass = createIdPass(bundle)
  const cast = shotCast(bundle.cut, bundle.scene.lengthFrames, pass.pixelsAt)
  pass.dispose()
  return cast
}

// Pictures for the person labelling S5 by eye: the normal render of each sample.
async function s5Pictures(samples: S5Sample[], width: number, height: number): Promise<string[]> {
  const bundle = await bridge.getScene()
  const world = buildWorld(bundle)
  const canvas = document.createElement('canvas')
  const r = createExportRenderer(canvas, width, height)
  const pictures = samples.map(({ frame, camera }) => {
    applyFrame(world.graph, evaluateFrame(bundle.scene, frame))
    r.render(world.scene, world.cameras[camera]!)
    return canvas.toDataURL('image/png')
  })
  r.dispose()
  return pictures
}

;(window as unknown as { forelensMeasure: unknown }).forelensMeasure = { s1, s3, s5, s5Shots, s5Pictures }
