import { useVersions } from './clip-states.js'
import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { Maximize, MessageSquarePlus } from 'lucide-react'
import type { Agent, Annotation, AnnotationOn, Attachment, Notification, Task } from '../../../shared/workspace/records.js'
import { shownPath, withDuration, writtenActions } from './actions.js'
import { type Locale, type Translate } from '../i18n.js'
import { defaultDirector, sayToDirector } from '../app/crew.js'
import {
  filmReady,
  nameOf,
  pinOf,
  resultPage,
  sceneJob,
  shownCutId,
  shownFor,
  versionInUse,
  versionShown,
  type Look,
  type PreviewView,
  type Workspace,
  type WorkspaceAction,
} from '../app/workspace.js'
import { shownMoment } from '../app/shown-moment.js'
import { usePhysics } from '../app/physics.js'
import { physicsMarks, type PhysicsMark } from '../app/physics-marks.js'
import type { Anchor } from '../dialogs/pointed-dialog.js'
import { bridge } from '../bridge.js'
import { audioContext, sceneBundle, useSceneMedia } from '../app/media.js'
import { useSteady } from '../app/steady.js'
import { attachmentsFrom, droppedFiles } from '../app/files.js'
import { durationsOf, startPlayback } from '../engine/sound.js'
import { FilmEnded } from './FilmEnded.js'
import { AgentPanel, type PanelActions } from './AgentPanel.js'
import { ProblemBox } from './ProblemBox.js'
import { Rail } from './Rail.js'
import { useShotEnds } from './shot-ends.js'
import { useSceneEdits } from './scene-edits.js'
import { StatusBar } from './StatusBar.js'
import { Stage, type FreeRig, type Pick } from './Stage.js'
import { Timeline, type PlayState } from './Timeline.js'
import { SceneTabs } from './SceneTabs.js'
import type { SceneExport } from './scene-export.js'
import { SceneExportMenu } from './SceneExportMenu.js'
import { useSubtitles } from './Subtitles.js'
import { LatestNotice } from './LatestNotice.js'
import { FilmView } from '../film/FilmView.js'
import { PageView } from '../pages/PageView.js'
import { AssetLibrary } from '../library/AssetLibrary.js'
import type { Retake } from '../library/ShotGallery.js'
import { InspectorDrawer } from '../drawers/InspectorDrawer.js'
import { ResultsDrawer } from '../drawers/ResultsDrawer.js'
import { AgentDialog } from '../dialogs/AgentDialog.js'
import { AnnotationBox, type NoteDraft } from '../dialogs/AnnotationBox.js'
import { FileDialog } from '../dialogs/FileDialog.js'
import { useLookedAt } from '../dialogs/looked-at.js'
import { FileOpening } from './MadeFiles.js'
import type { Paper } from '../script/papers.js'
import { ScriptView } from '../script/ScriptView.js'
import { FilmExportDialog } from '../dialogs/FilmExportDialog.js'
import { SpendingRecords } from '../dialogs/SpendingSection.js'
import type { LinkedFile, OwnRecord } from '../../../shared/made-files.js'

export type Drawer = 'assets' | 'results' | 'inspector' | null

interface Props {
  ws: Workspace
  freeRig: FreeRig
  dispatch(action: WorkspaceAction): void
  t: Translate
  locale: Locale
  drawer: Drawer
  setDrawer(drawer: Drawer): void
  openedNotification: string | null
  onNotificationHandled(): void
  sceneExport: SceneExport
  onStopAgent(agentId: string): void
}

const HIGHLIGHT_MS = 4000
const NO_HIGHLIGHT: ReadonlySet<string> = new Set()
let playCount = 0

export function ProjectPage({
  ws,
  freeRig,
  dispatch,
  t,
  locale,
  drawer,
  setDrawer,
  openedNotification,
  onNotificationHandled,
  sceneExport,
  onStopAgent,
}: Props): JSX.Element {
  const sceneId = ws.ui.sceneId
  const scene = ws.scenes.find((s) => s.id === sceneId) ?? null
  const { bundle, buffers } = useSceneMedia(ws, sceneId)
  // The walk whose path is on the free view to be dragged.
  const pathOp = bundle && ws.ui.pathOpId ? writtenActions(bundle).get(ws.ui.pathOpId) : undefined
  // The same array while the scene and the walk stay the same, so a re-render keeps the point being dragged.
  const editPath = useMemo(() => (pathOp && bundle ? shownPath(bundle, pathOp) : null), [bundle, pathOp])
  const physicsOf = usePhysics(ws)
  const physics = sceneId ? physicsOf(sceneId) : undefined
  const { actionRefused, setActionRefused, keepWithReason, editAction, setShotMaker, removeReason } = useSceneEdits(ws, sceneId, bundle, dispatch, t)
  // The person or thing whose action check the inspector shows; none shows the whole scene's.
  const [inspected, setInspected] = useState<string | null>(null)
  // The shot of the film the library was opened for.
  const [retake, setRetake] = useState<Retake | null>(null)
  // The library covers the stage, so nothing goes on playing behind it.
  useEffect(() => {
    if (drawer === 'assets') setPlay(null)
    else setRetake(null)
  }, [drawer])
  useEffect(() => {
    if (drawer !== 'inspector') setInspected(null)
  }, [drawer])
  const [problemBox, setProblemBox] = useState<{ mark: PhysicsMark; anchor: Anchor } | null>(null)
  const [at, setFrame] = useState(0)
  // Playback: where it was started from, and a token that changes on every start so starting over always restarts.
  const [play, setPlay] = useState<{ from: number; token: number } | null>(null)
  const startPlay = (from: number): void => setPlay({ from, token: ++playCount })
  const stopPlay = (): void => setPlay(null)
  const [played, setPlayed] = useState(false)
  const [filmEnded, setFilmEnded] = useState(false)
  const [compare, setCompare] = useState<Look | null>(null)
  const [agentDialog, setAgentDialog] = useState<{ agent: Agent | null } | null>(null)
  // One of the film's papers takes the main area until something else is opened there.
  const [paper, setPaper] = useState<Paper | null>(null)
  // The asset library covers the main area, so it goes when something is opened there.
  const showMain = (): void => {
    if (drawer === 'assets') setDrawer(null)
  }
  const openPaper = (which: Paper): void => {
    stopPlay()
    showMain()
    setPaper(which)
  }
  const looked = useLookedAt()
  const { viewed } = looked
  const openAsset = (assetId: string): void => looked.show({ assetId })
  // Read again each time, so a text shows what it says now.
  const openFile = (path: string): void =>
    void bridge
      .openLink(path.split('/').map(encodeURIComponent).join('/'), true)
      .then((said) => showLinked(said && typeof said !== 'string' ? said : { path, problem: said ?? 'link.missing' }))
  const [spending, setSpending] = useState<{ id?: string } | null>(null)
  const showLinked = (to: (LinkedFile & { problem?: string }) | OwnRecord): void => {
    if (!('record' in to)) return looked.show(to)
    looked.close()
    if (to.record === 'spending') return setSpending(to)
    if (to.record === 'made') return dispatch({ type: 'selectAgent', agentId: ws.ui.selectedAgentId, tab: 'output' })
    // An agent that was removed has no chat to open; the director answers for its work.
    dispatch({ type: 'selectAgent', agentId: (ws.agents.find((a) => a.id === to.agentId) ?? defaultDirector(ws)).id, tab: 'chat' })
  }
  // The film, or the one scene, whose export is being asked about.
  const [filmExport, setFilmExport] = useState<{ sceneId?: string } | null>(null)
  const [note, setNote] = useState<NoteDraft | null>(null)
  const [highlight, setHighlight] = useState<ReadonlySet<string>>(NO_HIGHLIGHT)
  const [dropZone, setDropZone] = useState<'chat' | 'note' | 'assets' | null>(null)
  const pendingFrame = useRef<number | null>(null)
  const playing = play !== null
  const seconds = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale])

  const sceneOrder = ws.scenes.map((s) => s.id)
  const [versions, stateOf] = useVersions(ws, sceneId)
  const inUse = sceneId ? versionInUse(ws, sceneId) : null
  const final = sceneId ? versionShown(ws, sceneId) : null
  const pickFinal = (scene: string, generationId: string): void =>
    dispatch({ type: 'setUi', ui: { finalBySceneId: { ...ws.ui.finalBySceneId, [scene]: generationId } } })
  const job = sceneId ? sceneJob(ws, sceneId) : null
  const stale = final?.status === 'stale' ? final : null
  const finalPlays = ws.ui.look === 'final' && !!final?.videoUrl
  // A finished video may go on longer than its white model: the time runs to the end of the longer one.
  const [filmFrames, setFilmFrames] = useState<Record<string, number>>({})
  const length = Math.max(bundle?.scene.lengthFrames ?? 0, finalPlays ? (filmFrames[final!.videoUrl!] ?? 0) : 0)
  // Never past the last frame: a shorter scene is on screen before the frame of the one before it is let go, and an
  // agent may shorten the open one.
  const frame = bundle ? Math.min(at, length - 1) : at
  // While the whole film is watched, the white model does not cover its picture.
  const [watching, setWatching] = useState(false)

  const [shotEnds, nextFilm, filmSound] = useShotEnds(ws, bundle, sceneId, finalPlays ? final!.videoUrl : null)

  const subtitles = useSubtitles({ ws, dispatch, bundle, film: finalPlays ? final!.videoUrl : null, said: filmSound.said, buffers, t })

  // A newly opened scene starts at its first frame, or where a jump asked it to.
  useEffect(() => {
    setFrame(pendingFrame.current ?? 0)
    pendingFrame.current = null
    // The preview stays beside the finished video while the film goes on to the next scene.
    setCompare((c) => (c === 'final' ? c : null))
    setFilmEnded(false)
    setInspected(null)
    setProblemBox(null)
  }, [sceneId])

  useEffect(() => {
    if (highlight.size === 0) return
    const timer = setTimeout(() => setHighlight(NO_HIGHLIGHT), HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [highlight])

  // Preview playback runs on the audio clock; at the end of a scene the next one plays, and after the last the film ends.
  // A new start begins where it was asked to; a change of edit version or look while playing carries on from the frame
  // on screen.
  const frameNow = useRef(frame)
  frameNow.current = frame
  const startedToken = useRef(0)
  useEffect(() => {
    if (play === null || !bundle || !buffers) return
    // The token counts as started whichever look plays it, so a look switch carries on instead of starting over.
    const fresh = startedToken.current !== play.token
    startedToken.current = play.token
    if (finalPlays) return
    const from = fresh ? play.from : frameNow.current
    const ctx = audioContext()
    void ctx.resume()
    return startPlayback(ctx, bundle, buffers, from, (p) => {
      setFrame(p.frame)
      if (p.ended) sceneEnded()
    })
  }, [play, bundle, buffers, finalPlays])

  function sceneEnded(): void {
    const next = sceneOrder[sceneOrder.indexOf(sceneId ?? '') + 1]
    if (next) {
      pendingFrame.current = 0
      dispatch({ type: 'openScene', sceneId: next })
      startPlay(0)
    } else {
      stopPlay()
      setFilmEnded(true)
    }
  }

  // Goes to a moment of a scene and shows the stage, leaving the whole film or an agent page.
  const jumpTo = (target: { sceneId: string; frame: number }): void => {
    stopPlay()
    showMain()
    setPaper(null)
    setWatching(false)
    dispatch({ type: 'setUi', ui: { pageId: null, film: false } })
    if (target.sceneId === sceneId) setFrame(target.frame)
    else {
      pendingFrame.current = target.frame
      dispatch({ type: 'openScene', sceneId: target.sceneId })
    }
  }
  const flash = (...ids: (string | null | undefined)[]): void => setHighlight(new Set(ids.filter((id): id is string => !!id)))

  const openPage = (pageId: string): void => {
    showMain()
    setPaper(null)
    dispatch({ type: 'setUi', ui: { pageId, film: false } })
  }
  const lookAtTask = (task: Task): void => {
    dispatch({ type: 'lookedAt', taskId: task.id })
    const page = resultPage(ws, task)
    if (task.annotationId) return openTaskSource(task)
    if (page) return openPage(page.id)
    dispatch({ type: 'selectAgent', agentId: task.agentId, tab: 'output' })
  }
  function openTaskSource(task: Task): void {
    const a = ws.annotations.find((x) => x.id === task.annotationId)
    if (a) openNote(a)
  }
  // Every way into a note (its pin, its mark, its task, Take a look, a notification) returns to the whole place it was
  // made on and opens its agent's tasks, or its chat when the way in was there.
  function openNote(a: Annotation, tab: 'tasks' | 'chat' = 'tasks'): void {
    const on = a.on
    if (on.kind === 'picture') {
      jumpTo({ sceneId: on.sceneId, frame: on.frame })
      if (on.generationId) pickFinal(on.sceneId, on.generationId)
      if (on.view?.kind === 'cut') dispatch({ type: 'showCut', sceneId: on.sceneId, cutId: on.view.cutId })
      const preview: PreviewView | undefined = on.view && (on.view.kind === 'cut' ? { kind: 'cut' } : on.view)
      dispatch({ type: 'setUi', ui: { look: on.look, ...(preview ? { preview } : {}) } })
    } else if (on.kind === 'timeline') jumpTo({ sceneId: on.sceneId, frame: on.frame ?? on.startFrame })
    else if (on.kind === 'image') openAsset(on.assetId)
    else if (on.kind === 'file') openFile(on.page ?? on.path)
    else if (on.kind === 'page') openPage(on.pageId)
    else if (on.kind === 'scene') {
      jumpTo({ sceneId: on.sceneId, frame: 0 })
      setDrawer('results')
    } else openPaper(on.paper ?? 'script')
    const task = ws.tasks.find((k) => k.id === a.taskId)
    if (task) dispatch({ type: 'selectAgent', agentId: task.agentId, tab })
    flash(a.id, a.taskId, on.kind === 'picture' ? on.entityId : null)
  }
  const openNotification = (n: Notification): void => {
    const target = n.target
    dispatch({ type: 'lookedAt', notificationId: n.id })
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
        return openAsset(target.assetId)
      case 'script':
        return openPaper('script')
      case 'assets':
        return setDrawer('assets')
      case 'generation': {
        const g = ws.generations.find((x) => x.id === target.generationId)
        if (g?.target.kind === 'scene') {
          jumpTo({ sceneId: g.target.sceneId, frame: 0 })
          pickFinal(g.target.sceneId, g.id)
        }
        return dispatch({ type: 'setUi', ui: { look: 'final', pageId: null, film: false } })
      }
      case 'scene':
        return jumpTo({ sceneId: target.sceneId, frame: 0 })
      case 'moment':
        jumpTo({ sceneId: target.sceneId, frame: target.frame })
        dispatch({ type: 'setUi', ui: { look: 'preview' } })
        if (target.entityId) flash(target.entityId)
    }
  }
  useEffect(() => {
    if (!openedNotification) return
    const n = ws.notifications.find((x) => x.id === openedNotification)
    if (n) openNotification(n)
    onNotificationHandled()
  }, [openedNotification])

  const actions = useSteady<PanelActions>({
    stopAgent: onStopAgent,
    look: lookAtTask,
    openTaskSource,
    openNote: (note) => openNote(note, 'chat'),
    openPaper,
    playFilm,
    openAssets: () => setDrawer('assets'),
    openPage,
    openAsset,
    editAgent: (agent) => setAgentDialog({ agent }),
  })

  const askDirector = (text: string): void => sayToDirector(ws, dispatch, text)
  // An annotation box opens next to the point; it goes to whoever the point and any @ name call for.
  const annotateAt = (on: AnnotationOn, screen: { x: number; y: number }, extra: { quote?: string; shown?: Attachment[] } = {}): void => {
    stopPlay()
    setNote({ on, screen, ...('quote' in on && on.quote ? { quote: on.quote } : {}), ...extra })
  }
  // The words a note is being written on stay marked in the text until the box closes.
  useEffect(() => {
    if (!note) CSS.highlights.delete('noting')
  }, [note])
  const moment = (at: number): string => t('annotation.moment', { seconds: seconds.format(at / ws.project.format.fps) })
  const pickOnStage = (p: Pick): void => {
    if (!sceneId) return
    const at = lastPointer.current
    const on: AnnotationOn = {
      kind: 'picture',
      look: p.look,
      sceneId,
      frame,
      x: p.x,
      y: p.y,
      entityId: p.entityId,
      ...(p.view ? { view: p.view } : {}),
      ...(p.look === 'final' && final ? { generationId: final.id } : {}),
    }
    if (p.look !== 'final') return annotateAt(on, at, { quote: moment(frame) })
    stopPlay()
    void shownMoment(
      document.querySelector('.final-video')?.getBoundingClientRect(),
      at,
      `${scene?.title ?? sceneId} ${(frame / ws.project.format.fps).toFixed(1)}s`,
    ).then((shown) => annotateAt(on, at, { shown, quote: moment(frame) }))
  }
  const lastPointer = useRef({ x: 400, y: 300 })
  useEffect(() => {
    const track = (e: PointerEvent): void => {
      lastPointer.current = { x: e.clientX, y: e.clientY }
    }
    window.addEventListener('pointerdown', track, true)
    return () => window.removeEventListener('pointerdown', track, true)
  }, [])

  // A problem is shown on its first frame, with the box beside what was clicked.
  function openProblem(mark: PhysicsMark, anchor: Anchor, on = sceneId): void {
    if (on) jumpTo({ sceneId: on, frame: mark.startFrame })
    // It is the preview that has the problem; a finished video may be older.
    dispatch({ type: 'setUi', ui: { look: 'preview' } })
    setProblemBox({ mark, anchor })
  }
  // Dropped files go where the pointer is: the annotation box, the agent panel, or else the asset library.
  const zoneOf = (target: EventTarget | null): 'chat' | 'note' | 'assets' => {
    const el = (target as HTMLElement | null)?.closest('[data-drop]')
    return (el?.getAttribute('data-drop') as 'chat' | 'note' | null) ?? 'assets'
  }
  // Skills go to the director wherever they land (demo L1170-1172); other files go where they were dropped.
  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    receive(e.dataTransfer, zoneOf(e.target))
  }
  function receive(transfer: DataTransfer, zone: 'chat' | 'note' | 'assets'): void {
    setDropZone(null)
    void droppedFiles(transfer).then((files) => take(files, zone))
  }
  function take(files: Attachment[], zone: 'chat' | 'note' | 'assets'): void {
    const skills = files.filter((f) => f.kind === 'skill')
    const rest = files.filter((f) => f.kind !== 'skill')
    if (skills.length > 0) dispatch({ type: 'send', agentId: defaultDirector(ws).id, text: t('skill.install'), attachments: skills })
    if (rest.length === 0) return
    if (zone === 'note') window.dispatchEvent(new CustomEvent('forelens:note-files', { detail: rest }))
    else if (zone === 'chat') {
      dispatch({ type: 'selectAgent', agentId: ws.ui.selectedAgentId, tab: 'chat' })
      window.dispatchEvent(new CustomEvent('forelens:chat-files', { detail: rest }))
    } else {
      dispatch({ type: 'addUploads', files: rest })
      setDrawer('assets')
    }
  }

  const sceneAnnotations = ws.annotations.filter((a) => (a.on.kind === 'picture' || a.on.kind === 'timeline') && a.on.sceneId === sceneId)
  const playState: PlayState = playing ? 'playing' : played && frame > 0 ? 'paused' : 'start'
  const togglePlay = (): void => {
    setFilmEnded(false)
    if (playing) return stopPlay()
    setPlayed(true)
    const from = bundle && frame >= length - 1 ? 0 : frame
    setFrame(from)
    startPlay(from)
  }
  const restart = (): void => {
    setFilmEnded(false)
    setPlayed(true)
    if (sceneOrder[0]) jumpTo({ sceneId: sceneOrder[0], frame: 0 })
    startPlay(0)
  }
  // The film the user agrees to: every scene in the version it uses, and a click on the picture pins a note there.
  function playFilm(): void {
    dispatch({ type: 'setUi', ui: { look: 'final', finalBySceneId: {}, annotating: true } })
    restart()
    setWatching(true)
  }
  const agreeing = ws.steps.find((s) => s.state === 'awaiting_user' && shownFor(ws, s).includes('film'))
  const answerFilm = (change?: string): void => {
    setFilmEnded(false)
    dispatch({ type: 'answerStep', title: agreeing!.title, ...(change === undefined ? {} : { change }) })
  }

  const shownCut = sceneId ? shownCutId(ws, sceneId) : undefined
  const otherCut = compare === 'preview' && ws.ui.look === 'preview' ? scene?.files?.scene.editVersions.find((v) => v.id !== shownCut) : undefined
  const compareBundle = otherCut && scene ? sceneBundle(ws, scene.id, otherCut.id) : null

  const page = ws.ui.pageId ? ws.pages.find((p) => p.id === ws.ui.pageId) : null

  const statusBar = (
    <StatusBar
      t={t}
      refused={actionRefused}
      onClose={() => setActionRefused(null)}
      look={ws.ui.look}
      job={job}
      versions={versions.length}
      stale={stale}
      onGenerate={sceneId ? () => dispatch({ type: 'generateScene', sceneId }) : null}
    />
  )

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
      <Rail ws={ws} dispatch={dispatch} t={t} playing={playing} onAdd={() => setAgentDialog({ agent: null })} />
      <FileOpening value={showLinked}>
        <AgentPanel ws={ws} dispatch={dispatch} t={t} actions={actions} dropping={dropZone === 'chat'} highlight={highlight} />
      </FileOpening>
      <main className="main">
        <div className="scene-row">
          <button
            data-testid="scene-film"
            className={`scene-chip${ws.ui.film && !paper ? ' on' : ''}`}
            onClick={() => {
              stopPlay()
              setPaper(null)
              dispatch({ type: 'openFilm' })
            }}
          >
            {t('film.title')}
          </button>
          <span className="strip-sep" />
          <SceneTabs
            ws={ws}
            openId={!paper && !ws.ui.film && !page ? sceneId : null}
            physicsOf={physicsOf}
            stateOf={stateOf}
            t={t}
            onOpen={(id) => {
              stopPlay()
              setPaper(null)
              setWatching(false)
              dispatch({ type: 'setUi', ui: { pageId: null } })
              dispatch({ type: 'openScene', sceneId: id })
            }}
            onProblem={openProblem}
          />
          <LatestNotice ws={ws} dispatch={dispatch} t={t} onLook={openNotification} />
        </div>
        {paper ? (
          <ScriptView
            ws={ws}
            paper={paper}
            shown={highlight}
            onPaper={setPaper}
            dispatch={dispatch}
            t={t}
            onClose={() => setPaper(null)}
            onAnnotate={(note, at) => annotateAt({ kind: 'script', ...(paper === 'script' ? {} : { paper }), ...note }, at)}
          />
        ) : ws.ui.film ? (
          <FilmView
            ws={ws}
            dispatch={dispatch}
            t={t}
            onJump={(target) => {
              dispatch({ type: 'setUi', ui: { look: target.final ? 'final' : 'preview' } })
              jumpTo(target)
            }}
            onPlay={filmReady(ws) ? playFilm : null}
            onExport={() => setFilmExport({})}
            onMaker={(...shot) => void setShotMaker(...shot)}
            onAnnotateScript={(note, at) => annotateAt({ kind: 'script', ...note }, at)}
          />
        ) : page ? (
          <PageView
            ws={ws}
            page={page}
            t={t}
            highlight={highlight}
            onFiles={(files) => take(attachmentsFrom(files), 'assets')}
            filesDragged={dropZone !== null}
            onClose={() => dispatch({ type: 'setUi', ui: { pageId: null } })}
            onAnnotate={(note, at) => annotateAt({ kind: 'page', pageId: page.id, ...note }, at, note.elementText ? { quote: note.elementText } : {})}
            onPin={openNote}
          />
        ) : !scene || !scene.files ? (
          <div className="stage-empty" data-testid="no-scenes">
            {t('scene.none')}
          </div>
        ) : !bundle ? (
          <div className="stage-empty" />
        ) : (
          <div className="stage">
            <div className="vwrap">
              <div className="vbar">
                <div className="segmented">
                  <button
                    data-testid="look-preview"
                    className={ws.ui.look === 'preview' ? 'on' : ''}
                    onClick={() => dispatch({ type: 'setUi', ui: { look: 'preview' } })}
                  >
                    {t('viewer.lookPreview')}
                  </button>
                  <button
                    data-testid="look-final"
                    className={ws.ui.look === 'final' ? 'on' : ''}
                    onClick={() => dispatch({ type: 'setUi', ui: { look: 'final' } })}
                  >
                    {t('viewer.lookFinal')}
                    {stale && <span className="stale-dot" title={t(`generation.stale.${stale.staleReason ?? 'previewChanged'}`)} />}
                  </button>
                </div>
                {ws.ui.look === 'preview' && (
                  <div className="segmented">
                    <button
                      data-testid="view-cut"
                      className={ws.ui.preview.kind === 'cut' ? 'on' : ''}
                      onClick={() => dispatch({ type: 'setUi', ui: { preview: { kind: 'cut' } } })}
                    >
                      {t('viewer.cut')}
                    </button>
                    {bundle.cameras.map((c) => (
                      <button
                        key={c.id}
                        data-testid={`view-${c.id}`}
                        className={ws.ui.preview.kind === 'camera' && ws.ui.preview.cameraId === c.id ? 'on' : ''}
                        onClick={() => dispatch({ type: 'setUi', ui: { preview: { kind: 'camera', cameraId: c.id } } })}
                      >
                        {c.id}
                      </button>
                    ))}
                    <button
                      data-testid="view-free"
                      className={ws.ui.preview.kind === 'free' ? 'on' : ''}
                      onClick={() => dispatch({ type: 'setUi', ui: { preview: { kind: 'free' } } })}
                    >
                      {t('viewer.freeView')}
                    </button>
                  </div>
                )}
                <div className="sp" />
                {(ws.ui.look === 'final' ? final?.videoUrl : scene.files.scene.editVersions.length > 1) && (
                  <button
                    data-testid="compare"
                    className={compare === ws.ui.look ? 'open' : ''}
                    onClick={() => setCompare(compare === ws.ui.look ? null : ws.ui.look)}
                  >
                    {t(ws.ui.look === 'final' ? 'viewer.beside' : 'viewer.compare')}
                  </button>
                )}
                <button
                  data-testid="toggle-grid"
                  className={ws.ui.grid ? 'open' : ''}
                  title={t('viewer.grid.hint')}
                  onClick={() => dispatch({ type: 'setUi', ui: { grid: !ws.ui.grid } })}
                >
                  {t('viewer.grid')}
                </button>
                {subtitles.toggle}
                <button
                  data-testid="annotate"
                  className={ws.ui.annotating ? 'annotating-on' : ''}
                  onClick={() => dispatch({ type: 'setUi', ui: { annotating: !ws.ui.annotating } })}
                >
                  <MessageSquarePlus />
                  {t('annotation.toggle')}
                </button>
                <button
                  data-testid="fullscreen"
                  className="icon-button"
                  title={`${t('viewer.fullscreen')} · ${t('viewer.fullscreenTip')}`}
                  onClick={() => void document.querySelector('.vbody')?.requestFullscreen()}
                >
                  <Maximize />
                </button>
                <SceneExportMenu ws={ws} bundle={bundle} buffers={buffers} job={sceneExport} t={t} onFinal={() => setFilmExport({ sceneId: scene.id })} />
                <button
                  data-testid="open-results"
                  className={drawer === 'results' ? 'open' : ''}
                  onClick={() => setDrawer(drawer === 'results' ? null : 'results')}
                >
                  {t('results.title')}
                </button>
              </div>
              <Stage
                grid={ws.ui.grid}
                bundle={bundle}
                freeRig={freeRig}
                frame={frame}
                look={ws.ui.look}
                view={ws.ui.preview}
                versions={versions}
                stateOf={stateOf}
                final={final}
                inUseId={inUse?.id ?? null}
                compare={compareBundle}
                annotating={ws.ui.annotating}
                pins={sceneAnnotations.map((a) => pinOf(ws, a))}
                highlight={highlight}
                started={play}
                nextVideo={nextFilm}
                beside={compare === 'final'}
                onFilmLength={(url, seconds) => setFilmFrames((all) => ({ ...all, [url]: Math.floor(seconds * bundle.fps) }))}
                volume={filmSound.volume}
                subtitles={subtitles.over}
                t={t}
                onView={(view) => dispatch({ type: 'setUi', ui: { preview: view } })}
                onFinal={(id) => pickFinal(scene.id, id)}
                onSwapPip={() => {
                  if (ws.ui.look === 'final') dispatch({ type: 'setUi', ui: { look: 'preview', preview: { kind: 'cut' } } })
                  else if (ws.ui.preview.kind !== 'cut') dispatch({ type: 'setUi', ui: { preview: { kind: 'cut' } } })
                  else dispatch({ type: 'setUi', ui: { look: 'final' } })
                }}
                onFinalFrame={(f, ended) => {
                  setFrame(f)
                  if (ended) sceneEnded()
                }}
                onPick={pickOnStage}
                onPin={openNote}
                path={editPath}
                onPath={(path) => (pathOp?.op === 'go' ? editAction({ ...pathOp, path }) : Promise.resolve())}
                onPathDone={() => dispatch({ type: 'setUi', ui: { pathOpId: null } })}
                status={statusBar}
                overlay={filmEnded && <FilmEnded t={t} onAnswer={agreeing ? answerFilm : null} onRestart={watching ? playFilm : restart} />}
              />
            </div>
            <Timeline
              bundle={bundle}
              entities={scene.files.scene.entities}
              soundDurations={durationsOf(buffers ?? {})}
              {...subtitles.row}
              frame={frame}
              length={length}
              playState={playState}
              editVersions={scene.files.scene.editVersions}
              finalCutId={scene.files.scene.finalCutId}
              lightCues={scene.lightCues}
              marks={sceneAnnotations.map((a) => pinOf(ws, a))}
              highlight={highlight}
              shotEnds={shotEnds}
              onFrame={(f) => {
                stopPlay()
                setFrame(f)
              }}
              onTogglePlay={togglePlay}
              onRestart={restart}
              onCut={(cutId) => dispatch({ type: 'showCut', sceneId: scene.id, cutId })}
              onSetFinal={(cutId) => dispatch({ type: 'setFinalCut', sceneId: scene.id, cutId })}
              onBlock={(b, at) =>
                annotateAt(
                  { kind: 'timeline', sceneId: scene.id, row: b.row, startFrame: b.startFrame, endFrame: b.endFrame, frame: b.frame, label: b.label },
                  at,
                  { quote: `${moment(b.frame)} · ${b.rowName} · ${b.label}` },
                )
              }
              onMark={openNote}
              onRetake={(shotId) => {
                setRetake({ sceneId: scene.id, shotId })
                setDrawer('assets')
              }}
              physics={physics && 'report' in physics ? physicsMarks(physics.report) : []}
              onProblem={openProblem}
              onInspect={(entityId) => {
                setInspected(entityId)
                setDrawer('inspector')
              }}
              onDuration={(opId, frames) => {
                const action = writtenActions(bundle).get(opId)
                if (action) void editAction(withDuration(action, frames))
              }}
              t={t}
              formatSeconds={(s) => seconds.format(s)}
            />
          </div>
        )}
        {drawer === 'assets' && (
          <AssetLibrary
            ws={ws}
            t={t}
            dropping={dropZone === 'assets'}
            onAdd={(files) => dispatch({ type: 'addUploads', files })}
            onClose={() => setDrawer(null)}
            onOpen={openAsset}
            retake={retake}
            onAsk={askDirector}
          />
        )}
      </main>
      {drawer === 'inspector' && sceneId && (
        <InspectorDrawer
          ws={ws}
          dispatch={dispatch}
          sceneId={sceneId}
          t={t}
          onClose={() => setDrawer(null)}
          physics={physics}
          inspected={inspected}
          onInspect={setInspected}
          onProblem={openProblem}
          onEditAction={(op) => void editAction(op)}
        />
      )}
      {drawer === 'results' && sceneId && !paper && !ws.ui.film && !page && (
        <FileOpening value={showLinked}>
          <ResultsDrawer
            key={sceneId}
            ws={ws}
            dispatch={dispatch}
            sceneId={sceneId}
            t={t}
            onClose={() => setDrawer(null)}
            onNote={openNote}
            onVersion={(id) => {
              pickFinal(sceneId, id)
              dispatch({ type: 'setUi', ui: { look: 'final' } })
            }}
          />
        </FileOpening>
      )}
      {subtitles.box}
      {problemBox && bundle && sceneId && (
        <ProblemBox
          key={`${problemBox.mark.entityId}-${problemBox.mark.startFrame}-${problemBox.mark.problems[0]?.detail ?? problemBox.mark.stale?.id}`}
          mark={problemBox.mark}
          anchor={problemBox.anchor}
          names={bundle.names}
          t={t}
          onReason={keepWithReason}
          onRemoveReason={removeReason}
          onAnnotate={(problem) => {
            const { mark, anchor } = problemBox
            const { startFrame, endFrame } = problem ?? mark
            setProblemBox(null)
            annotateAt(
              { kind: 'timeline', sceneId, row: mark.entityId, startFrame, endFrame },
              { x: anchor.left, y: anchor.bottom },
              { quote: [bundle.names[mark.entityId], problem ? t(`physics.rule.${problem.detail}`) : t('physics.reason.stale')].join(' · ') },
            )
          }}
          onShow={(problem) => setFrame(problem.startFrame)}
          onClose={() => setProblemBox(null)}
        />
      )}
      {agentDialog && <AgentDialog ws={ws} dispatch={dispatch} t={t} agent={agentDialog.agent} onClose={() => setAgentDialog(null)} />}
      {/* The sample's pictures are gone once it becomes a project of the user's own, which a note on one makes it. */}
      {viewed && (!('assetId' in viewed) || ws.assets.some((a) => a.id === viewed.assetId)) && (
        <FileOpening value={showLinked}>
          <FileDialog
            key={looked.key}
            ws={ws}
            looked={looked}
            t={t}
            highlight={highlight}
            onAnnotate={annotateAt}
            onSay={(on, text) => dispatch({ type: 'annotate', on, text, attachments: [] })}
            onAsk={askDirector}
            onPin={openNote}
          />
        </FileOpening>
      )}
      {spending && ws.project.root && (
        <SpendingRecords t={t} locale={locale} root={ws.project.root} nameOf={(id) => nameOf(ws, id)} shown={spending.id} onClose={() => setSpending(null)} />
      )}
      {filmExport && <FilmExportDialog ws={ws} {...filmExport} job={sceneExport} t={t} onAsk={askDirector} onClose={() => setFilmExport(null)} />}
      {note && (
        <AnnotationBox
          ws={ws}
          draft={note}
          t={t}
          dropping={dropZone === 'note'}
          onCancel={() => setNote(null)}
          onSend={(text, files, to) => {
            dispatch({ type: 'annotate', on: note.on, to, text, attachments: [...(note.shown ?? []), ...files] })
            setNote(null)
          }}
        />
      )}
    </div>
  )
}
