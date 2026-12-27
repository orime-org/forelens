import type * as THREE from 'three'
import { fitAspect, type Rect } from '../../../shared/camera.js'

// Sizes the canvas to the box it fills, in whole device pixels, and returns the height it is drawn at. A drawing buffer
// stretched over a fractional height shifts each picture by a different part of a pixel depending on where it sits.
export function fitCanvas(r: THREE.WebGLRenderer, box: { width: number; height: number }): number {
  const dpr = window.devicePixelRatio
  const height = Math.floor(box.height * dpr) / dpr
  r.setSize(Math.floor(box.width * dpr) / dpr, height, true)
  return height
}

// Where an element's content starts and how large it is, inside its border, so a picture never runs under the border.
export function innerBox(el: Element): DOMRect {
  const b = el.getBoundingClientRect()
  return new DOMRect(b.left + el.clientLeft, b.top + el.clientTop, el.clientWidth, el.clientHeight)
}

// Paints one camera into a small canvas of its own, through a corner of the renderer's canvas: a picture inside a
// scrolling list has to be part of the page to move with it.
export function paintCard(
  r: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  card: HTMLCanvasElement,
  canvasHeight: number,
  aspect: number,
): void {
  const [width, height] = [card.clientWidth, card.clientHeight]
  const dpr = window.devicePixelRatio
  const [w, h] = [Math.round(width * dpr), Math.round(height * dpr)]
  if (w === 0 || h === 0) return
  if (card.width !== w || card.height !== h) Object.assign(card, { width: w, height: h })
  paintView(r, scene, camera, { x: 0, y: 0, width, height }, canvasHeight, aspect)
  card.getContext('2d')!.drawImage(r.domElement, 0, 0, w, h, 0, 0, w, h)
}

// Paints one camera into an area of the canvas: the area is cleared to black, then the picture is drawn letterboxed
// to the project aspect. Areas are in CSS pixels from the canvas's top-left corner.
export function paintView(r: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, area: Rect, canvasHeight: number, aspect: number): void {
  const fit = fitAspect(area, aspect)
  r.setScissorTest(true)
  r.setClearColor(0x000000, 1)
  r.setScissor(area.x, canvasHeight - area.y - area.height, area.width, area.height)
  r.setViewport(area.x, canvasHeight - area.y - area.height, area.width, area.height)
  r.clear()
  r.setScissor(fit.x, canvasHeight - fit.y - fit.height, fit.width, fit.height)
  r.setViewport(fit.x, canvasHeight - fit.y - fit.height, fit.width, fit.height)
  r.render(scene, camera)
}
