import * as THREE from 'three'
import { ExportProblem } from '../../../shared/export-plan.js'

// The renderer settings the user sees while scrubbing. S1 measures against exactly these.
export function createPreviewRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  r.autoClear = false
  // One picture is drawn through many cameras: whoever draws asks for its shadows once, with shadowMap.needsUpdate.
  r.shadowMap.autoUpdate = false
  return forPreview(r)
}

// The renderer, or a new one where its context was taken away: Chromium does not give one back that it took for being
// one too many.
export const alive = (r: THREE.WebGLRenderer | null, make: () => THREE.WebGLRenderer): THREE.WebGLRenderer =>
  r && !r.getContext().isContextLost() ? r : make()

// The preview's canvas and renderer are kept while the stage comes and goes, so the shaders are compiled once.
let kept: THREE.WebGLRenderer | null = null
export const previewRenderer = (): THREE.WebGLRenderer =>
  (kept = alive(kept, () => createPreviewRenderer(Object.assign(document.createElement('canvas'), { className: 'stage-canvas' }))))

// Done with a renderer. Without giving its context up it would hold it until the garbage collector comes by, and a window
// has only 16: the next one too many takes the oldest away, which is the preview's.
export function letGo(r: THREE.WebGLRenderer): void {
  r.forceContextLoss()
  r.dispose()
}

// Agents ask for pictures and videos at the same time; so many are drawn at once, the others wait their turn, and the
// renderers that stay keep their contexts.
let free = 8
const waiting: (() => void)[] = []

export async function takeExportRenderer(canvas: HTMLCanvasElement, width: number, height: number): Promise<THREE.WebGLRenderer> {
  if (free > 0) free--
  else await new Promise<void>((next) => waiting.push(next))
  try {
    return createExportRenderer(canvas, width, height)
  } catch (error) {
    passOn()
    throw error
  }
}

// It throws when the context went away meanwhile: what was drawn since is black.
export function giveBack(r: THREE.WebGLRenderer): void {
  const lost = r.getContext().isContextLost()
  letGo(r)
  passOn()
  if (lost) throw new ExportProblem('drawingLost')
}

function passOn(): void {
  const next = waiting.shift()
  if (next) next()
  else free++
}

// What the preview's world needs of a renderer: shadows, and highlights that roll off where lights add up.
export function forPreview(r: THREE.WebGLRenderer): THREE.WebGLRenderer {
  r.shadowMap.enabled = true
  r.toneMapping = THREE.NeutralToneMapping
  return r
}

// Flat colours read back exactly: no antialiasing, no colour-space conversion (ID pass, design 6.8).
export function createIdRenderer(canvas: HTMLCanvasElement, width: number, height: number): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true })
  r.outputColorSpace = THREE.LinearSRGBColorSpace
  r.setPixelRatio(1)
  r.setSize(width, height, false)
  r.setClearColor(0x000000, 1)
  return r
}

// The renderer settings used for every exported frame.
export function createExportRenderer(canvas: HTMLCanvasElement, width: number, height: number): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  r.setPixelRatio(1)
  r.setSize(width, height, false)
  r.setClearColor(0x000000, 1)
  return r
}
