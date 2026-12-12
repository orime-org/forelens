import * as THREE from 'three'

// The renderer settings the user sees while scrubbing. S1 measures against exactly these.
export function createPreviewRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  r.autoClear = false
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
