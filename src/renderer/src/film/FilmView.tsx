import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { Lamp, Minus, Music, Pause, Play } from 'lucide-react'
import type * as THREE from 'three'
import { MAKERS, resolveSegments, type Maker, type Segment } from '../../../shared/edit-version.js'
import { writtenActions } from '../workspace/actions.js'
import { blockText } from '../workspace/block-text.js'
import { timelineRows } from '../../../shared/timeline.js'
import type { SceneBundle } from '../../../shared/scene-file.js'
import { fitCanvas, paintCard } from '../engine/paint.js'
import { createPreviewRenderer } from '../engine/renderers.js'
import { buildWorld, type World } from '../engine/world.js'
import { sceneLabel, type Translate } from '../i18n.js'
import { sceneBundle } from '../app/media.js'
import { versionInUse, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { ScriptDocument } from '../script/ScriptDocument.js'
import type { TextNote } from '../script/Notable.js'
import { paperMarks } from '../script/ScriptView.js'
import { useFilmSeconds } from '../workspace/film-seconds.js'

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  t: Translate
  onJump(target: { sceneId: string; frame: number; final: boolean }): void
  // Plays the finished film; none while a scene has no finished video.
  onPlay: (() => void) | null
  onExport(): void
  onMaker(sceneId: string, cutId: string, shotId: string, maker: Maker): void
  onAnnotateScript(note: TextNote, at: { x: number; y: number }): void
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

export function FilmView({ ws, dispatch, t, onJump, onPlay, onExport, onMaker, onAnnotateScript }: Props): JSX.Element {
  const [showScript, setShowScript] = useState(true)
  const [playAll, setPlayAll] = useState(false)
  const [hover, setHover] = useState<string | null>(null)
  const [folded, setFolded] = useState<Set<string>>(new Set())
  const [focusScene, setFocusScene] = useState<{ sceneId: string; token: number } | null>(null)
  const map = useRef<HTMLDivElement>(null)
  const cards = useRef<Record<string, HTMLCanvasElement | null>>({})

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
          actions: rows.flatMap((r) =>
            r.blocks
              .filter((b) => b.startFrame < segment.endFrame && b.endFrame > segment.startFrame)
              .map((b) => `${bundle.names[r.entityId ?? ''] ?? ''} ${blockText(b, bundle, t, written)}`.trim()),
          ),
        }))
        return [{ scene: s, bundle, shots }]
      }),
    [ws.scenes, ws.generations, t],
  )
  const worlds = useMemo(() => Object.fromEntries(scenes.map(({ scene, bundle }) => [scene.id, buildWorld(bundle)])) as Record<string, World>, [scenes])
  useEffect(() => () => Object.values(worlds).forEach((w) => w.dispose()), [worlds])
  const totalSeconds = useFilmSeconds(ws)

  // Shots without a finished video are painted from their scene's world into their own card: the first frame at rest, a
  // loop of the shot while hovered or while every shot plays.
  const painter = useRef<((shot: Shot, frame: number) => void) | null>(null)
  useEffect(() => {
    const r = createPreviewRenderer(document.createElement('canvas'))
    r.setPixelRatio(window.devicePixelRatio)
    painter.current = (shot, frame) => {
      const card = cards.current[shot.key]
      const world = worlds[shot.sceneId]
      if (!card || !world || card.clientWidth === 0) return
      const height = fitCanvas(r, { width: card.clientWidth + 1, height: card.clientHeight + 1 })
      world.show(frame)
      r.shadowMap.needsUpdate = true
      paintCard(r, world.scene, world.cameras[shot.segment.cameraId] as THREE.Camera, card, height, shot.bundle.width / shot.bundle.height)
    }
    return () => {
      painter.current = null
      r.dispose()
    }
  }, [scenes, worlds])
  const drawn = useMemo(() => scenes.flatMap((s) => s.shots).filter((s) => !s.videoUrl), [scenes])
  useEffect(() => {
    let id = 0
    // A few at a time, so a film of many shots opens without a stall.
    const rest = (from: number): void => {
      for (const shot of drawn.slice(from, from + 12)) painter.current?.(shot, shot.segment.startFrame)
      if (from + 12 < drawn.length) id = requestAnimationFrame(() => rest(from + 12))
    }
    const again = (): void => {
      cancelAnimationFrame(id)
      rest(0)
    }
    const observer = new ResizeObserver(again)
    if (map.current) observer.observe(map.current)
    again()
    let gone = false
    void Promise.all(Object.values(worlds).map((w) => w.ready)).then(() => gone || again())
    return () => {
      gone = true
      cancelAnimationFrame(id)
      observer.disconnect()
    }
  }, [drawn, worlds, folded])
  useEffect(() => {
    const moving = drawn.filter((s) => playAll || s.key === hover)
    if (moving.length === 0) return
    const start = performance.now()
    let id = requestAnimationFrame(function paint() {
      const box = map.current!.getBoundingClientRect()
      for (const shot of moving) {
        const b = cards.current[shot.key]?.getBoundingClientRect()
        if (!b || b.bottom < box.top || b.top > box.bottom) continue
        painter.current?.(
          shot,
          shot.segment.startFrame + (Math.floor(((performance.now() - start) / 1000) * shot.bundle.fps) % (shot.segment.endFrame - shot.segment.startFrame)),
        )
      }
      id = requestAnimationFrame(paint)
    })
    return () => {
      cancelAnimationFrame(id)
      for (const shot of moving) painter.current?.(shot, shot.segment.startFrame)
    }
  }, [drawn, worlds, playAll, hover])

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
        {onPlay && (
          <button data-testid="film-play" onClick={onPlay}>
            <Play />
            {t('film.play')}
          </button>
        )}
        <button className="primary" data-testid="film-export" onClick={onExport}>
          {t('film.export')}
        </button>
      </div>
      <div className={`film-body${showScript ? '' : ' no-script'}`}>
        {showScript && (
          <div className="film-script">
            <ScriptDocument
              script={ws.script}
              onAnnotate={onAnnotateScript}
              marks={paperMarks(ws, 'script', dispatch)}
              focus={focusScene}
              onSceneHeading={(id) => document.querySelector(`[data-scene-node="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}
              t={t}
            />
          </div>
        )}
        <div className="film-map-view">
          <div className="film-map" ref={map}>
            <div className="mm">
              <div className="mnode root">
                {ws.project.title}
                <div>{t('film.meta', { scenes: scenes.length, seconds: Math.round(totalSeconds) })}</div>
              </div>
              <div className="kids">
                {scenes.map(({ scene, shots }, i) => (
                  <div className="kid" key={scene.id}>
                    <div
                      className="mnode scene has"
                      data-scene-node={scene.id}
                      data-testid={`film-scene-${scene.id}`}
                      onClick={() => setFocusScene({ sceneId: scene.id, token: (focusScene?.token ?? 0) + 1 })}
                    >
                      <div className="mnode-title">{sceneLabel(t, i, scene.title)}</div>
                      <div className="mnode-summary">{scene.summary}</div>
                      {scene.light && (
                        <div className="hint mnode-music">
                          <Lamp /> {scene.light}
                        </div>
                      )}
                      {scene.music && (
                        <div className="hint mnode-music">
                          <Music /> {scene.music}
                        </div>
                      )}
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
                          <div className="shot-cell" key={s.key}>
                            <button
                              className="shot"
                              data-testid={`shot-${s.key}`}
                              onMouseEnter={() => setHover(s.key)}
                              onMouseLeave={() => setHover(null)}
                              onClick={() => onJump({ sceneId: s.sceneId, frame: s.segment.startFrame, final: s.videoUrl !== null })}
                            >
                              <span className="shot-picture">
                                {!s.videoUrl && (
                                  <canvas
                                    className="card-canvas"
                                    ref={(el) => {
                                      cards.current[s.key] = el
                                    }}
                                  />
                                )}
                                {s.videoUrl && (
                                  <ShotVideo
                                    url={s.videoUrl}
                                    from={s.segment.startFrame / s.bundle.fps}
                                    to={s.segment.endFrame / s.bundle.fps}
                                    playing={playAll || hover === s.key}
                                  />
                                )}
                                {s.videoUrl && <span className={`final-tag${s.stale ? ' stale' : ''}`}>{s.stale ? t('film.finalOld') : t('film.final')}</span>}
                              </span>
                              <span className="shot-caption">
                                <b>{`${s.segment.cameraId} · ${s.bundle.cameras.find((c) => c.id === s.segment.cameraId)?.focalLength ?? ''}mm`}</b>
                                <span>
                                  {t('film.shotRange', {
                                    from: (s.segment.startFrame / s.bundle.fps).toFixed(1),
                                    to: (s.segment.endFrame / s.bundle.fps).toFixed(1),
                                  })}
                                </span>
                                <span title={s.actions.join(' · ')}>{s.actions.join(' · ')}</span>
                              </span>
                            </button>
                            <select
                              data-testid={`maker-${s.key}`}
                              aria-label={t('film.maker')}
                              title={t('film.maker')}
                              value={s.segment.madeBy ?? 'model'}
                              onChange={(e) => onMaker(s.sceneId, s.bundle.cut.id, s.segment.shotId, e.target.value as Maker)}
                            >
                              {MAKERS.map((m) => (
                                <option key={m} value={m}>
                                  {t(`film.maker.${m}`)}
                                </option>
                              ))}
                            </select>
                          </div>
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
