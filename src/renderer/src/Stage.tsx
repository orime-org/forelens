import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import type * as THREE from 'three'
import { cameraAt } from '../../shared/edit-version.js'
import { evaluateFrame } from '../../shared/evaluate.js'
import type { SceneBundle } from '../../shared/scene-file.js'
import { viewerLabels, type Label } from './engine/labels.js'
import { paintView } from './engine/paint.js'
import { createPreviewRenderer } from './engine/renderers.js'
import { applyFrame } from './engine/scene-graph.js'
import { buildWorld } from './engine/world.js'
import type { Translate } from './i18n.js'

export type View = 'cut' | string

interface Props {
  bundle: SceneBundle
  frame: number
  view: View
  onSelect(view: View): void
  t: Translate
}

export function Stage({ bundle, frame, view, onSelect, t }: Props): JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewer = useRef<HTMLDivElement>(null)
  const thumbs = useRef<Record<string, HTMLButtonElement | null>>({})
  const renderer = useRef<THREE.WebGLRenderer | null>(null)
  const [labels, setLabels] = useState<Label[]>([])
  const aspect = bundle.width / bundle.height
  const liveCamera = cameraAt(bundle.cut, bundle.scene.lengthFrames, frame)
  const viewerCamera = view === 'cut' ? liveCamera : view

  const world = useMemo(() => buildWorld(bundle), [bundle])

  const draw = useCallback(() => {
    const r = renderer.current
    const box = host.current?.getBoundingClientRect()
    if (!r || !box) return
    performance.mark('forelens-draw', { detail: frame })
    r.setSize(box.width, box.height, false)
    applyFrame(world.graph, evaluateFrame(bundle.scene, frame))
    r.setScissorTest(false)
    r.setClearColor(0x000000, 0)
    r.clear()
    const paint = (el: Element | null | undefined, cameraId: string): void => {
      const camera = world.cameras[cameraId]
      if (!el || !camera) return
      const b = el.getBoundingClientRect()
      paintView(r, world.scene, camera, { x: b.left - box.left, y: b.top - box.top, width: b.width, height: b.height }, box.height, aspect)
    }
    for (const c of bundle.cameras) paint(thumbs.current[c.id], c.id)
    paint(viewer.current, viewerCamera)
    const v = viewer.current
    const camera = world.cameras[viewerCamera]
    if (v && camera) {
      const b = v.getBoundingClientRect()
      // Names are drawn over the canvas as page elements, so they never reach an exported video.
      setLabels(viewerLabels(world.graph, bundle.names, camera, b, aspect).map((l) => ({ ...l, x: l.x - v.clientLeft, y: l.y - v.clientTop })))
    }
  }, [world, bundle, frame, aspect, viewerCamera])

  useEffect(() => {
    const r = createPreviewRenderer(canvas.current!)
    r.setPixelRatio(window.devicePixelRatio)
    renderer.current = r
    return () => r.dispose()
  }, [])

  // One observer for the life of the stage; it always calls the latest draw.
  const latestDraw = useRef(draw)
  latestDraw.current = draw
  useEffect(() => {
    const observer = new ResizeObserver(() => latestDraw.current())
    if (host.current) observer.observe(host.current)
    return () => observer.disconnect()
  }, [])
  useEffect(() => draw(), [draw])

  const focal = bundle.cameras.find((c) => c.id === viewerCamera)?.focalLength
  return (
    <div className="vbody" ref={host}>
      <canvas ref={canvas} className="stage-canvas" />
      {/* The pictures are painted at each frame's on-screen position, so a scroll repaints them. */}
      <div className="thumbs" onScroll={() => latestDraw.current()}>
        {bundle.cameras.map((c) => (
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
        {labels
          .filter((l) => l.visible)
          .map((l) => (
            <span key={l.id} className="entity-label" style={{ left: l.x, top: l.y }}>
              {l.name}
            </span>
          ))}
        {viewerCamera === liveCamera && <span className="viewport-label viewer-onair">● {t('viewer.onAir')}</span>}
      </div>
    </div>
  )
}
