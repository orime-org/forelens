import * as THREE from 'three'
import { fitAspect, type Rect } from '../../../shared/camera.js'
import type { Shapes } from '../../../shared/prefab.js'
import type { SceneGraph } from './scene-graph.js'

export interface Label {
  id: string
  name: string
  x: number
  y: number
  visible: boolean
}

// A name floats this far above the top of its object, in metres.
const LABEL_LIFT = 0.15

// Screen positions of the names above each object, in the coordinates of `rect`, for one camera.
export function labelPositions(graph: SceneGraph, names: Record<string, string>, shapes: Shapes, camera: THREE.Camera, rect: Rect): Label[] {
  const point = new THREE.Vector3()
  return Object.entries(graph.nodes).map(([id, node]) => {
    node.getWorldPosition(point)
    point.y += (shapes[id]?.size[1] ?? 0) + LABEL_LIFT
    const view = point.clone().applyMatrix4(camera.matrixWorldInverse)
    point.project(camera)
    const visible = view.z < 0 && Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1
    return { id, name: names[id] ?? id, x: rect.x + ((point.x + 1) / 2) * rect.width, y: rect.y + ((1 - point.y) / 2) * rect.height, visible }
  })
}

// Labels for a viewer element whose picture is letterboxed to the project aspect.
export function viewerLabels(graph: SceneGraph, names: Record<string, string>, shapes: Shapes, camera: THREE.Camera, viewer: { width: number; height: number }, aspect: number): Label[] {
  return labelPositions(graph, names, shapes, camera, fitAspect({ x: 0, y: 0, width: viewer.width, height: viewer.height }, aspect))
}
