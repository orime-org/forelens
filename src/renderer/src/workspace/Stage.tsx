import type { StateOf } from './clip-states.js'
import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react'
import * as THREE from 'three'
import { MapControls } from 'three/examples/jsm/controls/MapControls.js'
import { cameraAt } from '../../../shared/edit-version.js'
import { fitAspect } from '../../../shared/camera.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import type { Cue } from '../../../shared/subtitles.js'
import type { Annotation, FreePose, Generation, PictureView } from '../../../shared/workspace/records.js'
import { createIdPass, type IdPass } from '../engine/id-buffer.js'
import { viewerLabels, type Label } from '../engine/labels.js'
import { fitCanvas, innerBox, paintCard, paintView } from '../engine/paint.js'
import { previewRenderer } from '../engine/renderers.js'
import { buildWorld } from '../engine/world.js'
import { cameraMarks } from '../engine/camera-marks.js'
import { drawPath, sizePathMarks } from '../engine/path-marks.js'
import type { Vec3 } from '../../../shared/operations.js'
import type { Translate } from '../i18n.js'
import type { Look, pinOf, PreviewView } from '../app/workspace.js'
import { Pin } from './Pin.js'
import { SubtitlesOver } from './Subtitles.js'

// What the small picture above the list at the left shows: the other look, or the cut while a camera is followed.
export type Pip = { kind: 'cut' } | { kind: 'final'; generation: Generation } | null

export interface Pick {
  // The picture drawn where the user pointed: the finished video in the final look, otherwise the preview (the preview
  // look, or the final look of a scene without a finished video).
  look: Look
  x: number
  y: number
  entityId: string | null
  // Where on the preview: the view and the camera drawing it.
  view?: PictureView
}

// The free view's camera and what it looks at. The app keeps the one for the scene on screen and makes a new one
// when the scene or project changes.
export interface FreeRig {
  camera: THREE.PerspectiveCamera
  target: THREE.Vector3
  // Whether it has been put before its scene; from then on it stays where the user leaves it.
  aimed: boolean
}
export function newFreeRig(): FreeRig {
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.05, 200)
  camera.layers.enable(1)
  return { camera, target: new THREE.Vector3(), aimed: false }
}

// Puts the free view above what is filmed: all the scene's cameras and what is three metres ahead of each. A set may
// stand anywhere, so no fixed place would do.
function aimAt(rig: FreeRig, cameras: THREE.Camera[]): void {
  const box = new THREE.Box3()
  for (const c of cameras) {
    c.updateWorldMatrix(true, false)
    box.expandByPoint(new THREE.Vector3().setFromMatrixPosition(c.matrixWorld)).expandByPoint(new THREE.Vector3(0, 0, -3).applyMatrix4(c.matrixWorld))
  }
  if (!box.isEmpty()) box.getCenter(rig.target).setY(0)
  const far = THREE.MathUtils.clamp(box.isEmpty() ? 0 : box.getSize(new THREE.Vector3()).length() * 1.2, 8, 20)
  rig.camera.position.set(0, 0.75, 0.66).setLength(far).add(rig.target)
  rig.aimed = true
}

// What sits over the picture and does its own job when clicked: a click there is not a click on the picture.
const OVER_PICTURE = '.pin, .genbar, .overlay, .path-bar'

const poseOf = (camera: THREE.Camera, controls: MapControls): FreePose => ({ position: camera.position.toArray(), target: controls.target.toArray() })
const samePose = (a: FreePose, b: FreePose): boolean => [...a.position, ...a.target].every((v, i) => Math.abs(v - [...b.position, ...b.target][i]!) < 1e-3)
// While annotating, a drag on the free view points at something; the wheel still zooms.
const holdStill = (controls: MapControls, still: boolean): void => {
  controls.enablePan = !still
  controls.enableRotate = !still
}

interface Props {
  bundle: SceneBundle
  // May lie past the white model's last frame while a longer finished video is shown.
  frame: number
  look: Look
  view: PreviewView
  freeRig: FreeRig
  // The finished versions of this scene, newest first, and the one shown in the final look.
  versions: Generation[]
  // How one of them stands; none when it passed.
  stateOf: StateOf
  final: Generation | null
  inUseId: string | null
  // The second edit version drawn beside the first while comparing.
  compare: SceneBundle | null
  // Whether the preview plays beside the finished video, as large.
  beside: boolean
  annotating: boolean
  // Whether the ground grid shows in the preview.
  grid: boolean
  pins: ReturnType<typeof pinOf>[]
  // Ids lit for a few seconds after Take a look: entities and annotations.
  highlight: ReadonlySet<string>
  // Where playback was started from; the token changes on every start, so starting over from the same frame restarts the
  // video. Null while nothing plays.
  started: { from: number; token: number } | null
  // The finished film that plays after this one, loaded ahead.
  nextVideo: string | null
  onFilmLength(url: string, seconds: number): void
  // How loud this film plays, so that every scene of the whole film is equally loud.
  volume: number
  // Drawn over the picture; none while they are switched off.
  subtitles: Cue[]
  t: Translate
  onView(view: PreviewView): void
  onFinal(generationId: string): void
  onSwapPip(): void
  onFinalFrame(frame: number, ended: boolean): void
  onPick(pick: Pick): void
  onPin(annotation: Annotation): void
  status: ReactNode
  overlay: ReactNode
  // The path of the walk being adjusted, drawn and dragged on the free view (design 6.10.3).
  path: Vec3[] | null
  // Settles once the change is saved or refused.
  onPath(path: Vec3[]): Promise<void>
  onPathDone(): void
}

const PIN_WINDOW_FRAMES = 36

export function Stage(props: Props): JSX.Element {
  const { bundle, look, view, versions, final, inUseId, compare, annotating, pins, highlight, t } = props
  // Without a finished video the final look shows the preview of the cut and plays on the preview clock.
  const finalVideo = look === 'final' ? (final?.videoUrl ?? null) : null
  const drawn: Look = finalVideo ? 'final' : 'preview'
  const beside = props.beside && drawn === 'final'
  // The view on screen: the final look without a finished video shows the cut.
  const shown: PreviewView = look === 'preview' ? view : { kind: 'cut' }
  const free = shown.kind === 'free'
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const second = useRef<HTMLDivElement>(null)
  const pipBox = useRef<HTMLButtonElement>(null)
  const thumbs = useRef<Record<string, HTMLCanvasElement | null>>({})
  const renderer = useRef<THREE.WebGLRenderer | null>(null)
  const [undrawable, setUndrawable] = useState(false)
  // Opening the stage asks for several draws at once; they wait for the one that comes when it is laid out.
  const laidOut = useRef(false)
  const video = useRef<HTMLVideoElement>(null)
  const pipVideo = useRef<HTMLVideoElement>(null)
  // The finished films with a picture to show.
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(new Set())
  const [labels, setLabels] = useState<Label[]>([])
  const aspect = bundle.width / bundle.height
  // The white model stands on its last frame while a finished video goes on.
  const frame = Math.min(props.frame, bundle.scene.lengthFrames - 1)
  const liveCamera = cameraAt(bundle.cut, bundle.scene.lengthFrames, frame)
  const viewerCamera = shown.kind === 'camera' ? shown.cameraId : liveCamera
  const world = useMemo(() => buildWorld(bundle, { grid: props.grid }), [bundle, props.grid])
  // Model files and the people are read after the world is built; the preview is painted again once they are in.
  const [modelsIn, setModelsIn] = useState(0)
  useEffect(() => {
    void world.ready.then(() => setModelsIn((n) => n + 1))
    return () => world.dispose()
  }, [world])

  const { camera: freeCamera, target: freeTarget } = props.freeRig
  useEffect(() => {
    freeCamera.aspect = aspect
    freeCamera.updateProjectionMatrix()
  }, [freeCamera, aspect])
  // Each scene camera and the way it goes, seen only by the free view.
  const cameras = useMemo(
    () =>
      bundle.cameras.map((c) => {
        const marks = cameraMarks(c, world.cameras[c.id]!)
        world.scene.add(marks.group)
        return { id: c.id, marks }
      }),
    [world, bundle],
  )
  useEffect(() => () => cameras.forEach((c) => c.marks.dispose()), [cameras])
  const controls = useRef<MapControls | null>(null)
  // Where the free camera is, kept up to date by the controls' change events; a free-view note stores this pose and
  // its pin is compared with it.
  const [freePose, setFreePose] = useState<FreePose | null>(null)
  useEffect(() => {
    if (!free || !surface.current) return
    if (!props.freeRig.aimed) aimAt(props.freeRig, Object.values(world.cameras))
    const c = new MapControls(freeCamera, surface.current)
    c.target = freeTarget
    c.minDistance = 2
    c.maxDistance = 25
    c.addEventListener('change', () => {
      setFreePose(poseOf(freeCamera, c))
      latestDraw.current()
    })
    c.update()
    holdStill(c, annotating)
    controls.current = c
    return () => {
      c.dispose()
      controls.current = null
      setFreePose(null)
    }
  }, [freeCamera, freeTarget, free])
  useEffect(() => {
    if (controls.current) holdStill(controls.current, annotating)
  }, [annotating])

  // The path being adjusted: a point dragged moves on the ground, or up and down with Shift held; Alt and a click on a
  // stretch adds a point there; Delete takes out the picked point. The first point is where the walk starts, the
  // mover's place, and is neither dragged nor taken out.
  const editing = free && !annotating && drawn === 'preview' ? props.path : null
  const adjusting = editing !== null
  const [draft, setDraft] = useState<Vec3[] | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const pickedNow = useRef<number | null>(null)
  pickedNow.current = picked
  useEffect(() => setDraft(null), [props.path])
  const pathGroup = useMemo(() => {
    const g = new THREE.Group()
    world.scene.add(g)
    return g
  }, [world])
  const shownPath = editing ? (draft ?? editing) : null
  useEffect(() => {
    drawPath(pathGroup, shownPath, picked)
    latestDraw.current()
  }, [pathGroup, shownPath, picked])
  const latestPath = useRef({ path: editing, onPath: props.onPath })
  latestPath.current = { path: editing, onPath: props.onPath }
  useEffect(() => {
    const el = viewer.current
    if (!el || !editing) return
    const rayAt = (e: PointerEvent): THREE.Raycaster => {
      const b = innerBox(el)
      const fit = fitAspect({ x: 0, y: 0, width: b.width, height: b.height }, aspect)
      const r = new THREE.Raycaster()
      r.layers.enable(1)
      // A line is picked a few pixels either side of its drawn width.
      ;(r.params as { Line2?: { threshold: number } }).Line2 = { threshold: 8 }
      r.setFromCamera(new THREE.Vector2(((e.clientX - b.left - fit.x) / fit.width) * 2 - 1, -((e.clientY - b.top - fit.y) / fit.height) * 2 + 1), freeCamera)
      return r
    }
    const round = (v: THREE.Vector3): Vec3 => [Math.round(v.x * 100) / 100, Math.max(0, Math.round(v.y * 100) / 100), Math.round(v.z * 100) / 100]
    let drag: { index: number; plane: THREE.Plane; points: Vec3[]; pointerId: number; moved: boolean } | null = null
    const down = (e: PointerEvent): void => {
      const path = latestPath.current.path
      if (e.button !== 0 || !path || (e.target as HTMLElement).closest(OVER_PICTURE)) return
      // A point is picked before the line it sits on.
      const hits = rayAt(e).intersectObjects(pathGroup.children, false)
      const hit = hits.find((h) => h.object.userData.point !== undefined) ?? hits[0]
      if (!hit) return setPicked(null)
      e.stopPropagation()
      if (hit.object.userData.point === 0) return setPicked(null)
      if (hit.object.userData.point !== undefined) {
        const index = hit.object.userData.point as number
        const at = new THREE.Vector3(...path[index]!)
        const facing = freeCamera.getWorldDirection(new THREE.Vector3()).setY(0).normalize()
        const plane = e.shiftKey ? new THREE.Plane().setFromNormalAndCoplanarPoint(facing, at) : new THREE.Plane(new THREE.Vector3(0, 1, 0), -at.y)
        if (controls.current) controls.current.enabled = false
        drag = { index, plane, points: path.map((p) => [...p] as Vec3), pointerId: e.pointerId, moved: false }
        setPicked(index)
        el.setPointerCapture(e.pointerId)
      } else if (e.altKey && hit.object.userData.segment !== undefined) {
        const after = (hit.object.userData.segment as number) + 1
        void latestPath.current.onPath([...path.slice(0, after), round(hit.point.setY(path[after - 1]![1])), ...path.slice(after)])
        setPicked(after)
      }
    }
    const move = (e: PointerEvent): void => {
      if (!drag) return
      const p = rayAt(e).ray.intersectPlane(drag.plane, new THREE.Vector3())
      if (!p) return
      const next = round(p)
      if (next.some((v, i) => v !== drag!.points[drag!.index]![i])) drag.moved = true
      drag.points[drag.index] = next
      setDraft([...drag.points])
    }
    const up = (): void => {
      if (!drag) return
      if (el.hasPointerCapture(drag.pointerId)) el.releasePointerCapture(drag.pointerId)
      if (controls.current) controls.current.enabled = true
      // Saved, the path comes back as the scene's; refused, the scene's path is the one kept. Either way the drag's
      // own drawing goes, unless another drag has begun meanwhile.
      if (drag.moved) void latestPath.current.onPath(drag.points).finally(() => drag || setDraft(null))
      drag = null
    }
    const key = (e: KeyboardEvent): void => {
      const path = latestPath.current.path
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || !path || (e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
      const index = pickedNow.current
      if (index === null || index === 0 || path.length <= 2) return
      void latestPath.current.onPath(path.filter((_, i) => i !== index))
      setPicked(null)
    }
    el.addEventListener('pointerdown', down, true)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    window.addEventListener('keydown', key)
    return () => {
      el.removeEventListener('pointerdown', down, true)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      window.removeEventListener('keydown', key)
    }
  }, [editing !== null, pathGroup, freeCamera, aspect])
  // Opening a free-view note is one jump to where it was made: the camera moves there and the request is dropped, so
  // the next open jumps again and nothing later pulls the camera back.
  const goTo = view.kind === 'free' ? view.pose : undefined
  useEffect(() => {
    const c = controls.current
    if (!c || !goTo) return
    freeCamera.position.fromArray(goTo.position)
    freeTarget.fromArray(goTo.target)
    c.update()
    props.onView({ kind: 'free' })
  }, [goTo, free])

  const pip: Pip =
    look === 'final'
      ? finalVideo && !beside
        ? { kind: 'cut' }
        : null
      : shown.kind !== 'cut'
        ? { kind: 'cut' }
        : final?.videoUrl
          ? { kind: 'final', generation: final }
          : null

  const draw = useCallback(() => {
    const r = renderer.current
    const box = host.current?.getBoundingClientRect()
    if (!r || !box || !laidOut.current) return
    performance.mark('forelens-draw', { detail: frame })
    const height = fitCanvas(r, box)
    world.show(frame)
    r.shadowMap.needsUpdate = true
    // While a path is adjusted the cameras step back, so the path is the line that stands out.
    for (const { id, marks } of cameras) marks.show(id === liveCamera, adjusting)
    if (look === 'preview') {
      // The thumbnails in sight and a screen beyond, so scrolling to them finds them painted.
      for (const c of bundle.cameras) {
        const card = thumbs.current[c.id]
        const b = card?.getBoundingClientRect()
        if (card && b && b.bottom > box.top - box.height && b.top < box.bottom + box.height)
          paintCard(r, world.scene, world.cameras[c.id]!, card, height, aspect)
      }
    }
    r.setScissorTest(false)
    r.setClearColor(0x000000, 0)
    r.clear()
    const paint = (el: Element | null | undefined, camera: THREE.Camera | undefined): void => {
      if (!el || !camera) return
      const b = innerBox(el)
      paintView(r, world.scene, camera, { x: b.left - box.left, y: b.top - box.top, width: b.width, height: b.height }, height, aspect)
    }
    if (look === 'preview' && compare && second.current) {
      paint(second.current, world.cameras[cameraAt(compare.cut, bundle.scene.lengthFrames, frame)])
    }
    if (beside) paint(second.current, world.cameras[liveCamera])
    if (drawn === 'preview' && free && viewer.current) {
      const b = innerBox(viewer.current)
      const size = fitAspect({ x: 0, y: 0, width: b.width, height: b.height }, aspect)
      for (const g of [pathGroup, ...cameras.map((c) => c.marks.group)]) sizePathMarks(g, freeCamera, size)
    }
    if (drawn === 'preview') paint(viewer.current, free ? freeCamera : world.cameras[viewerCamera])
    if (pip?.kind === 'cut') paint(pipBox.current, world.cameras[liveCamera])
    const v = viewer.current
    const camera = free ? freeCamera : world.cameras[viewerCamera]
    if (v && camera && drawn === 'preview') {
      const b = innerBox(v)
      const keepOut = [...v.querySelectorAll(':scope > .viewer-name, :scope > .viewer-onair')].map((el) => {
        const r = el.getBoundingClientRect()
        return { x: r.left - b.left, y: r.top - b.top, width: r.width, height: r.height }
      })
      // Names are drawn over the canvas as page elements, so they never reach an exported video. Only the characters are
      // named: a set has dozens of props, and their names would cover the picture.
      const named = (id: string): boolean => bundle.scene.entities[id]?.kind === 'character'
      setLabels(viewerLabels(world.graph, bundle.names, camera, b, aspect, keepOut, named))
    } else setLabels([])
  }, [
    world,
    bundle,
    frame,
    aspect,
    viewerCamera,
    liveCamera,
    look,
    drawn,
    free,
    compare,
    beside,
    freeCamera,
    cameras,
    pip?.kind,
    pathGroup,
    adjusting,
    modelsIn,
  ])

  const latestDraw = useRef(draw)
  latestDraw.current = draw
  // Should the graphics card take the picture away, a new one takes its place.
  useEffect(() => {
    let timer = 0
    let failed = 0
    const put = (): void => {
      renderer.current?.domElement.remove()
      try {
        const r = previewRenderer()
        r.setPixelRatio(window.devicePixelRatio)
        r.domElement.addEventListener('webglcontextlost', lost, { once: true })
        host.current!.prepend(r.domElement)
        renderer.current = r
        failed = 0
        setUndrawable(false)
        latestDraw.current()
      } catch {
        // The graphics process may be on its way back up. After two seconds the user is told, and it is tried on.
        if (++failed === 4) setUndrawable(true)
        lost()
      }
    }
    const lost = (): void => void (timer = window.setTimeout(put, 500))
    put()
    return () => {
      clearTimeout(timer)
      renderer.current?.domElement.removeEventListener('webglcontextlost', lost)
      renderer.current?.domElement.remove()
    }
  }, [])
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      laidOut.current = true
      latestDraw.current()
    })
    if (host.current) observer.observe(host.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => draw(), [draw])

  // The finished video follows the timeline while stopped and drives it while playing.
  const fps = bundle.fps
  useEffect(() => {
    const v = video.current
    if (v && finalVideo && !props.started && Math.abs(v.currentTime - props.frame / fps) > 0.5 / fps) v.currentTime = props.frame / fps
  }, [props.frame, fps, props.started, finalVideo])
  useEffect(() => {
    if (video.current) video.current.volume = props.volume
  }, [props.volume, finalVideo])
  // The token counts as started whichever film plays it: a new start begins where it was asked to, not at the frame the
  // scene before it ended on, and a change of version while playing carries on.
  const startedToken = useRef(0)
  useEffect(() => {
    const v = video.current
    if (!v || !finalVideo) return
    if (!props.started) return v.pause()
    const from = (startedToken.current === props.started.token ? props.frame : props.started.from) / fps
    // A film loaded ahead stands at its beginning; moving it there again would take its picture away for a moment.
    if (Math.abs(v.currentTime - from) > 0.5 / fps) v.currentTime = from
    startedToken.current = props.started.token
    void v.play()
    let id = requestAnimationFrame(function tick() {
      props.onFinalFrame(Math.floor(v.currentTime * fps), v.ended)
      if (!v.ended) id = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(id)
  }, [props.started, finalVideo])
  useEffect(() => {
    const v = pipVideo.current
    if (v && Math.abs(v.currentTime - frame / fps) > 1 / fps) v.currentTime = frame / fps
  }, [frame, fps, pip?.kind])

  const idPass = useRef<IdPass | null>(null)
  useEffect(
    () => () => {
      idPass.current?.dispose()
      idPass.current = null
    },
    [bundle],
  )
  const pick = (e: React.MouseEvent<HTMLDivElement>): void => {
    if (!annotating || !viewer.current || (e.target as HTMLElement).closest(OVER_PICTURE)) return
    const b = innerBox(viewer.current)
    const fit = fitAspect({ x: 0, y: 0, width: b.width, height: b.height }, aspect)
    const x = (e.clientX - b.left - fit.x) / fit.width
    const y = (e.clientY - b.top - fit.y) / fit.height
    if (x < 0 || x > 1 || y < 0 || y > 1) return
    if (drawn === 'final') return props.onPick({ look: drawn, x, y, entityId: null })
    const at: PictureView | null =
      shown.kind === 'free'
        ? freePose && { kind: 'free', pose: freePose }
        : shown.kind === 'camera'
          ? { kind: 'camera', cameraId: viewerCamera }
          : { kind: 'cut', cameraId: viewerCamera, cutId: bundle.cut.id }
    if (!at) return
    idPass.current ??= createIdPass(bundle)
    const entityId = idPass.current.entityAt(frame, free ? freeCamera : viewerCamera, x, y)
    props.onPick({ look: drawn, x, y, entityId, view: at })
  }

  const focal = (id: string): string => `${bundle.cameras.find((c) => c.id === id)?.focalLength ?? ''}mm`
  const viewerLabel =
    look === 'final'
      ? final?.videoUrl
        ? `${t('viewer.final', { version: final.version })}${final.mode === 'trial' ? ` · ${t('asset.trial')}` : ''}`
        : t('viewer.noFinal')
      : shown.kind === 'free'
        ? t('viewer.free')
        : shown.kind === 'camera'
          ? t(viewerCamera === liveCamera ? 'viewer.followLive' : 'viewer.follow', { camera: viewerCamera, focal: focal(viewerCamera) })
          : t('viewer.preview', { camera: liveCamera, focal: focal(liveCamera) })
  // A pin shows only where the picture is the one it was made on: the same look, near the same frame, on the preview
  // the same camera (in the free view the same pose), on a finished video the same version.
  const onSamePicture = (v: PictureView | undefined): boolean =>
    v?.kind === 'free' ? free && freePose !== null && samePose(v.pose, freePose) : !free && v?.cameraId === viewerCamera
  const visiblePins = pins.filter(
    ({ annotation: { on } }) =>
      on.kind === 'picture' &&
      on.look === drawn &&
      Math.abs(on.frame - props.frame) <= PIN_WINDOW_FRAMES &&
      (on.look === 'preview' ? onSamePicture(on.view) : !on.generationId || on.generationId === final?.id),
  )

  return (
    <div className={`vbody${finalVideo ? ' final' : ''}`} ref={host}>
      <div className="viewer-side">
        {pip && (
          <button
            ref={pipBox}
            className={`thumb pip${pip.kind === 'final' ? ' pip-final' : ''}`}
            data-testid="pip"
            title={t('viewer.pipSwap')}
            onClick={props.onSwapPip}
          >
            {pip.kind === 'final' && pip.generation.videoUrl && <video ref={pipVideo} src={pip.generation.videoUrl} muted />}
            <span className="viewport-label">
              {pip.kind === 'final' ? t('viewer.final', { version: pip.generation.version }) : t(look === 'final' ? 'viewer.lookPreview' : 'viewer.cut')}
            </span>
          </button>
        )}
        <div className="thumbs" onScroll={() => latestDraw.current()}>
          {look === 'preview' ? (
            bundle.cameras.map((c) => (
              <button
                key={c.id}
                data-testid={`thumb-${c.id}`}
                className={`thumb${c.id === liveCamera ? ' live' : ''}${shown.kind === 'camera' && shown.cameraId === c.id ? ' sel' : ''}`}
                onClick={() => props.onView({ kind: 'camera', cameraId: c.id })}
              >
                <canvas
                  className="card-canvas"
                  ref={(el) => {
                    thumbs.current[c.id] = el
                  }}
                />
                <span className="viewport-label">
                  {c.id} · {focal(c.id)}
                </span>
                {c.id === liveCamera && <span className="on-air-badge">{t('viewer.onAir')}</span>}
              </button>
            ))
          ) : versions.length === 0 ? (
            <p className="none">{t('viewer.noFinal')}</p>
          ) : (
            versions.map((g) => (
              <button
                key={g.id}
                data-testid={`version-${g.version}`}
                className={`thumb thumb-version${final?.id === g.id ? ' sel' : ''}`}
                onClick={() => props.onFinal(g.id)}
              >
                {g.videoUrl && <video src={g.videoUrl} muted preload="metadata" />}
                <span className="viewport-label">
                  {t('viewer.version', { version: g.version })}
                  {g.mode === 'trial' && ` · ${t('asset.trial')}`}
                  {props.stateOf(g.videoUrl) && <b className={`clip-state ${props.stateOf(g.videoUrl)}`}>{t(`clip.${props.stateOf(g.videoUrl)!}`)}</b>}
                </span>
                {inUseId === g.id && <span className="in-use-badge">{t('viewer.inUse')}</span>}
              </button>
            ))
          )}
        </div>
      </div>
      <div className="viewer-wrap">
        <div
          className={`viewer${annotating ? ' annotating' : ''}${free && !annotating ? ' free' : ''}`}
          ref={viewer}
          data-testid="viewer"
          data-camera={drawn === 'preview' ? (free ? 'free' : viewerCamera) : 'final'}
          data-path={shownPath ? JSON.stringify(shownPath) : undefined}
          onClick={pick}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest(OVER_PICTURE)) return
            // The stage's one canvas sits on the stage body, so that is what goes full screen.
            if (document.fullscreenElement) void document.exitFullscreen()
            else void host.current?.requestFullscreen()
          }}
        >
          <div className="viewer-surface" ref={surface} />
          {undrawable && !finalVideo && (
            <p className="none viewer-undrawable" data-testid="undrawable">
              {t('viewer.undrawable')}
            </p>
          )}
          {finalVideo &&
            [...new Set([finalVideo, props.nextVideo])].map(
              (url) =>
                url && (
                  <video
                    key={url}
                    ref={url === finalVideo ? video : null}
                    className="final-video"
                    hidden={url !== finalVideo}
                    src={url}
                    preload="auto"
                    onLoadedMetadata={(e) => props.onFilmLength(url, e.currentTarget.duration)}
                    onLoadedData={() => setLoaded((all) => new Set(all).add(url))}
                    data-testid={url === finalVideo ? 'final-video' : 'next-video'}
                  />
                ),
            )}
          {finalVideo && !loaded.has(finalVideo) && <span className="film-loading" data-testid="film-loading" />}
          {props.subtitles.length > 0 && !free && !compare && <SubtitlesOver cues={props.subtitles} at={props.frame / fps} aspect={aspect} />}
          <span className="viewport-label viewer-name">{viewerLabel}</span>
          {labels
            .filter((l) => l.visible)
            .map((l) => (
              <span key={l.id} className={`entity-label${highlight.has(l.id) ? ' highlighted' : ''}`} style={{ left: l.x, top: l.y }}>
                {l.name}
              </span>
            ))}
          {shown.kind === 'camera' && viewerCamera === liveCamera && <span className="on-air-badge viewer-onair">{t('viewer.onAir')}</span>}
          {visiblePins.map((p) => (
            <Pin key={p.annotation.id} pin={p} lit={highlight.has(p.annotation.id)} onOpen={props.onPin} />
          ))}
          {/* Bars over the picture stack up from its bottom left, each in sight of the others and of an open drawer. */}
          <div className="picture-bars">
            {editing && (
              <div className="genbar path-bar" data-testid="path-bar">
                <span>{t('action.pathHint')}</span>
                <button data-testid="path-done" onClick={props.onPathDone}>
                  {t('action.pathDone')}
                </button>
              </div>
            )}
            {props.status}
          </div>
          {props.overlay}
        </div>
        {(compare || beside) && (
          <div className="viewer viewer-second" ref={second} data-testid="viewer-compare">
            <span className="viewport-label viewer-name">{compare?.cut.id ?? t('viewer.preview', { camera: liveCamera, focal: focal(liveCamera) })}</span>
          </div>
        )}
      </div>
    </div>
  )
}
