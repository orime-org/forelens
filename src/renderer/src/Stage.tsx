import { useCallback, useEffect, useMemo, useRef, type JSX } from 'react'
import * as THREE from 'three'
import { fitAspect } from '../../shared/camera.js'
import { cameraAt } from '../../shared/edit-version.js'
import { evaluateFrame } from '../../shared/evaluate.js'
import type { SceneBundle } from '../../shared/scene-file.js'
import { buildThreeCamera } from './engine/camera-view.js'
import { applyFrame, buildSceneGraph } from './engine/scene-graph.js'
import type { Translate } from './i18n.js'

export type View = 'cut' | string

interface Props {
  sample: SceneBundle
  frame: number
  view: View
  onSelect(view: View): void
  t: Translate
}

// Grey-box set dressing; the 3D picture never changes with the interface theme.
const FLOOR = 0x3a3d42
const KEY_LIGHT = 0xffffff

export function Stage({ sample, frame, view, onSelect, t }: Props): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<HTMLDivElement>(null)
  const thumbs = useRef<Record<string, HTMLButtonElement | null>>({})
  const renderer = useRef<THREE.WebGLRenderer | null>(null)
  const aspect = sample.width / sample.height
  const liveCamera = cameraAt(sample.cut, sample.scene.lengthFrames, frame)
  const viewerCamera = view === 'cut' ? liveCamera : view

  const world = useMemo(() => {
    const scene = new THREE.Scene()
    const graph = buildSceneGraph(sample.scene, sample.shapes)
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.MeshStandardMaterial({ color: FLOOR }))
    floor.rotation.x = -Math.PI / 2
    const sun = new THREE.DirectionalLight(KEY_LIGHT, 2)
    sun.position.set(3, 6, 4)
    scene.add(floor, graph.root, sun, new THREE.HemisphereLight(KEY_LIGHT, FLOOR, 1.2))
    const cameras = Object.fromEntries(sample.cameras.map((c) => [c.id, buildThreeCamera(c, aspect)]))
    return { scene, graph, cameras }
  }, [sample, aspect])

  const draw = useCallback(() => {
    const r = renderer.current
    const box = host.current?.getBoundingClientRect()
    if (!r || !box) return
    r.setSize(box.width, box.height, false)
    applyFrame(world.graph, evaluateFrame(sample.scene, frame))
    r.setScissorTest(true)
    r.setClearColor(0x000000)
    const paint = (el: Element | null | undefined, cameraId: string): void => {
      const camera = world.cameras[cameraId]
      if (!el || !camera) return
      const b = el.getBoundingClientRect()
      const area = { x: b.left - box.left, y: b.top - box.top, width: b.width, height: b.height }
      const fit = fitAspect(area, aspect)
      r.setScissor(area.x, box.height - area.y - area.height, area.width, area.height)
      r.setViewport(area.x, box.height - area.y - area.height, area.width, area.height)
      r.clear()
      r.setScissor(fit.x, box.height - fit.y - fit.height, fit.width, fit.height)
      r.setViewport(fit.x, box.height - fit.y - fit.height, fit.width, fit.height)
      r.render(world.scene, camera)
    }
    r.setScissor(0, 0, box.width, box.height)
    r.setClearColor(0x000000, 0)
    r.clear()
    r.setClearColor(0x000000, 1)
    for (const c of sample.cameras) paint(thumbs.current[c.id], c.id)
    paint(viewer.current, viewerCamera)
  }, [world, sample, frame, aspect, viewerCamera])

  useEffect(() => {
    const r = new THREE.WebGLRenderer({ canvas: canvas.current!, antialias: true, alpha: true })
    r.setPixelRatio(window.devicePixelRatio)
    r.autoClear = false
    renderer.current = r
    return () => r.dispose()
  }, [])

  useEffect(() => {
    draw()
    const observer = new ResizeObserver(draw)
    if (host.current) observer.observe(host.current)
    return () => observer.disconnect()
  }, [draw])

  const focal = sample.cameras.find((c) => c.id === viewerCamera)?.focalLength
  return (
    <div className="vbody" ref={host}>
      <canvas ref={canvas} className="stage-canvas" />
      <div className="thumbs">
        {sample.cameras.map((c) => (
          <button
            key={c.id}
            ref={(el) => {
              thumbs.current[c.id] = el
            }}
            data-testid={`thumb-${c.id}`}
            className={`thumb${c.id === liveCamera ? ' live' : ''}${view === c.id ? ' sel' : ''}`}
            onClick={() => onSelect(view === c.id ? 'cut' : c.id)}
          >
            <span className="viewport-label">{c.id}</span>
            {c.id === liveCamera && <span className="on-air-badge">{t('viewer.onAir')}</span>}
          </button>
        ))}
      </div>
      <div className="viewer" ref={viewer} data-testid="viewer">
        <span className="viewport-label viewer-name">
          {view === 'cut' ? `${t('viewer.cut')} · ` : ''}
          {viewerCamera} · {focal}mm
        </span>
        {viewerCamera === liveCamera && <span className="viewport-label viewer-onair">● {t('viewer.onAir')}</span>}
      </div>
    </div>
  )
}
