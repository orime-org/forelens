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

// Where a point falls on the picture (-1 to 1 each way), how far in front of the camera it is, and whether it is seen.
function onPicture(point: THREE.Vector3, camera: THREE.Camera): { x: number; y: number; depth: number; inside: boolean } {
  const depth = -point.clone().applyMatrix4(camera.matrixWorldInverse).z
  const { x, y } = point.clone().project(camera)
  return { x, y, depth, inside: depth > 0 && Math.abs(x) <= 1 && Math.abs(y) <= 1 }
}

// Points spread through a box, close enough together that a close shot of a person holds some of them.
const pointsIn = (box: THREE.Box3): THREE.Vector3[] => {
  if (box.isEmpty()) return []
  const steps = (n: number): number[] => Array.from({ length: n }, (_, i) => i / (n - 1))
  return steps(17).flatMap((y) =>
    steps(3).flatMap((x) => steps(3).map((z) => new THREE.Vector3(x, y, z).multiply(box.getSize(new THREE.Vector3())).add(box.min))),
  )
}

// Screen positions of the names above each object, in the coordinates of `rect`, for one camera. A name sits above
// the top of what is drawn now, so it follows a seated person or a prop in another state. In a close shot that cuts the
// top off, the name stays at the edge of the picture for as long as any part of the object is in it.
export function labelPositions(
  graph: SceneGraph,
  names: Record<string, string>,
  camera: THREE.Camera,
  rect: Rect,
  named: (id: string) => boolean = () => true,
): Label[] {
  const box = new THREE.Box3()
  const nodes = Object.entries(graph.nodes).filter(([id]) => named(id))
  return nodes.map(([id, node]) => {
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
    const top = onPicture(point, camera)
    const seen = top.inside
      ? top
      : pointsIn(box)
          .map((p) => onPicture(p, camera))
          .filter((p) => p.inside)
          .sort((a, b) => b.y - a.y)[0]
    // The top itself gives the place while it is in front of the camera, so the name does not jump as the camera moves.
    const { x, y } = top.depth > 0 || !seen ? top : seen
    const edge = (n: number): number => THREE.MathUtils.clamp(n, -1, 1)
    return {
      id,
      name: names[id] ?? id,
      x: rect.x + ((edge(x) + 1) / 2) * rect.width,
      y: rect.y + ((1 - edge(y)) / 2) * rect.height,
      visible: !!seen,
      depth: (seen ?? top).depth,
    }
  })
}

// Labels for a viewer element whose picture is letterboxed to the project aspect.
// `keepOut` holds the boxes of what is drawn over the picture (its caption, the on-air badge, the picture-in-picture).
// `named` picks the objects that get a name.
export function viewerLabels(
  graph: SceneGraph,
  names: Record<string, string>,
  camera: THREE.Camera,
  viewer: { width: number; height: number },
  aspect: number,
  keepOut: Rect[] = [],
  named: (id: string) => boolean = () => true,
): Label[] {
  const picture = fitAspect({ x: 0, y: 0, width: viewer.width, height: viewer.height }, aspect)
  return declutter(labelPositions(graph, names, camera, picture, named), { picture, keepOut })
}

// Approximate size of a name box drawn with the caption font, in CSS pixels.
export const LABEL_BOX_HEIGHT = 20
const labelWidth = (name: string): number => [...name].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e80 ? 11 : 7), 0) + 12

const covers = (l: Label, r: Rect): boolean => {
  const half = labelWidth(l.name) / 2
  return l.x + half > r.x && l.x - half < r.x + r.width && l.y > r.y && l.y - LABEL_BOX_HEIGHT < r.y + r.height
}

// Lifts each name above any nearer name it would cover, so every name stays readable; then moves a name that would
// sit on something kept clear to just below it, and keeps every name whole inside the picture.
export function declutter(labels: Label[], clear: { picture?: Rect; keepOut?: Rect[] } = {}): Label[] {
  const placed: Label[] = []
  for (const label of [...labels].filter((l) => l.visible).sort((a, b) => a.depth - b.depth)) {
    const next = { ...label }
    if (clear.picture) {
      const half = labelWidth(next.name) / 2
      next.x = THREE.MathUtils.clamp(next.x, clear.picture.x + half, clear.picture.x + clear.picture.width - half)
    }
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
