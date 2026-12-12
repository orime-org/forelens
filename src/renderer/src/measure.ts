// Spike S1 measurement page, opened only by the end-to-end tests (e2e/s1.spec.ts). It drives the same renderer
// factories, view painter and world builder as the app, so a mismatch here is a mismatch the user would see.
import './zod-config.js'
import { cameraAt } from '../../shared/edit-version.js'
import { evaluateFrame } from '../../shared/evaluate.js'
import { exportPlan } from '../../shared/export-plan.js'
import { angleBin, countColors, visibleFace, type AngleBin } from '../../shared/id-analysis.js'
import { bridge } from './bridge.js'
import { paintView } from './engine/paint.js'
import { createExportRenderer, createIdRenderer, createPreviewRenderer } from './engine/renderers.js'
import { applyFrame } from './engine/scene-graph.js'
import { renderExportFrame } from './engine/export-video.js'
import { paintIds, tintFaces } from './engine/id-buffer.js'
import { audioClockFrame, loadSoundBuffers, startSounds } from './engine/sound.js'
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
  // Time the pulse reaches the speakers minus the time the app's picture clock (audioClockFrame) first shows its frame.
  avErrorMs: number
}

// The first audio-clock time at which the picture clock shows `frame` (to 0.1 ms).
function pictureTimeOf(frame: number, startTime: number, fromFrame: number, fps: number, length: number, outputLatency: number): number {
  let lo = startTime
  let hi = startTime + (frame - fromFrame + 1) / fps + outputLatency + 1
  const shows = (t: number): boolean => audioClockFrame({ currentTime: t, outputLatency } as AudioContext, startTime, fromFrame, fps, length).frame >= frame
  while (hi - lo > 1e-4) {
    const mid = (lo + hi) / 2
    if (shows(mid)) hi = mid
    else lo = mid
  }
  return hi
}

// Starts playback from each frame, waits for the next clip's pulse to pass through the audio graph, and compares
// its audio-clock time with the time that clip's first frame is shown.
async function s3(fromFrames: number[]): Promise<{ trials: S3Trial[]; sampleRate: number; baseLatency: number; outputLatency: number; outputTimestamp: AudioTimestamp }> {
  const bundle = await bridge.getScene()
  const ctx = new AudioContext({ latencyHint: 'interactive' })
  await ctx.resume()
  await ctx.audioWorklet.addModule(new URL('./pulse-tap.js', location.href).href)
  const { buffers } = await loadSoundBuffers(ctx, bundle.sounds, bridge.getAudio)
  const mix = ctx.createGain()
  mix.connect(ctx.destination)
  const tap = new AudioWorkletNode(ctx, 'pulse-tap')
  mix.connect(tap)
  const trials: S3Trial[] = []
  for (const fromFrame of fromFrames) {
    const next = bundle.sounds.filter((s) => s.startFrame >= fromFrame).sort((a, b) => a.startFrame - b.startFrame)[0]
    if (!next) throw new Error(`no clip starts at or after frame ${fromFrame}`)
    // Trials start 0.2 s apart so the tap, which ignores pulses closer than 0.1 s, never drops the next one.
    const startTime = ctx.currentTime + 0.2
    const expected = startTime + (next.startFrame - fromFrame) / bundle.fps
    const heard = new Promise<number>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no pulse heard after frame ${fromFrame}`)), 5000)
      tap.port.onmessage = (e: MessageEvent<number>) => {
        if (e.data >= startTime) {
          clearTimeout(timer)
          resolve(e.data)
        }
      }
    })
    const stop = startSounds(ctx, mix, bundle.sounds, buffers, bundle.fps, fromFrame, startTime)
    const at = await heard
    stop()
    const latency = ctx.outputLatency || 0
    const shown = pictureTimeOf(next.startFrame, startTime, fromFrame, bundle.fps, bundle.scene.lengthFrames, latency)
    const ms = (sec: number): number => Math.round(sec * 1e6) / 1e3
    trials.push({ fromFrame, sound: next.id, pulseFrame: next.startFrame, scheduleErrorMs: ms(at - expected), avErrorMs: ms(at + latency - shown) })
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
  // Per prop with states: which of its faces the camera sees.
  faces: Record<string, 'front' | 'back' | 'hidden'>
  // Per person: angle band, or hidden when no pixel of them shows.
  people: Record<string, AngleBin | 'hidden'>
  pixels: Record<string, number>
}

// Spike S5: what each camera sees, read from the ID pass at export size.
async function s5(samples: S5Sample[]): Promise<S5Result[]> {
  const bundle = await bridge.getScene()
  const { width, height, scene } = bundle
  const world = buildWorld(bundle)
  const colors = paintIds(world)
  const canvas = document.createElement('canvas')
  const r = createIdRenderer(canvas, width, height)
  const results = samples.map(({ frame, camera }) => {
    const evaluated = evaluateFrame(scene, frame)
    applyFrame(world.graph, evaluated)
    r.render(world.scene, world.cameras[camera]!)
    const pixels = countColors(read(r.getContext(), width, height), colors)
    const at = bundle.cameras.find((c) => c.id === camera)!.position
    const faces: S5Result['faces'] = {}
    const people: S5Result['people'] = {}
    for (const [id, entity] of Object.entries(scene.entities)) {
      if (entity.kind === 'character') {
        const f = evaluated[id]!
        people[id] = (pixels[`${id}:body`] ?? 0) > 0 ? angleBin(f.yawDeg, f.position, at) : 'hidden'
      } else if (entity.states.length > 0) {
        faces[id] = visibleFace(pixels[`${id}:top`] ?? 0, pixels[`${id}:bottom`] ?? 0)
      }
    }
    return { frame, camera, faces, people, pixels }
  })
  r.dispose()
  return results
}

// Pictures for the person labelling S5 by eye: the normal render with each stateful prop's front white and back magenta.
async function s5Pictures(samples: S5Sample[], width: number, height: number): Promise<string[]> {
  const bundle = await bridge.getScene()
  const world = buildWorld(bundle)
  for (const [id, entity] of Object.entries(bundle.scene.entities)) {
    if (entity.kind === 'prop' && entity.states.length > 0) tintFaces(world, id, 0xffffff, 0xff00ff)
  }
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

;(window as unknown as { forelensMeasure: unknown }).forelensMeasure = { s1, s3, s5, s5Pictures }
