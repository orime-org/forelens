import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { Minus, Music, Pause, Play } from 'lucide-react'
import type * as THREE from 'three'
import { resolveSegments, type Segment } from '../../../shared/edit-version.js'
import { evaluateFrame } from '../../../shared/evaluate.js'
import { writtenActions } from '../workspace/actions.js'
import { blockText } from '../workspace/block-text.js'
import { timelineRows } from '../../../shared/timeline.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { fitCanvas, innerBox, paintView } from '../engine/paint.js'
import { createPreviewRenderer } from '../engine/renderers.js'
import { applyFrame } from '../engine/scene-graph.js'
import { buildWorld, type World } from '../engine/world.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { sceneBundle } from '../app/media.js'
import { versionInUse, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { ScriptDocument } from '../script/ScriptDocument.js'
import { scriptMarks } from '../script/ScriptView.js'

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  t: Translate
  onJump(target: { sceneId: string; frame: number; final: boolean }): void
  onExport(): void
  onAnnotateScript(quote: string, at: { x: number; y: number }): void
}

interface Shot {
  key: string
  sceneId: string
  segment: Segment
  bundle: SceneBundle
  videoUrl: string | null
  stale: boolean
  actions: string[]
}

export function FilmView({ ws, dispatch, t, onJump, onExport, onAnnotateScript }: Props): JSX.Element {
  const [showScript, setShowScript] = useState(true)
  const [playAll, setPlayAll] = useState(false)
  const [hover, setHover] = useState<string | null>(null)
  const [folded, setFolded] = useState<Set<string>>(new Set())
  const [focusScene, setFocusScene] = useState<{ sceneId: string; token: number } | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const map = useRef<HTMLDivElement>(null)
  const cards = useRef<Record<string, HTMLElement | null>>({})

  const scenes = useMemo(
    () =>
      ws.scenes.flatMap((s) => {
        // The film shows each scene's final cut, the one its finished video is made from.
        const bundle = sceneBundle(ws, s.id, s.files?.scene.finalCutId)
        if (!bundle) return []
        const gen = versionInUse(ws, s.id)
        const rows = timelineRows(bundle.scene, bundle.cut).filter((r) => r.kind !== 'cut')
        const written = writtenActions(bundle)
        const shots: Shot[] = resolveSegments(bundle.cut, bundle.scene.lengthFrames).map((segment) => ({
          key: `${s.id}/${segment.shotId}`,
          sceneId: s.id,
          segment,
          bundle,
          videoUrl: gen?.videoUrl ?? null,
          stale: gen?.status === 'stale',
          actions: rows.flatMap((r) => r.blocks.filter((b) => b.startFrame < segment.endFrame && b.endFrame > segment.startFrame).map((b) => `${bundle.names[r.entityId ?? ''] ?? ''} ${blockText(b, bundle, t, written)}`.trim())),
        }))
        return [{ scene: s, bundle, shots }]
      }),
    [ws.scenes, ws.generations, t],
  )
  const worlds = useMemo(() => Object.fromEntries(scenes.map(({ scene, bundle }) => [scene.id, buildWorld(bundle)])) as Record<string, World>, [scenes])
  const totalSeconds = scenes.reduce((n, s) => n + s.bundle.scene.lengthFrames / s.bundle.fps, 0)

  // Shots without a finished video are painted from their scene's world: the first frame at rest, a loop of the shot
  // while hovered or while every shot plays.
  useEffect(() => {
    const r = createPreviewRenderer(canvas.current!)
    r.setPixelRatio(window.devicePixelRatio)
    const start = performance.now()
    let id = 0
    const paint = (): void => {
      const box = map.current?.getBoundingClientRect()
      if (!box) return
      const height = fitCanvas(r, { width: map.current!.clientWidth, height: map.current!.clientHeight })
      r.setScissorTest(false)
      r.setClearColor(0x000000, 0)
      r.clear()
      for (const { shots } of scenes)
        for (const shot of shots) {
          const el = cards.current[shot.key]
          const world = worlds[shot.sceneId]
          if (!el || !world || shot.videoUrl) continue
          const b = innerBox(el)
          if (b.bottom < box.top || b.top > box.bottom) continue
          const moving = playAll || hover === shot.key
          const length = shot.segment.endFrame - shot.segment.startFrame
          const frame = shot.segment.startFrame + (moving ? Math.floor(((performance.now() - start) / 1000) * shot.bundle.fps) % length : 0)
          applyFrame(world.graph, evaluateFrame(shot.bundle.scene, frame))
          paintView(r, world.scene, world.cameras[shot.segment.cameraId] as THREE.Camera, { x: b.left - box.left, y: b.top - box.top, width: b.width, height: b.height }, height, shot.bundle.width / shot.bundle.height)
        }
      if (playAll || hover) id = requestAnimationFrame(paint)
    }
    paint()
    const observer = new ResizeObserver(paint)
    if (map.current) observer.observe(map.current)
    const scroll = (): void => paint()
    map.current?.addEventListener('scroll', scroll)
    const el = map.current
    return () => {
      cancelAnimationFrame(id)
      observer.disconnect()
      el?.removeEventListener('scroll', scroll)
      r.dispose()
    }
  }, [scenes, worlds, playAll, hover, folded, showScript])

  return (
    <div className="film" data-testid="film">
      <div className="film-bar">
        <button data-testid="film-script-toggle" onClick={() => setShowScript(!showScript)}>
          {showScript ? t('film.hideScript') : t('film.showScript')}
        </button>
        <button data-testid="film-play-all" className={playAll ? 'open' : ''} onClick={() => setPlayAll(!playAll)}>
          {playAll ? <Pause /> : <Play />}
          {t(playAll ? 'film.stopAll' : 'film.playAll')}
        </button>
        <span className="sp" />
        <button className="primary" data-testid="film-export" onClick={onExport}>
          {t('film.export')}
        </button>
      </div>
      <div className={`film-body${showScript ? '' : ' no-script'}`}>
        {showScript && (
          <div className="film-script">
            <ScriptDocument script={ws.script} onChange={(script) => dispatch({ type: 'editScript', script })} onAnnotate={onAnnotateScript} marks={scriptMarks(ws, dispatch)} focus={focusScene} onSceneHeading={(id) => document.querySelector(`[data-scene-node="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })} t={t} />
          </div>
        )}
        {/* The canvas stays put behind the scrolling map; each shot is painted where its card is now. */}
        <div className="film-map-view">
          <canvas ref={canvas} className="stage-canvas" />
          <div className="film-map" ref={map}>
          <div className="mm">
            <div className="mnode root">
              {ws.project.title}
              <div>{t('film.meta', { scenes: scenes.length, seconds: Math.round(totalSeconds) })}</div>
            </div>
            <div className="kids">
              {scenes.map(({ scene, shots }, i) => (
                <div className="kid" key={scene.id}>
                  <div className="mnode scene has" data-scene-node={scene.id} data-testid={`film-scene-${scene.id}`} onClick={() => setFocusScene({ sceneId: scene.id, token: (focusScene?.token ?? 0) + 1 })}>
                    <div className="mnode-title">{sceneLabel(t, i, scene.title)}</div>
                    <div className="mnode-summary">{scene.summary}</div>
                    {scene.music && <div className="hint mnode-music"><Music /> {scene.music}</div>}
                    <button
                      className="fold"
                      onClick={(e) => {
                        e.stopPropagation()
                        const next = new Set(folded)
                        if (next.has(scene.id)) next.delete(scene.id)
                        else next.add(scene.id)
                        setFolded(next)
                      }}
                    >
                      {folded.has(scene.id) ? shots.length : <Minus />}
                    </button>
                  </div>
                  {!folded.has(scene.id) && (
                    <div className="shots">
                      {shots.map((s) => (
                        <button
                          key={s.key}
                          className="shot"
                          data-testid={`shot-${s.key}`}
                          onMouseEnter={() => setHover(s.key)}
                          onMouseLeave={() => setHover(null)}
                          onClick={() => onJump({ sceneId: s.sceneId, frame: s.segment.startFrame, final: s.videoUrl !== null })}
                        >
                          <span
                            className="shot-picture"
                            ref={(el) => {
                              cards.current[s.key] = el
                            }}
                          >
                            {s.videoUrl && <ShotVideo url={s.videoUrl} from={s.segment.startFrame / s.bundle.fps} to={s.segment.endFrame / s.bundle.fps} playing={playAll || hover === s.key} />}
                            {s.videoUrl && <span className={`final-tag${s.stale ? ' stale' : ''}`}>{s.stale ? t('film.finalOld') : t('film.final')}</span>}
                          </span>
                          <span className="shot-caption">
                            <b>{`${s.segment.cameraId} · ${s.bundle.cameras.find((c) => c.id === s.segment.cameraId)?.focalLength ?? ''}mm`}</b>
                            <span>
                              {t('film.shotRange', { from: (s.segment.startFrame / s.bundle.fps).toFixed(1), to: (s.segment.endFrame / s.bundle.fps).toFixed(1) })}
                            </span>
                            <span title={s.actions.join(' · ')}>{s.actions.join(' · ')}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// A finished shot loops between its in and out points while it plays, and rests on its first frame otherwise.
function ShotVideo({ url, from, to, playing }: { url: string; from: number; to: number; playing: boolean }): JSX.Element {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    v.currentTime = from
    if (!playing) return v.pause()
    void v.play().catch(() => undefined)
    const loop = (): void => {
      if (v.currentTime >= to) v.currentTime = from
    }
    v.addEventListener('timeupdate', loop)
    return () => v.removeEventListener('timeupdate', loop)
  }, [playing, from, to])
  return <video ref={ref} src={url} muted preload="metadata" />
}
