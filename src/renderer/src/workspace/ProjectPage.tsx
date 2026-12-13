import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import type { Agent, Annotation, AnnotationOn, Notification, Task } from '../../../shared/workspace/records.js'
import type { Locale, Translate } from '../i18n.js'
import { annotationTarget, type Workspace, type WorkspaceAction } from '../app/workspace.js'
import { audioContext, sceneBundle, useSceneMedia } from '../app/media.js'
import { attachmentsFrom } from '../app/files.js'
import { durationsOf, startPlayback } from '../engine/sound.js'
import { avatarLetter } from './Avatar.js'
import { AgentPanel, type PanelActions } from './AgentPanel.js'
import { Rail } from './Rail.js'
import { Stage, type Pick } from './Stage.js'
import { Timeline, type PlayState } from './Timeline.js'
import { SceneExportMenu } from './SceneExportMenu.js'
import { FilmView } from '../film/FilmView.js'
import { PageView } from '../pages/PageView.js'
import { AssetDrawer } from '../drawers/AssetDrawer.js'
import { InspectorDrawer } from '../drawers/InspectorDrawer.js'
import { AgentDialog } from '../dialogs/AgentDialog.js'
import { AnnotationBox, type NoteDraft } from '../dialogs/AnnotationBox.js'
import { ImageDialog } from '../dialogs/ImageDialog.js'
import { ScriptDialog } from '../dialogs/ScriptDialog.js'
import { FilmExportDialog } from '../dialogs/FilmExportDialog.js'

export type Drawer = 'assets' | 'inspector' | null

interface Props {
  ws: Workspace
  dispatch(action: WorkspaceAction): void
  t: Translate
  locale: Locale
  drawer: Drawer
  setDrawer(drawer: Drawer): void
  openedNotification: string | null
  onNotificationHandled(): void
}

const HIGHLIGHT_MS = 4000
const colorOf = (a: Agent | undefined): string => (!a ? 'blue' : a.avatar.kind === 'color' ? a.avatar.value : a.avatar.kind === 'emoji' ? a.avatar.color : 'blue')

export function ProjectPage({ ws, dispatch, t, locale, drawer, setDrawer, openedNotification, onNotificationHandled }: Props): JSX.Element {
  const sceneId = ws.ui.sceneId
  const scene = ws.scenes.find((s) => s.id === sceneId) ?? null
  const { bundle, buffers } = useSceneMedia(ws, sceneId)
  const [frame, setFrame] = useState(0)
  const [playFrom, setPlayFrom] = useState<number | null>(null)
  const [played, setPlayed] = useState(false)
  const [filmEnded, setFilmEnded] = useState(false)
  const [compare, setCompare] = useState(false)
  const [agentDialog, setAgentDialog] = useState<{ agent: Agent | null } | null>(null)
  const [scriptOpen, setScriptOpen] = useState(false)
  const [imageId, setImageId] = useState<string | null>(null)
  const [filmExport, setFilmExport] = useState(false)
  const [note, setNote] = useState<NoteDraft | null>(null)
  const [highlight, setHighlight] = useState<{ id: string; until: number } | null>(null)
  const [dropZone, setDropZone] = useState<'chat' | 'note' | 'assets' | null>(null)
  const [finalId, setFinalId] = useState<string | null>(null)
  const pendingFrame = useRef<number | null>(null)
  const playing = playFrom !== null
  const seconds = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale])

  const sceneOrder = ws.scenes.map((s) => s.id)
  const versions = ws.generations.filter((g) => g.target.kind === 'scene' && g.target.sceneId === sceneId && g.videoUrl).sort((a, b) => b.version - a.version)
  const inUse = versions.find((g) => g.status === 'ready') ?? versions[0] ?? null
  const final = versions.find((g) => g.id === finalId) ?? inUse
  const job = ws.generations.find((g) => g.target.kind === 'scene' && g.target.sceneId === sceneId && (g.status === 'generating' || g.status === 'verifying'))
  const stale = inUse?.status === 'stale' ? inUse : null

  // A newly opened scene starts at its first frame, or where a jump asked it to.
  useEffect(() => {
    setFrame(pendingFrame.current ?? 0)
    pendingFrame.current = null
    setFinalId(null)
    setCompare(false)
  }, [sceneId])

  useEffect(() => {
    if (!highlight) return
    const timer = setTimeout(() => setHighlight(null), Math.max(0, highlight.until - Date.now()))
    return () => clearTimeout(timer)
  }, [highlight])

  // Preview playback runs on the audio clock; at the end of a scene the next one plays, and after the last the film ends.
  useEffect(() => {
    if (playFrom === null || !bundle || !buffers || ws.ui.look === 'final') return
    const ctx = audioContext()
    void ctx.resume()
    return startPlayback(ctx, bundle, buffers, playFrom, (p) => {
      setFrame(p.frame)
      if (p.ended) sceneEnded()
    })
  }, [playFrom, bundle, buffers, ws.ui.look])

  function sceneEnded(): void {
    const next = sceneOrder[sceneOrder.indexOf(sceneId ?? '') + 1]
    if (next) {
      pendingFrame.current = 0
      dispatch({ type: 'openScene', sceneId: next })
      setPlayFrom(0)
    } else {
      setPlayFrom(null)
      setFilmEnded(true)
    }
  }

  const jumpTo = (target: { sceneId: string; frame: number }): void => {
    setPlayFrom(null)
    if (target.sceneId === sceneId) setFrame(target.frame)
    else {
      pendingFrame.current = target.frame
      dispatch({ type: 'openScene', sceneId: target.sceneId })
    }
  }
  const flash = (id: string): void => setHighlight({ id, until: Date.now() + HIGHLIGHT_MS })

  const openPage = (pageId: string): void => dispatch({ type: 'setUi', ui: { pageId, film: false } })
  const lookAtTask = (task: Task): void => {
    const page = ws.pages.filter((p) => p.agentId === task.agentId).at(-1)
    if (task.annotationId) return openTaskSource(task)
    if (page) return openPage(page.id)
    dispatch({ type: 'selectAgent', agentId: task.agentId, tab: 'output' })
    flash(task.id)
  }
  function openTaskSource(task: Task): void {
    const a = ws.annotations.find((x) => x.id === task.annotationId)
    if (!a) return
    const on = a.on
    if (on.kind === 'picture') {
      jumpTo({ sceneId: on.sceneId, frame: on.frame })
      dispatch({ type: 'setUi', ui: { look: on.look, pageId: null, film: false } })
    } else if (on.kind === 'timeline') jumpTo({ sceneId: on.sceneId, frame: on.startFrame })
    else if (on.kind === 'image') setImageId(on.assetId)
    else if (on.kind === 'page') openPage(on.pageId)
    else setScriptOpen(true)
    dispatch({ type: 'selectAgent', agentId: task.agentId, tab: 'tasks' })
    flash(a.id)
  }
  const openNotification = (n: Notification): void => {
    const target = n.target
    switch (target.kind) {
      case 'agent':
        return dispatch({ type: 'selectAgent', agentId: target.agentId, tab: 'output' })
      case 'task': {
        const task = ws.tasks.find((k) => k.id === target.taskId)
        if (!task) return
        if (task.status === 'delegated' && task.delegatedTo) return dispatch({ type: 'selectAgent', agentId: task.delegatedTo, tab: 'tasks' })
        return lookAtTask(task)
      }
      case 'page':
        return openPage(target.pageId)
      case 'asset':
        return setImageId(target.assetId)
      case 'script':
        return setScriptOpen(true)
      case 'assets':
        return setDrawer('assets')
      case 'inspector':
        return setDrawer('inspector')
      case 'generation': {
        const g = ws.generations.find((x) => x.id === target.generationId)
        if (g?.target.kind === 'scene') jumpTo({ sceneId: g.target.sceneId, frame: 0 })
        setFinalId(target.generationId)
        return dispatch({ type: 'setUi', ui: { look: 'final', pageId: null, film: false } })
      }
      case 'scene':
        return jumpTo({ sceneId: target.sceneId, frame: 0 })
      case 'moment':
        jumpTo({ sceneId: target.sceneId, frame: target.frame })
        dispatch({ type: 'setUi', ui: { look: 'preview', pageId: null, film: false } })
        if (target.entityId) flash(target.entityId)
    }
  }
  useEffect(() => {
    if (!openedNotification) return
    const n = ws.notifications.find((x) => x.id === openedNotification)
    if (n) openNotification(n)
    onNotificationHandled()
  }, [openedNotification])

  const actions: PanelActions = {
    look: lookAtTask,
    confirm: () => setDrawer('inspector'),
    openTaskSource,
    openScript: () => setScriptOpen(true),
    openAssets: () => setDrawer('assets'),
    openPage,
    openAsset: setImageId,
    editAgent: (agent) => setAgentDialog({ agent }),
  }

  // An annotation box opens next to the point; it goes to whoever the point and any @ name call for.
  const annotateAt = (on: AnnotationOn, screen: { x: number; y: number }, extra: { defaultAgentId?: string | undefined; quote?: string; redraw?: boolean } = {}): void => {
    setPlayFrom(null)
    const { defaultAgentId, ...rest } = extra
    setNote({ on, screen, defaultAgentId: defaultAgentId ?? annotationTarget(ws, on, ''), ...rest })
  }
  const pickOnStage = (p: Pick, e?: { clientX: number; clientY: number }): void => {
    if (!sceneId) return
    annotateAt({ kind: 'picture', look: ws.ui.look, sceneId, frame, x: p.x, y: p.y, entityId: p.entityId, ...(ws.ui.look === 'final' && final ? { generationId: final.id } : {}) }, e ? { x: e.clientX, y: e.clientY } : lastPointer.current)
  }
  const lastPointer = useRef({ x: 400, y: 300 })
  useEffect(() => {
    const track = (e: PointerEvent): void => {
      lastPointer.current = { x: e.clientX, y: e.clientY }
    }
    window.addEventListener('pointerdown', track, true)
    return () => window.removeEventListener('pointerdown', track, true)
  }, [])

  // Dropped files go where the pointer is: the annotation box, the agent panel, or else the asset library.
  const zoneOf = (target: EventTarget | null): 'chat' | 'note' | 'assets' => {
    const el = (target as HTMLElement | null)?.closest('[data-drop]')
    return (el?.getAttribute('data-drop') as 'chat' | 'note' | null) ?? 'assets'
  }
  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    const zone = zoneOf(e.target)
    setDropZone(null)
    const files = attachmentsFrom([...e.dataTransfer.files])
    if (files.length === 0) return
    const skills = files.filter((f) => f.kind === 'skill')
    const rest = files.filter((f) => f.kind !== 'skill')
    const director = ws.agents.find((a) => a.template === 'director')!
    if (skills.length > 0 && zone !== 'note') dispatch({ type: 'send', agentId: director.id, text: t('skill.install'), attachments: skills })
    if (rest.length === 0) return
    if (zone === 'note') window.dispatchEvent(new CustomEvent('forelens:note-files', { detail: files }))
    else if (zone === 'chat') window.dispatchEvent(new CustomEvent('forelens:chat-files', { detail: rest }))
    else {
      setDrawer('assets')
      window.dispatchEvent(new CustomEvent('forelens:asset-files', { detail: rest }))
    }
  }

  const agentOf = (id: string): Agent | undefined => ws.agents.find((a) => a.id === id)
  const sceneAnnotations = ws.annotations.filter((a) => (a.on.kind === 'picture' || a.on.kind === 'timeline') && a.on.sceneId === sceneId)
  const markOf = (a: Annotation): { annotation: Annotation; color: string; letter: string; done: boolean } => {
    const task = ws.tasks.find((k) => k.id === a.taskId)
    const agent = agentOf(task?.agentId ?? '')
    return { annotation: a, color: colorOf(agent), letter: agent ? avatarLetter(agent) : '?', done: task?.status === 'done' }
  }
  const openNoteTask = (a: Annotation): void => {
    const task = ws.tasks.find((k) => k.id === a.taskId)
    if (task) dispatch({ type: 'selectAgent', agentId: task.agentId, tab: 'tasks' })
    flash(a.taskId)
  }

  const playState: PlayState = playing ? 'playing' : played && frame > 0 ? 'paused' : 'start'
  const togglePlay = (): void => {
    setFilmEnded(false)
    if (playing) return setPlayFrom(null)
    setPlayed(true)
    setPlayFrom(bundle && frame >= bundle.scene.lengthFrames - 1 ? 0 : frame)
  }
  const restart = (): void => {
    setFilmEnded(false)
    setPlayed(true)
    if (sceneOrder[0]) jumpTo({ sceneId: sceneOrder[0], frame: 0 })
    setPlayFrom(0)
  }

  const compareBundle = compare && scene?.files ? (() => {
    const other = scene.files.scene.editVersions.find((v) => v.id !== (ws.ui.cutBySceneId[scene.id] ?? scene.files!.scene.finalCutId))
    return other ? sceneBundle(ws, scene.id, other.id) : null
  })() : null

  const latestNote = ws.notifications.at(-1)
  const page = ws.ui.pageId ? ws.pages.find((p) => p.id === ws.ui.pageId) : null

  const statusBar = (() => {
    if (ws.ui.look !== 'final' || !sceneId) return null
    if (job) return <div className="genbar" data-testid="genbar">{t(job.status === 'verifying' ? 'generation.status.verifying' : 'generation.status.generating', { version: job.version })}</div>
    if (versions.length === 0)
      return (
        <div className="genbar" data-testid="genbar">
          {t('generation.notYet')}
          <button onClick={() => setDrawer('inspector')}>{t('generation.generateScene')}</button>
        </div>
      )
    if (stale && stale.staleReason)
      return (
        <div className="genbar" data-testid="genbar">
          {t('generation.staleLine', { reason: t(`generation.stale.${stale.staleReason}`) })}
          <button onClick={() => setDrawer('inspector')}>{t('generation.regenerate')}</button>
        </div>
      )
    return null
  })()

  return (
    <div
      className="project"
      data-testid="project"
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes('Files')) return
        e.preventDefault()
        setDropZone(zoneOf(e.target))
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget) setDropZone(null)
      }}
      onDrop={onDrop}
    >
      <Rail ws={ws} dispatch={dispatch} t={t} playing={playing} onAdd={() => setAgentDialog({ agent: null })} onOpenScript={() => setScriptOpen(true)} />
      <AgentPanel ws={ws} dispatch={dispatch} t={t} actions={actions} dropping={dropZone === 'chat'} />
      <main className="main">
        <div className="scene-strip" data-testid="scene-strip">
          <button data-testid="scene-film" className={`scene-chip${ws.ui.film ? ' on' : ''}`} onClick={() => {
            setPlayFrom(null)
            dispatch({ type: 'openFilm' })
          }}>
            {t('film.title')}
          </button>
          <span className="strip-sep">|</span>
          {ws.scenes.length === 0 && <span className="none">{t('scene.none')}</span>}
          {ws.scenes.map((s, i) => (
            <span key={s.id} className="strip-item">
              {i > 0 && <span className="strip-arrow">→</span>}
              <button
                data-testid={`scene-${s.id}`}
                className={`scene-chip${!ws.ui.film && !page && s.id === sceneId ? ' on' : ''}`}
                onClick={() => {
                  setPlayFrom(null)
                  dispatch({ type: 'setUi', ui: { pageId: null } })
                  dispatch({ type: 'openScene', sceneId: s.id })
                }}
              >
                {t('scene.chip', { n: i + 1, title: s.title })}
              </button>
            </span>
          ))}
        </div>
        {latestNote && (
          <div className="notice" data-testid="notice">
            <span className="notice-text">
              <b>{t('notification.director')}</b> {latestNote.text}
              {ws.notifications.length > 1 && ` ${t('notification.more', { count: ws.notifications.length - 1 })}`}
            </span>
            <button className="look" data-testid="notice-look" onClick={() => openNotification(latestNote)}>
              {t('notification.look')}
            </button>
            <button className="notice-x" data-testid="notice-dismiss" onClick={() => dispatch({ type: 'dismissNotification' })}>
              ×
            </button>
          </div>
        )}
        {ws.ui.film ? (
          <FilmView ws={ws} dispatch={dispatch} t={t} onJump={(target) => {
            dispatch({ type: 'setUi', ui: { film: false, look: target.final ? 'final' : 'preview' } })
            jumpTo(target)
          }} onExport={() => setFilmExport(true)} onAnnotateScript={(quote, at) => annotateAt({ kind: 'script', quote }, at, { defaultAgentId: ws.agents.find((a) => a.template === 'writer')?.id })} />
        ) : page ? (
          <PageView ws={ws} page={page} t={t} onClose={() => dispatch({ type: 'setUi', ui: { pageId: null } })} onAnnotate={(x, y, elementText, at) => annotateAt({ kind: 'page', pageId: page.id, x, y, elementText }, at, { defaultAgentId: page.agentId })} onPin={openNoteTask} />
        ) : !scene || !scene.files ? (
          <div className="stage-empty" data-testid="no-scenes">{t('scene.none')}</div>
        ) : !bundle || !buffers ? (
          <div className="stage-empty" />
        ) : (
          <div className="stage">
            <div className="vwrap">
              <div className="vbar">
                <div className="segmented">
                  <button data-testid="look-preview" className={ws.ui.look === 'preview' ? 'on' : ''} onClick={() => dispatch({ type: 'setUi', ui: { look: 'preview' } })}>
                    {t('viewer.lookPreview')}
                  </button>
                  <button data-testid="look-final" className={ws.ui.look === 'final' ? 'on' : ''} onClick={() => dispatch({ type: 'setUi', ui: { look: 'final' } })}>
                    {t('viewer.lookFinal')}
                    {stale && <span className="stale-dot" title={t(`generation.stale.${stale.staleReason ?? 'previewChanged'}`)} />}
                  </button>
                </div>
                {ws.ui.look === 'preview' && (
                  <div className="segmented">
                    <button data-testid="view-cut" className={ws.ui.preview.kind === 'cut' ? 'on' : ''} onClick={() => dispatch({ type: 'setUi', ui: { preview: { kind: 'cut' } } })}>
                      {t('viewer.cut')}
                    </button>
                    {bundle.cameras.map((c) => (
                      <button key={c.id} data-testid={`view-${c.id}`} className={ws.ui.preview.kind === 'camera' && ws.ui.preview.cameraId === c.id ? 'on' : ''} onClick={() => dispatch({ type: 'setUi', ui: { preview: { kind: 'camera', cameraId: c.id } } })}>
                        {c.id}
                      </button>
                    ))}
                    <button data-testid="view-free" className={ws.ui.preview.kind === 'free' ? 'on' : ''} onClick={() => dispatch({ type: 'setUi', ui: { preview: { kind: 'free' } } })}>
                      {t('viewer.freeView')}
                    </button>
                  </div>
                )}
                <div className="sp" />
                {scene.files.scene.editVersions.length > 1 && ws.ui.look === 'preview' && (
                  <button data-testid="compare" className={compare ? 'open' : ''} onClick={() => setCompare(!compare)}>
                    {t('viewer.compare')}
                  </button>
                )}
                <button data-testid="annotate" className={ws.ui.annotating ? 'annotating-on' : ''} onClick={() => dispatch({ type: 'setUi', ui: { annotating: !ws.ui.annotating } })}>
                  {t('annotation.toggle')}
                </button>
                <button data-testid="fullscreen" title={t('viewer.fullscreenTip')} onClick={() => void document.querySelector('.viewer-wrap')?.requestFullscreen()}>
                  {t('viewer.fullscreen')}
                </button>
                <SceneExportMenu ws={ws} bundle={bundle} buffers={buffers} t={t} />
              </div>
              <Stage
                bundle={bundle}
                frame={frame}
                playing={playing}
                look={ws.ui.look}
                view={ws.ui.preview}
                versions={versions}
                final={final}
                inUseId={inUse?.id ?? null}
                compare={compareBundle}
                annotating={ws.ui.annotating}
                pins={sceneAnnotations.map(markOf)}
                highlightEntity={highlight && !highlight.id.includes('-') ? highlight.id : null}
                t={t}
                onView={(view) => dispatch({ type: 'setUi', ui: { preview: view } })}
                onFinal={setFinalId}
                onSwapPip={() => {
                  if (ws.ui.look === 'final') dispatch({ type: 'setUi', ui: { look: 'preview', preview: { kind: 'cut' } } })
                  else if (ws.ui.preview.kind !== 'cut') dispatch({ type: 'setUi', ui: { preview: { kind: 'cut' } } })
                  else dispatch({ type: 'setUi', ui: { look: 'final' } })
                }}
                onFinalFrame={(f, ended) => {
                  setFrame(f)
                  if (ended) sceneEnded()
                }}
                onPick={(p) => pickOnStage(p)}
                onPin={openNoteTask}
                status={statusBar}
                overlay={
                  filmEnded && (
                    <div className="overlay" data-testid="film-ended">
                      <p>{t('film.ended')}</p>
                      <button className="primary" onClick={restart}>
                        {t('timeline.restart')}
                      </button>
                    </div>
                  )
                }
              />
            </div>
            <Timeline
              bundle={bundle}
              soundDurations={durationsOf(buffers)}
              frame={frame}
              playState={playState}
              editVersions={scene.files.scene.editVersions}
              finalCutId={scene.files.scene.finalCutId}
              lightCues={scene.lightCues}
              marks={sceneAnnotations.map(markOf)}
              onFrame={(f) => {
                setPlayFrom(null)
                setFrame(f)
              }}
              onTogglePlay={togglePlay}
              onRestart={restart}
              onCut={(cutId) => dispatch({ type: 'showCut', sceneId: scene.id, cutId })}
              onSetFinal={(cutId) => dispatch({ type: 'setFinalCut', sceneId: scene.id, cutId })}
              onBlock={(b, at) => {
                const owner = b.row === 'cut' ? ws.agents.find((a) => a.template === 'editor') : b.row === 'light' ? ws.agents.find((a) => a.template === 'lighting') : b.row.startsWith('sound-') ? ws.agents.find((a) => a.template === (b.row === 'sound-music' ? 'music' : 'sound')) : ws.agents.find((a) => a.boundEntityId === b.row)
                annotateAt({ kind: 'timeline', sceneId: scene.id, row: b.row, startFrame: b.startFrame, endFrame: b.endFrame }, at, { defaultAgentId: owner?.id, quote: `${b.rowName} · ${b.label}` })
              }}
              onMark={openNoteTask}
              t={t}
              formatSeconds={(s) => seconds.format(s)}
            />
          </div>
        )}
      </main>
      {drawer === 'assets' && <AssetDrawer ws={ws} dispatch={dispatch} t={t} dropping={dropZone === 'assets'} onClose={() => setDrawer(null)} onOpen={setImageId} />}
      {drawer === 'inspector' && sceneId && <InspectorDrawer ws={ws} dispatch={dispatch} sceneId={sceneId} t={t} onClose={() => setDrawer(null)} onAssets={() => setDrawer('assets')} />}
      {agentDialog && <AgentDialog ws={ws} dispatch={dispatch} t={t} agent={agentDialog.agent} onClose={() => setAgentDialog(null)} />}
      {scriptOpen && <ScriptDialog ws={ws} dispatch={dispatch} t={t} onClose={() => setScriptOpen(false)} onAnnotate={(quote, at) => annotateAt({ kind: 'script', quote }, at, { defaultAgentId: ws.agents.find((a) => a.template === 'writer')?.id })} />}
      {imageId && <ImageDialog ws={ws} assetId={imageId} t={t} onClose={() => setImageId(null)} onAnnotate={(x, y, at, agentId) => annotateAt({ kind: 'image', assetId: imageId, x, y }, at, { defaultAgentId: agentId, redraw: true })} onSay={(text, agentId) => dispatch({ type: 'annotate', on: { kind: 'image', assetId: imageId, x: 0.5, y: 0.5 }, text, attachments: [], agentId })} onPin={openNoteTask} />}
      {filmExport && <FilmExportDialog ws={ws} t={t} onClose={() => setFilmExport(false)} />}
      {note && (
        <AnnotationBox
          ws={ws}
          draft={note}
          t={t}
          dropping={dropZone === 'note'}
          onCancel={() => setNote(null)}
          onSend={(text, files, agentId) => {
            dispatch({ type: 'annotate', on: note.on, text, attachments: files, agentId })
            setNote(null)
          }}
        />
      )}
    </div>
  )
}
