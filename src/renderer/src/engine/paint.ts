import type * as THREE from 'three'
import { fitAspect, type Rect } from '../../../shared/camera.js'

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
