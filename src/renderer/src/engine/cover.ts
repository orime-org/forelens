import * as THREE from 'three'
import { cameraAt } from '../../../shared/edit-version.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { SetView } from '../../../shared/window-request.js'
import { createExportRenderer, forPreview } from './renderers.js'
import { buildWorld } from './world.js'

const COVER_WIDTH = 640

// The picture on a project's card: the middle of the scene through the camera that is on air there.
export async function drawCover(bundle: SceneBundle): Promise<Uint8Array | null> {
  const frame = Math.floor(bundle.scene.lengthFrames / 2)
  const world = buildWorld(bundle, { grid: false })
  await world.ready
  const camera = world.cameras[cameraAt(bundle.cut, bundle.scene.lengthFrames, frame)]
  if (!camera) return null
  const canvas = document.createElement('canvas')
  const renderer = forPreview(createExportRenderer(canvas, COVER_WIDTH, Math.round((COVER_WIDTH * bundle.height) / bundle.width)))
  try {
    world.show(frame)
    renderer.render(world.scene, camera)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    return blob && new Uint8Array(await blob.arrayBuffer())
  } finally {
    world.dispose()
    renderer.dispose()
  }
}

// The set at its first frame without its people, for the pictures of the place to be painted over: as the preview shows
// it, since a model that is given coloured boxes leaves some of them in the finished room, in even daylight, from
// high in the two corners that see the most of it, or from where the caller says. A set often has walls on one side
// only, and the corner behind them shows nothing but their backs.
export async function photographSet(bundle: SceneBundle, corner: 0 | 1, view?: SetView): Promise<Uint8Array> {
  const world = buildWorld({ ...bundle, lights: [] }, { grid: false, as: 'preview' })
  await world.ready
  const canvas = document.createElement('canvas')
  const renderer = forPreview(createExportRenderer(canvas, bundle.width, bundle.height))
  try {
    world.show(0)
    // Where the set has no wall or ceiling the picture stays light, not black.
    world.scene.background = new THREE.Color(0xc8c8c8)
    const things = Object.entries(world.graph.nodes).flatMap(([id, node]) => {
      if (bundle.scene.entities[id]!.kind !== 'character') return [{ node, box: new THREE.Box3().setFromObject(node) }]
      node.visible = false
      return []
    })
    world.scene.updateMatrixWorld(true)
    const camera = new THREE.PerspectiveCamera(60, bundle.width / bundle.height, 0.05, 1000)
    const stand = view ? { from: new THREE.Vector3(...view.from), at: new THREE.Vector3(...view.at) } : corners(things, bundle)[corner]!
    camera.position.copy(stand.from)
    camera.lookAt(stand.at)
    renderer.render(world.scene, camera)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
    if (!blob) throw new Error('the picture of the set could not be made')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    world.dispose()
    renderer.dispose()
  }
}

// One frame of a scene, through one camera or the one that is on air then, for a picture of that moment to be painted
// over: as the preview shows it, where a table looks like a table, in even daylight. With a picture, that picture with
// the outlines of the white model drawn over it: what stands elsewhere or in another size shows at a glance.
export async function photographShot(bundle: SceneBundle, cameraId: string | null, frame: number, over?: Uint8Array): Promise<Uint8Array> {
  const { width, height } = bundle
  const world = buildWorld({ ...bundle, lights: [] }, { grid: false, as: over ? 'white' : 'preview' })
  await world.ready
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const renderer = createExportRenderer(document.createElement('canvas'), width, height)
  if (!over) forPreview(renderer)
  try {
    const camera = world.cameras[cameraId ?? cameraAt(bundle.cut, bundle.scene.lengthFrames, frame)]
    if (!camera) throw new Error(`this scene has no camera ${cameraId ?? 'on air at this frame'}`)
    world.show(frame)
    renderer.render(world.scene, camera)
    const g = canvas.getContext('2d', { willReadFrequently: true })!
    g.drawImage(renderer.domElement, 0, 0)
    if (over) {
      const lines = outlines(g.getImageData(0, 0, width, height))
      const picture = await createImageBitmap(new Blob([over as BlobPart]))
      // A picture of another shape is cut to the film's, as the video model does with it.
      const scale = Math.max(width / picture.width, height / picture.height)
      g.drawImage(picture, (width - picture.width * scale) / 2, (height - picture.height * scale) / 2, picture.width * scale, picture.height * scale)
      g.drawImage(await createImageBitmap(lines), 0, 0)
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
    if (!blob) throw new Error('the picture of the shot could not be made')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    world.dispose()
    renderer.dispose()
  }
}

// Red lines, three pixels wide, where the colour of a picture changes at once.
function outlines({ data, width, height }: ImageData): ImageData {
  const lines = new ImageData(width, height)
  const differs = (a: number, b: number): boolean => Math.abs(data[a]! - data[b]!) + Math.abs(data[a + 1]! - data[b + 1]!) + Math.abs(data[a + 2]! - data[b + 2]!) > 24
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const at = (y * width + x) * 4
      if (!differs(at, at + 4) && !differs(at, at + width * 4)) continue
      for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) lines.data.set([255, 40, 40, 255], ((y + dy) * width + x + dx) * 4)
    }
  return lines
}

type Thing = { node: THREE.Object3D; box: THREE.Box3 }
type Stand = { from: THREE.Vector3; at: THREE.Vector3 }

// The four high corners of the set, those that see the most things first; of two that see as much, the one opposite
// the first.
function corners(all: Thing[], bundle: SceneBundle): Stand[] {
  const centre = (t: Thing): THREE.Vector3 => t.box.getCenter(new THREE.Vector3())
  const middleOf = (list: number[]): number => list.sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0
  const heart = new THREE.Vector3(middleOf(all.map((t) => centre(t).x)), 0, middleOf(all.map((t) => centre(t).z)))
  // What stands far off, such as the other end of a phone call, is another place.
  const things = all.filter((t) => t.box.distanceToPoint(heart) < 8)
  const box = things.reduce((b, t) => b.union(t.box), new THREE.Box3())
  if (box.isEmpty()) box.set(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 2, 2))
  const at = box.getCenter(new THREE.Vector3()).setY(Math.min(box.min.y + 0.8, box.max.y))
  if (bundle.room) box.set(new THREE.Vector3(...bundle.room.min), new THREE.Vector3(...bundle.room.max)).expandByScalar(-0.25)
  else box.expandByVector(new THREE.Vector3(1.2, 0, 1.2)).max.setY(Math.max(box.max.y - 0.2, 2.4))
  const ray = new THREE.Raycaster()
  const seen = (from: THREE.Vector3): number =>
    things.filter((t) => {
      ray.set(from, centre(t).sub(from).normalize())
      const hit = ray.intersectObjects(things.map((x) => x.node), true)[0]
      for (let o: THREE.Object3D | null = hit?.object ?? null; o; o = o.parent) if (o === t.node) return true
      return false
    }).length
  const stands = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, z]) => {
    const from = new THREE.Vector3(x ? box.max.x : box.min.x, box.max.y, z ? box.max.z : box.min.z)
    return { from, at, sees: seen(from) }
  })
  const first = stands.reduce((a, b) => (b.sees > a.sees ? b : a))
  const second = stands.filter((s) => s !== first).sort((a, b) => b.sees - a.sees || b.from.distanceTo(first.from) - a.from.distanceTo(first.from))[0]!
  return [first, second]
}
