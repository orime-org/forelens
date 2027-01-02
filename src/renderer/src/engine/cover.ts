import * as THREE from 'three'
import { cameraAt, resolveSegments } from '../../../shared/edit-version.js'
import { evaluateFrame } from '../../../shared/evaluate.js'
import { isExtra, type SceneBundle } from '../../../shared/scene-file.js'
import type { SetView } from '../../../shared/window-request.js'
import { filmFrames } from './join-videos.js'
import { alive, createExportRenderer, forPreview, giveBack, takeExportRenderer } from './renderers.js'
import { corners } from './set-corners.js'
import { poseCamera } from './camera-view.js'
import { placeShot, segmentOf, type PlacedShot, type ShotOf } from './shot-cameras.js'
import type { DrawnAs } from './scene-graph.js'
import { buildWorld } from './world.js'

const COVER_WIDTH = 640

// Kept from one use to the next: a window has only so many WebGL contexts, and the pictures on the timeline are drawn
// again after every change to the scene.
let small: THREE.WebGLRenderer | null = null

// Frames of a scene as the preview shows them, through the camera that is on air on each, handed to `take` one by one on
// a canvas this wide.
async function drawFrames<T>(
  bundle: SceneBundle,
  frames: number[],
  width: number,
  take: (canvas: HTMLCanvasElement, frame: number) => T,
  as: DrawnAs = 'preview',
): Promise<(T | null)[]> {
  const world = buildWorld(bundle, { grid: false, as })
  try {
    await world.ready
    small = alive(small, () => forPreview(createExportRenderer(document.createElement('canvas'), width, width)))
    small.setSize(width, Math.round((width * bundle.height) / bundle.width), false)
    return frames.map((frame) => {
      const camera = world.cameras[cameraAt(bundle.cut, bundle.scene.lengthFrames, frame)]
      if (!camera) return null
      world.show(frame)
      small!.render(world.scene, camera)
      return take(small!.domElement, frame)
    })
  } finally {
    world.dispose()
  }
}

// The picture on a project's card: the middle of the scene through the camera that is on air there.
export async function drawCover(bundle: SceneBundle): Promise<Uint8Array | null> {
  const [picture] = await drawFrames(
    bundle,
    [Math.floor(bundle.scene.lengthFrames / 2)],
    COVER_WIDTH,
    (canvas) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85)),
  )
  const blob = await picture
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null
}

const END_WIDTH = 240

// The first and last picture of every shot of the cut, for the timeline: of the preview or, where there is one, of the
// finished film. A shot the film is too short for has none.
export async function drawShotEnds(bundle: SceneBundle, film: (() => Promise<Uint8Array>) | null): Promise<ShotEnds[]> {
  const shots = resolveSegments(bundle.cut, bundle.scene.lengthFrames)
  const frames = shots.flatMap((s) => [s.startFrame, s.endFrame - 1])
  const pictures = film
    ? await filmFrames(
        await film(),
        frames.map((f) => (f + 0.5) / bundle.fps),
        END_WIDTH,
      )
    : await drawFrames(bundle, frames, END_WIDTH, (canvas) => canvas.toDataURL('image/jpeg', 0.8))
  return shots.map((s, i) => ({ startFrame: s.startFrame, first: pictures[2 * i]!, last: pictures[2 * i + 1]! }))
}
export interface ShotEnds {
  startFrame: number
  first: string | null
  last: string | null
}

// A shot of the cut filmed as each of these shots of the library, one after the other: where its camera would stand and
// `count` pictures from its beginning to its end, or the one in its middle. `take` gets each as it is ready and answers false to stop.
export async function drawPlaced(
  bundle: SceneBundle,
  shotId: string,
  libraryIds: string[],
  of: Partial<ShotOf>,
  { width, count }: { width: number; count(placed: PlacedShot): number },
  take: (id: string, placed: PlacedShot | null, pictures: string[]) => boolean,
): Promise<void> {
  const world = buildWorld(bundle, { grid: false })
  const { startFrame, endFrame } = segmentOf(bundle, shotId)
  const height = Math.round((width * bundle.height) / bundle.width)
  const renderer = forPreview(await takeExportRenderer(document.createElement('canvas'), width, height))
  const seen = new THREE.PerspectiveCamera(50, bundle.width / bundle.height, 0.05, 200)
  try {
    await world.ready
    for (const id of libraryIds) {
      const placed = placeShot(world, bundle, shotId, id, of)
      const n = placed ? count(placed) : 0
      const frames =
        n === 1
          ? [Math.floor((startFrame + endFrame) / 2)]
          : Array.from({ length: n }, (_, i) => Math.round(startFrame + ((endFrame - 1 - startFrame) * i) / (n - 1)))
      const pictures = frames.map((frame) => {
        world.show(frame)
        poseCamera(seen, placed!.camera, frame, bundle.fps)
        renderer.render(world.scene, seen)
        return renderer.domElement.toDataURL('image/jpeg', 0.8)
      })
      if (!take(id, placed, pictures)) return
      // The window answers clicks between two of them.
      await new Promise((next) => setTimeout(next))
    }
  } finally {
    world.dispose()
    giveBack(renderer)
  }
}

// For an agent: the camera of one shot of the library, with six pictures through it on one sheet, as text.
export async function placeCamera(bundle: SceneBundle, shotId: string, libraryId: string, of: ShotOf): Promise<Uint8Array> {
  let answer: { placed: PlacedShot | null; sheet: string | null } = { placed: null, sheet: null }
  let pictures: string[] = []
  await drawPlaced(bundle, shotId, [libraryId], of, { width: 640, count: () => 6 }, (_, placed, drawn) => {
    answer = { placed, sheet: null }
    pictures = drawn
    return false
  })
  if (pictures.length > 0) {
    const sheet = await sheetOf(await Promise.all(pictures.map(async (p) => new Uint8Array(await (await fetch(p)).arrayBuffer()))))
    answer.sheet = btoa(Array.from(sheet, (b) => String.fromCharCode(b)).join(''))
  }
  return new TextEncoder().encode(JSON.stringify(answer))
}

// The white model at these frames, on one picture, each with its frame number.
export async function whiteFrames(bundle: SceneBundle, frames: number[]): Promise<Uint8Array> {
  const drawn = await drawFrames(
    bundle,
    frames,
    640,
    (canvas, frame) => {
      const labelled = new OffscreenCanvas(canvas.width, canvas.height)
      const g = labelled.getContext('2d')!
      g.drawImage(canvas, 0, 0)
      g.fillStyle = '#000'
      g.fillRect(0, 0, 90, 34)
      g.fillStyle = '#fff'
      g.font = '24px sans-serif'
      g.fillText(String(frame), 8, 25)
      return labelled.transferToImageBitmap()
    },
    'white',
  )
  return onOneSheet(drawn.filter((p) => p !== null))
}

// Several pictures side by side on one, in rows of three.
export const sheetOf = async (pictures: Uint8Array[]): Promise<Uint8Array> =>
  onOneSheet(await Promise.all(pictures.map((p) => createImageBitmap(new Blob([p as BlobPart])))))

// The pictures of a video at these seconds, the same way.
export const framesOf = async (bytes: Uint8Array, at: number[]): Promise<Uint8Array> => {
  const pictures = await filmFrames(bytes, at, 640)
  return onOneSheet(await Promise.all(pictures.flatMap((p) => (p ? [fetch(p).then(async (r) => createImageBitmap(await r.blob()))] : []))))
}

async function onOneSheet(images: ImageBitmap[]): Promise<Uint8Array> {
  const columns = Math.min(3, images.length)
  const width = 640
  const height = Math.round((width * images[0]!.height) / images[0]!.width)
  const canvas = new OffscreenCanvas(columns * width, Math.ceil(images.length / columns) * height)
  const g = canvas.getContext('2d')!
  images.forEach((image, i) => g.drawImage(image, (i % columns) * width, Math.floor(i / columns) * height, width, height))
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 })).arrayBuffer())
}

// A still to be painted over has no colours: a model that is given a blue box or a red door leaves some of them in the
// finished picture.
function withoutColor(g: CanvasRenderingContext2D, picture: HTMLCanvasElement): void {
  g.filter = 'grayscale(1)'
  g.drawImage(picture, 0, 0)
  g.filter = 'none'
}

// The set at its first frame without its people, or with its extras alone, for the pictures of the place to be painted over: as the preview shows
// it, in even daylight, from
// high in the two corners that see the most of it, or from where the caller says. A set often has walls on one side
// only, and the corner behind them shows nothing but their backs.
export async function photographSet(bundle: SceneBundle, corner: 0 | 1, view?: SetView, extras?: true): Promise<Uint8Array> {
  const world = buildWorld({ ...bundle, lights: [] }, { grid: false, as: 'preview' })
  await world.ready
  const canvas = document.createElement('canvas')
  const renderer = forPreview(await takeExportRenderer(canvas, bundle.width, bundle.height))
  try {
    world.show(0)
    // Where the set has no wall or ceiling the picture stays light, not black.
    world.scene.background = new THREE.Color(0xc8c8c8)
    const things = Object.entries(world.graph.nodes).flatMap(([id, node]) => {
      if (bundle.scene.entities[id]!.kind !== 'character') return [{ node, box: new THREE.Box3().setFromObject(node) }]
      node.visible = !!extras && isExtra(bundle, id)
      return []
    })
    world.scene.updateMatrixWorld(true)
    const camera = new THREE.PerspectiveCamera(60, bundle.width / bundle.height, 0.05, 1000)
    const stand = view ? { from: new THREE.Vector3(...view.from), at: new THREE.Vector3(...view.at) } : corners(things, bundle)[corner]!
    camera.position.copy(stand.from)
    camera.lookAt(stand.at)
    renderer.render(world.scene, camera)
    const grey = Object.assign(document.createElement('canvas'), { width: bundle.width, height: bundle.height })
    withoutColor(grey.getContext('2d')!, canvas)
    const blob = await new Promise<Blob | null>((resolve) => grey.toBlob(resolve, 'image/jpeg', 0.92))
    if (!blob) throw new Error('the picture of the set could not be made')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    world.dispose()
    giveBack(renderer)
  }
}

// One frame of a scene, through one camera or the one that is on air then, for a picture of that moment to be painted
// over: as the preview shows it, where a table looks like a table, in even daylight, without `without` and what is fixed to it. With a picture, the white model at the
// left and at the right that picture with the outlines of the white model drawn over it: what stands elsewhere or in
// another size shows by the lines, who is in front of what only by the white model itself.
export async function photographShot(
  bundle: SceneBundle,
  cameraId: string | null,
  frame: number,
  over?: Uint8Array,
  { without = [], view, color }: { without?: string[]; view?: SetView & { fov?: number }; color?: true } = {},
): Promise<Uint8Array> {
  const { width, height } = bundle
  const world = buildWorld({ ...bundle, lights: [] }, { grid: false, as: over ? 'white' : 'preview' })
  await world.ready
  const canvas = Object.assign(document.createElement('canvas'), { width: over ? width * 2 : width, height })
  const renderer = await takeExportRenderer(document.createElement('canvas'), width, height)
  if (!over) forPreview(renderer)
  try {
    const camera = view
      ? new THREE.PerspectiveCamera(view.fov ?? 40, width / height, 0.05, 1000)
      : world.cameras[cameraId ?? cameraAt(bundle.cut, bundle.scene.lengthFrames, frame)]
    if (view && camera) {
      camera.position.set(...view.from)
      camera.lookAt(...view.at)
    }
    if (!camera) throw new Error(`this scene has no camera ${cameraId ?? 'on air at this frame'}`)
    world.show(frame)
    const at = evaluateFrame(bundle.scene, frame)
    const leftOut = (id: string): boolean => without.includes(id) || (at[id]?.attachedTo ? leftOut(at[id].attachedTo.entityId) : false)
    for (const [id, node] of Object.entries(world.graph.nodes)) if (leftOut(id)) node.visible = false
    renderer.render(world.scene, camera)
    const g = canvas.getContext('2d', { willReadFrequently: true })!
    if (over || color) g.drawImage(renderer.domElement, 0, 0)
    else withoutColor(g, renderer.domElement)
    if (over) {
      const lines = outlines(g.getImageData(0, 0, width, height))
      const picture = await createImageBitmap(new Blob([over as BlobPart]))
      // A picture of another shape is cut to the film's, as the video model does with it.
      const scale = Math.max(width / picture.width, height / picture.height)
      g.drawImage(picture, (picture.width - width / scale) / 2, (picture.height - height / scale) / 2, width / scale, height / scale, width, 0, width, height)
      g.drawImage(await createImageBitmap(lines), width, 0)
    }
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
    if (!blob) throw new Error('the picture of the shot could not be made')
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    world.dispose()
    giveBack(renderer)
  }
}

// Red lines, three pixels wide, where the colour of a picture changes at once.
function outlines({ data, width, height }: ImageData): ImageData {
  const lines = new ImageData(width, height)
  const differs = (a: number, b: number): boolean =>
    Math.abs(data[a]! - data[b]!) + Math.abs(data[a + 1]! - data[b + 1]!) + Math.abs(data[a + 2]! - data[b + 2]!) > 24
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const at = (y * width + x) * 4
      if (!differs(at, at + 4) && !differs(at, at + width * 4)) continue
      for (const dy of [-1, 0, 1]) for (const dx of [-1, 0, 1]) lines.data.set([255, 40, 40, 255], ((y + dy) * width + x + dx) * 4)
    }
  return lines
}
