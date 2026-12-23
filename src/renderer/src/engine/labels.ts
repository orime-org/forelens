import * as THREE from 'three'
import { fitAspect, type Rect } from '../../../shared/camera.js'
import type { SceneGraph } from './scene-graph.js'

export interface Label {
  id: string
  name: string
  x: number
  y: number
  visible: boolean
  // Distance from the camera in metres; nearer names keep their place when two would overlap.
  depth: number
}

// A name floats this far above the top of its object, in metres.
const LABEL_LIFT = 0.15

// Screen positions of the names above each object, in the coordinates of `rect`, for one camera. A name sits above
// the top of what is drawn now, so it follows a seated person or a prop in another state.
export function labelPositions(graph: SceneGraph, names: Record<string, string>, camera: THREE.Camera, rect: Rect): Label[] {
  const box = new THREE.Box3()
  return Object.entries(graph.nodes).map(([id, node]) => {
    box.makeEmpty()
    // A person's pillar is as tall as they are now, drawn or not.
    const pillar = node.getObjectByName('pillar')
    if (pillar) box.setFromObject(pillar)
    else
      node.traverseVisible((o) => {
        if (o instanceof THREE.Mesh) box.expandByObject(o)
      })
    const point = node.getWorldPosition(new THREE.Vector3())
    point.y = (box.isEmpty() ? point.y : box.max.y) + LABEL_LIFT
    const view = point.clone().applyMatrix4(camera.matrixWorldInverse)
    point.project(camera)
    const visible = view.z < 0 && Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1
    return { id, name: names[id] ?? id, x: rect.x + ((point.x + 1) / 2) * rect.width, y: rect.y + ((1 - point.y) / 2) * rect.height, visible, depth: -view.z }
  })
}

// Labels for a viewer element whose picture is letterboxed to the project aspect.
// `keepOut` holds the boxes of what is drawn over the picture (its caption, the on-air badge, the picture-in-picture).
// `named` picks the objects that get a name.
export function viewerLabels(graph: SceneGraph, names: Record<string, string>, camera: THREE.Camera, viewer: { width: number; height: number }, aspect: number, keepOut: Rect[] = [], named: (id: string) => boolean = () => true): Label[] {
  const picture = fitAspect({ x: 0, y: 0, width: viewer.width, height: viewer.height }, aspect)
  return declutter(labelPositions(graph, names, camera, picture).filter((l) => named(l.id)), { picture, keepOut })
}

// Approximate size of a name box drawn with the caption font, in CSS pixels.
export const LABEL_BOX_HEIGHT = 20
const labelWidth = (name: string): number => [...name].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e80 ? 11 : 7), 0) + 12

const covers = (l: Label, r: Rect): boolean => {
  const half = labelWidth(l.name) / 2
  return l.x + half > r.x && l.x - half < r.x + r.width && l.y > r.y && l.y - LABEL_BOX_HEIGHT < r.y + r.height
}

// Lifts each name above any nearer name it would cover, so every name stays readable; then moves a name that would
// sit on something kept clear to just below it, and keeps every name whole inside the top of the picture.
export function declutter(labels: Label[], clear: { picture?: Rect; keepOut?: Rect[] } = {}): Label[] {
  const placed: Label[] = []
  for (const label of [...labels].filter((l) => l.visible).sort((a, b) => a.depth - b.depth)) {
    const next = { ...label }
    let moved = true
    while (moved) {
      moved = false
      for (const p of placed) {
        // Only a move upwards counts: a name a hair inside the box would otherwise be set to the same place forever.
        const above = p.y - LABEL_BOX_HEIGHT
        if (Math.abs(p.x - next.x) < (labelWidth(p.name) + labelWidth(next.name)) / 2 && Math.abs(p.y - next.y) < LABEL_BOX_HEIGHT && above < next.y) {
          next.y = above
          moved = true
        }
      }
    }
    for (const r of clear.keepOut ?? []) if (covers(next, r)) next.y = r.y + r.height + LABEL_BOX_HEIGHT
    if (clear.picture) next.y = Math.max(next.y, clear.picture.y + LABEL_BOX_HEIGHT)
    placed.push(next)
  }
  return labels.map((l) => placed.find((p) => p.id === l.id) ?? l)
}
