import { useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { Maximize, MessageSquarePlus, X } from 'lucide-react'
import type { Agent, Annotation, AnnotationOn, Attachment, Notification, Task } from '../../../shared/workspace/records.js'
import type { PhysicsProblem, Waiver } from '../../../shared/physics.js'
import type { IntentOperation } from '../../../shared/operations.js'
import type { Maker } from '../../../shared/edit-version.js'
import { editTracks, withShotMaker } from '../../../shared/scene-file.js'
import { refusalText, shownPath, withDuration, writtenActions } from './actions.js'
import { sceneLabel, type Locale, type Translate } from '../i18n.js'
import {
  defaultDirector,
  nameOf,
  pinOf,
  resultPage,
  sceneJob,
  sceneVersions,
  shownCutId,
  versionInUse,
  type PreviewView,
  type Workspace,
  type WorkspaceAction,
} from '../app/workspace.js'
import { shownMoment } from '../app/shown-moment.js'
import { usePhysics } from '../app/physics.js'
import { openProblems, physicsMarks, type PhysicsMark } from '../app/physics-marks.js'
import type { Anchor } from '../dialogs/pointed-dialog.js'
import { bridge, messageOf } from '../bridge.js'
import { fileOf } from '../../../shared/workspace/pictures.js'
import { audioContext, sceneBundle, useSceneMedia } from '../app/media.js'
import { attachmentsFrom, droppedFiles } from '../app/files.js'
import { drawShotEnds, type ShotEnds } from '../engine/cover.js'
import { durationsOf, startPlayback } from '../engine/sound.js'
import { AgentPanel, type PanelActions } from './AgentPanel.js'
import { ProblemBox } from './ProblemBox.js'
import { Rail } from './Rail.js'
import { Stage, type FreeRig, type Pick } from './Stage.js'
import { Timeline, type PlayState } from './Timeline.js'
import { SceneExportMenu, type SceneExport } from './SceneExportMenu.js'
import { FilmView } from '../film/FilmView.js'
import { PageView } from '../pages/PageView.js'
import { AssetLibrary } from '../library/AssetLibrary.js'
import type { Retake } from '../library/ShotGallery.js'
import { InspectorDrawer } from '../drawers/InspectorDrawer.js'
import { ResultsDrawer } from '../drawers/ResultsDrawer.js'
import { AgentDialog } from '../dialogs/AgentDialog.js'
import { AnnotationBox, type NoteDraft } from '../dialogs/AnnotationBox.js'
import { FileDialog, type Viewed } from '../dialogs/FileDialog.js'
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
  // The person or thing whose action check the inspector shows; none shows the whole scene's.
  const [inspected, setInspected] = useState<string | null>(null)
  // Why the last change to an action was not saved, shown in the inspector until the next change.
  const [actionRefused, setActionRefused] = useState<string | null>(null)
  useEffect(() => setActionRefused(null), [sceneId])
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
  // Never past the scene's last frame: a shorter scene is on screen before the frame of the one before it is let go, and
  // an agent may shorten the open one.
  const frame = bundle ? Math.min(at, bundle.scene.lengthFrames - 1) : at
  // Playback: where it was started from, and a token that changes on every start so starting over always restarts.
  const [play, setPlay] = useState<{ from: number; token: number } | null>(null)
  const startPlay = (from: number): void => setPlay({ from, token: ++playCount })
  const stopPlay = (): void => setPlay(null)
  const [played, setPlayed] = useState(false)
  const [filmEnded, setFilmEnded] = useState(false)
  const [compare, setCompare] = useState(false)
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
  const [viewed, setViewed] = useState<Viewed | null>(null)
  const openAsset = (assetId: string): void => setViewed({ assetId })
  // Read again each time, so a text shows what it says now.
  const openFile = (path: string): void =>
    void bridge
      .openLink(path.split('/').map(encodeURIComponent).join('/'), true)
      .then((said) => showLinked(said && typeof said !== 'string' ? said : { path, problem: said ?? 'link.missing' }))
  const [spending, setSpending] = useState<{ id?: string } | null>(null)
  const showLinked = (to: (LinkedFile & { problem?: string }) | OwnRecord): void => {
    if (!('record' in to)) return setViewed(to)
    setViewed(null)
    if (to.record === 'spending') return setSpending(to)
    if (to.record === 'made') return dispatch({ type: 'selectAgent', agentId: ws.ui.selectedAgentId, tab: 'output' })
    // An agent that was removed has no chat to open; the director answers for its work.
    dispatch({ type: 'selectAgent', agentId: (ws.agents.find((a) => a.id === to.agentId) ?? defaultDirector(ws)).id, tab: 'chat' })
  }
  const [filmExport, setFilmExport] = useState(false)
  const [note, setNote] = useState<NoteDraft | null>(null)
  const [highlight, setHighlight] = useState<ReadonlySet<string>>(NO_HIGHLIGHT)
  const [dropZone, setDropZone] = useState<'chat' | 'note' | 'assets' | null>(null)
  const pendingFrame = useRef<number | null>(null)
  const playing = play !== null
  const seconds = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale])

  const sceneOrder = ws.scenes.map((s) => s.id)
  const versions = sceneId ? sceneVersions(ws, sceneId) : []
  const inUse = sceneId ? versionInUse(ws, sceneId) : null
  // The version picked for each scene stays picked while the user moves around the film.
  const final = versions.find((g) => g.id === (sceneId ? ws.ui.finalBySceneId[sceneId] : undefined)) ?? inUse
  const pickFinal = (scene: string, generationId: string): void =>
    dispatch({ type: 'setUi', ui: { finalBySceneId: { ...ws.ui.finalBySceneId, [scene]: generationId } } })
  const job = sceneId ? sceneJob(ws, sceneId) : null
  const stale = final?.status === 'stale' ? final : null
  const finalPlays = ws.ui.look === 'final' && !!final?.videoUrl

  // The pictures each shot begins and ends on, of the preview and of every finished film shown so far, drawn a moment
  // after the last change; the old ones stay until then.
  const [drawnEnds, setDrawnEnds] = useState<Record<string, ShotEnds[]>>({})
  const filmShown = finalPlays ? final!.videoUrl : null
  const shotEnds = drawnEnds[filmShown ?? 'preview'] ?? []
  useEffect(() => setDrawnEnds({}), [sceneId])
  useEffect(() => {
    if (!bundle) return
    let gone = false
    const root = ws.project.root
    // The window may play the project's videos by address, but reads their bytes through the app.
    const film =
      filmShown === null
        ? null
        : () =>
            root && filmShown.startsWith('forelens-file:')
              ? bridge.readProjectFile(root, fileOf(filmShown))
              : fetch(filmShown).then(async (r) => new Uint8Array(await r.arrayBuffer()))
    const timer = setTimeout(
      () =>
        void drawShotEnds(bundle, film).then(
          (ends) => gone || setDrawnEnds((all) => ({ ...all, [filmShown ?? 'preview']: ends })),
          (error: unknown) => console.error('the pictures of the shots could not be drawn', error),
        ),
      300,
    )
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [bundle, filmShown])

  // A newly opened scene starts at its first frame, or where a jump asked it to.
  useEffect(() => {
    setFrame(pendingFrame.current ?? 0)
    pendingFrame.current = null
    setCompare(false)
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

  const actions: PanelActions = {
    stopAgent: onStopAgent,
    look: lookAtTask,
    openTaskSource,
    openNote: (note) => openNote(note, 'chat'),
    openPaper,
    openAssets: () => setDrawer('assets'),
    openPage,
    openAsset,
    editAgent: (agent) => setAgentDialog({ agent }),
  }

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
  function openProblem(mark: PhysicsMark, anchor: Anchor): void {
    if (sceneId) jumpTo({ sceneId, frame: mark.startFrame })
    // It is the preview that has the problem; a finished video may be older.
    dispatch({ type: 'setUi', ui: { look: 'preview' } })
    setProblemBox({ mark, anchor })
  }
  // A project folder keeps the reason on disk first, so the window never shows one that was not saved.
  async function keepWithReason(p: PhysicsProblem, reason: string): Promise<void> {
    if (!sceneId) return
    // The reason names the action the problem lies in, so it moves with that action when an earlier one changes.
    const overlap = (id: string): number => Math.min(bundle!.spans[id]!.endFrame, p.endFrame + 1) - Math.max(bundle!.spans[id]!.startFrame, p.startFrame)
    const opId = bundle
      ? [...writtenActions(bundle).values()]
          .filter((o) => o.entityId === p.entityId && o.id !== undefined && bundle.spans[o.id] && overlap(o.id) > 0)
          .sort((a, b) => overlap(b.id!) - overlap(a.id!))[0]?.id
      : undefined
    const waiver: Waiver = {
      id: crypto.randomUUID(),
      rule: p.rule,
      entityId: p.entityId,
      ...(opId ? { opId } : {}),
      startFrame: p.startFrame,
      endFrame: p.endFrame,
      reason,
    }
    if (ws.project.root) await bridge.addWaiver(ws.project.root, sceneId, waiver)
    dispatch({ type: 'addWaiver', sceneId, waiver })
  }
  // A changed action goes into the project folder first and is shown once it is there; one the reader would refuse
  // is not saved, and the reason is shown.
  async function editAction(op: IntentOperation): Promise<void> {
    const files = ws.scenes.find((s) => s.id === sceneId)?.files
    if (!sceneId || !files) return
    try {
      const file = editTracks(ws.project.format, files.scene, files.prefabs, { set: op })
      if (ws.project.root) await bridge.applyOperation(ws.project.root, sceneId, op)
      setActionRefused(null)
      dispatch({ type: 'setSceneFile', sceneId, file })
    } catch (error) {
      setActionRefused((bundle && refusalText(error, bundle, t, files.scene.editVersions)) ?? messageOf(error))
    }
  }
  // Who makes a shot of the finished film goes into the project folder first, as a changed action does.
  async function setShotMaker(inScene: string, cutId: string, shotId: string, maker: Maker): Promise<void> {
    const files = ws.scenes.find((s) => s.id === inScene)?.files
    if (!files) return
    if (ws.project.root) await bridge.setShotMaker(ws.project.root, inScene, cutId, shotId, maker)
    dispatch({ type: 'setSceneFile', sceneId: inScene, file: withShotMaker(files.scene, cutId, shotId, maker) })
  }
  async function removeReason(waiverId: string): Promise<void> {
    if (!sceneId) return
    if (ws.project.root) await bridge.removeWaiver(ws.project.root, sceneId, waiverId)
    dispatch({ type: 'removeWaiver', sceneId, waiverId })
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
    else if (zone === 'chat') window.dispatchEvent(new CustomEvent('forelens:chat-files', { detail: rest }))
    else {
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
    const from = bundle && frame >= bundle.scene.lengthFrames - 1 ? 0 : frame
    setFrame(from)
    startPlay(from)
  }
  const restart = (): void => {
    setFilmEnded(false)
    setPlayed(true)
    if (sceneOrder[0]) jumpTo({ sceneId: sceneOrder[0], frame: 0 })
    startPlay(0)
  }

  const shownCut = sceneId ? shownCutId(ws, sceneId) : undefined
  const otherCut = compare && ws.ui.look === 'preview' ? scene?.files?.scene.editVersions.find((v) => v.id !== shownCut) : undefined
  const compareBundle = otherCut && scene ? sceneBundle(ws, scene.id, otherCut.id) : null

  const latestNote = ws.notifications.at(-1)
  const page = ws.ui.pageId ? ws.pages.find((p) => p.id === ws.ui.pageId) : null

  const statusBar = (() => {
    // A change to an action that was not saved says why on the picture, wherever it was made.
    if (actionRefused)
      return (
        <div className="genbar refused" data-testid="action-refused">
          <span>
            <span className="problem-dot" />
            {t('action.refused', { reason: actionRefused })}
          </span>
          <button onClick={() => setActionRefused(null)}>{t('dialog.close')}</button>
        </div>
      )
    if (ws.ui.look !== 'final' || !sceneId) return null
    if (job)
      return (
        <div className="genbar" data-testid="genbar">
          <span className="shimmer">{t(job.verifying ? 'generation.status.verifying' : 'generation.status.generating', { version: job.version })}</span>
        </div>
      )
    if (versions.length === 0)
      return (
        <div className="genbar" data-testid="genbar">
          <span>{t('generation.notYet')}</span>
          <button data-testid="generate-scene" onClick={() => dispatch({ type: 'generateScene', sceneId })}>
            {t('generation.generateScene')}
          </button>
        </div>
      )
    if (stale && stale.staleReason)
      return (
        <div className="genbar" data-testid="genbar">
          <span>{t('generation.staleLine', { reason: t(`generation.stale.${stale.staleReason}`) })}</span>
          <button onClick={() => dispatch({ type: 'generateScene', sceneId })}>{t('generation.regenerate')}</button>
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
          <div className="scene-strip" data-testid="scene-strip">
            {ws.scenes.length === 0 && <span className="none">{t('scene.none')}</span>}
            {ws.scenes.map((s, i) => (
              <button
                key={s.id}
                data-testid={`scene-${s.id}`}
                className={`scene-chip${!paper && !ws.ui.film && !page && s.id === sceneId ? ' on' : ''}`}
                onClick={() => {
                  stopPlay()
                  setPaper(null)
                  dispatch({ type: 'setUi', ui: { pageId: null } })
                  dispatch({ type: 'openScene', sceneId: s.id })
                }}
              >
                {sceneLabel(t, i, s.title)}
                {(() => {
                  const checked = physicsOf(s.id)
                  const count = checked && 'report' in checked ? openProblems(checked.report).length : 0
                  return (
                    count > 0 && (
                      <span className="problem-count" data-testid={`problems-${s.id}`} title={t('physics.count', { count })}>
                        {count}
                      </span>
                    )
                  )
                })()}
              </button>
            ))}
          </div>
          {latestNote && (
            <div className="notice" data-testid="notice">
              <span className="notice-text" title={latestNote.text}>
                <b>{t('notification.speaker', { name: t('notification.director') })}</b> {latestNote.text}
                {ws.notifications.length > 1 && ` ${t('notification.more', { count: ws.notifications.length - 1 })}`}
              </span>
              <button className="look" data-testid="notice-look" onClick={() => openNotification(latestNote)}>
                {t('notification.look')}
              </button>
              <button className="icon-button" data-testid="notice-dismiss" onClick={() => dispatch({ type: 'dismissNotification' })}>
                <X />
              </button>
            </div>
          )}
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
            onExport={() => setFilmExport(true)}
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
                {scene.files.scene.editVersions.length > 1 && ws.ui.look === 'preview' && (
                  <button data-testid="compare" className={compare ? 'open' : ''} onClick={() => setCompare(!compare)}>
                    {t('viewer.compare')}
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
                <SceneExportMenu ws={ws} bundle={bundle} buffers={buffers} job={sceneExport} t={t} />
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
                playing={playing}
                look={ws.ui.look}
                view={ws.ui.preview}
                versions={versions}
                final={final}
                inUseId={inUse?.id ?? null}
                compare={compareBundle}
                annotating={ws.ui.annotating}
                pins={sceneAnnotations.map((a) => pinOf(ws, a))}
                highlight={highlight}
                playToken={play?.token ?? 0}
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
              entities={scene.files.scene.entities}
              soundDurations={durationsOf(buffers ?? {})}
              frame={frame}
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
            onAsk={(text) => {
              const agentId = defaultDirector(ws).id
              dispatch({ type: 'send', agentId, text, attachments: [] })
              dispatch({ type: 'selectAgent', agentId, tab: 'chat' })
            }}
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
            key={'assetId' in viewed ? viewed.assetId : viewed.path}
            ws={ws}
            viewed={viewed}
            t={t}
            highlight={highlight}
            onClose={() => setViewed(null)}
            onOpen={openAsset}
            onAnnotate={annotateAt}
            onSay={(on, text) => dispatch({ type: 'annotate', on, text, attachments: [] })}
            onPin={openNote}
          />
        </FileOpening>
      )}
      {spending && ws.project.root && (
        <SpendingRecords t={t} locale={locale} root={ws.project.root} nameOf={(id) => nameOf(ws, id)} shown={spending.id} onClose={() => setSpending(null)} />
      )}
      {filmExport && <FilmExportDialog ws={ws} t={t} onClose={() => setFilmExport(false)} />}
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
