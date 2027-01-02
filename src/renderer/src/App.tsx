import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import { Settings2 } from 'lucide-react'
import type { ProjectOpenResult, ProjectProblem } from '../../shared/project-problem.js'
import { useAgentRuns, useChatLog, useRecordsLog, useTakenFiles } from './app/agent-runs.js'
import { setModelReader } from './engine/models.js'
import { recordVideo } from './engine/export-video.js'
import { encodePictures } from './engine/encode-pictures.js'
import { wearPicture } from './library/WearGallery.js'
import { seenInShots } from './engine/id-buffer.js'
import { joinVideos, measureFrames, measureShots, stillParts, takeFrame, takeSound } from './engine/join-videos.js'
import { drawCover, framesOf, photographSet, photographShot, placeCamera, sheetOf, whiteFrames } from './engine/cover.js'
import { sceneBundle } from './app/media.js'
import { fromSample } from '../../shared/scene-file.js'
import { AppMenu } from './dialogs/AppMenu.js'
import { NewProjectDialog, type NewProjectChoice } from './dialogs/NewProjectDialog.js'
import { bridge, messageOf, type AppSettings } from './bridge.js'
import { createTranslator, pickLocale, type Translate } from './i18n.js'
import { fileName, folderWorkspace } from './app/folder.js'
import { nameOf, type Workspace, type WorkspaceAction } from './app/workspace.js'
import { withFirstMessage, workspaceReducer } from './app/workspace-reducer.js'
import type { WindowRequest } from '../../shared/window-request.js'
import type { Attachment } from '../../shared/workspace/records.js'
import { ownProject, sampleLaterNotification, sampleWorkspace, SAMPLE_NOTIFICATION_DELAY_MS, SAMPLE_PROJECT_ID, wantsAnswer } from './sample/project.js'
import { SettingsDialog } from './dialogs/SettingsDialog.js'
import { ProjectSettingsDialog } from './dialogs/ProjectSettingsDialog.js'
import { Home } from './home/Home.js'
import { ProjectPage, type Drawer } from './workspace/ProjectPage.js'
import { newFreeRig } from './workspace/Stage.js'
import { worldRefusal } from './workspace/actions.js'
import { filmParts, saveEditOf, saveFilmOf, useSceneExport } from './workspace/scene-export.js'

type Page = 'home' | 'project'

const COVER_DELAY_MS = 2000

// The film or the edit an agent asked for, and where it was saved.
async function exportFor(
  request: Extract<WindowRequest, { kind: 'exportEdit' | 'exportFilm' }>,
  { projects, t }: { projects: Workspace[]; t: Translate },
): Promise<Uint8Array> {
  const { root, sceneId, languages } = request
  const ws = projects.find((p) => p.project.root === root)
  if (!ws) throw new Error('this project is not open in the window')
  if (sceneId && !ws.scenes.some((s) => s.id === sceneId)) throw new Error(`there is no scene ${sceneId}`)
  const film = sceneId ? { ...ws, scenes: ws.scenes.filter((s) => s.id === sceneId) } : ws
  if (filmParts(film).length === 0) throw new Error('there is nothing to show yet: no finished video and no previz')
  const saved =
    request.kind === 'exportEdit'
      ? saveEditOf(ws, request.editor, languages, t, () => undefined, sceneId ?? undefined)
      : saveFilmOf(ws, { place: request.beside ?? undefined, subtitles: request.subtitles ?? undefined, languages }, sceneId ?? undefined)
  return new TextEncoder().encode((await saved)!)
}

export function App(): JSX.Element {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [page, setPage] = useState<Page>('home')
  // Every project opened in this window, newest first, kept with what was done in it until the app quits (design
  // 6.3, temporary until #9 stores it); one of them is shown.
  const [projects, setProjects] = useState<Workspace[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const ws = projects.find((p) => p.project.id === currentId) ?? null
  // The free camera of the scene on screen lives with the projects, so the user's place survives the stage, the
  // project page and the home page coming and going; another scene or project gets a new one at the default place.
  const place = `${currentId}/${ws?.ui.sceneId}`
  const [freeRig, setFreeRig] = useState(() => ({ place, ...newFreeRig() }))
  if (freeRig.place !== place) setFreeRig({ place, ...newFreeRig() })
  const shownId = useRef(currentId)
  shownId.current = currentId
  // Kept in this window only until the gateway is wired up (design 6.4, temporary until #15 stores it encrypted).
  // Why the remembered project did not open: a known problem, or an unexpected error's message.
  const [loadError, setLoadError] = useState<ProjectProblem | string | null>(null)
  const [projectError, setProjectError] = useState<ProjectProblem | string | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false)
  const [drawer, setDrawer] = useState<Drawer>(null)
  const [ready, setReady] = useState(false)

  const locale = settings?.language ?? pickLocale(navigator.languages)
  const t = useMemo(() => createTranslator(locale), [locale])
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  const dispatch = useCallback(
    (action: WorkspaceAction) => setProjects((all) => all.map((p) => (p.project.id === shownId.current ? workspaceReducer(p, action) : p))),
    [],
  )
  const sceneExport = useSceneExport(t)
  // Writes into one project whichever is shown, for agent replies that arrive after the user has moved on.
  const dispatchTo = useCallback(
    (projectId: string, action: WorkspaceAction) => setProjects((all) => all.map((p) => (p.project.id === projectId ? workspaceReducer(p, action) : p))),
    [],
  )
  // What the user asked to start from the home page, while the new-project dialog is open.
  const [newProject, setNewProject] = useState<{ idea: string; files: Attachment[] } | null>(null)

  // The sample film is written in the interface language, so it is made again when the language changes.
  const sampleLocale = useRef(locale)
  // The sample's later note is delivered once to each sample made, not on every return to it.
  const laterDelivered = useRef(false)
  useEffect(() => {
    if (sampleLocale.current !== locale) {
      setProjects((all) => all.map((p) => (p.project.source === 'sample' ? sampleWorkspace(t) : p)))
      laterDelivered.current = false
    }
    sampleLocale.current = locale
  }, [locale, t])

  const kept = (id: string): Workspace | undefined => projects.find((p) => p.project.id === id)
  const enterProject = (next: Workspace): void => {
    setProjects((all) => [next, ...all.filter((p) => p.project.id !== next.project.id)])
    setCurrentId(next.project.id)
    setPage('project')
    setDrawer(null)
    setLoadError(null)
  }

  useEffect(() => {
    void Promise.all([bridge.getSettings(), bridge.getProjectState()])
      .then(async ([s, state]) => {
        setSettings(s)
        if (state.problem) setLoadError(state.problem)
        else if (state.root) enterProject(await folderWorkspace(state.root, createTranslator(s.language ?? pickLocale(navigator.languages))))
      })
      .catch((e: unknown) => setLoadError(messageOf(e)))
      .finally(() => setReady(true))
  }, [])

  // Agents work in a project folder, so the sample becomes a project of the user's own once they say something in it.
  const answering = useRef(false)
  useEffect(() => {
    if (!ws || !wantsAnswer(ws) || answering.current) return
    answering.current = true
    setProjectError(null)
    bridge
      .createFromSample(
        ws.project.title,
        ws.scenes.flatMap((s) => (s.files ? [s.files] : [])),
      )
      .then(async (result) => {
        if ('problem' in result) return setProjectError(result.problem)
        const { worker } = ws.project
        if (worker) await bridge.setProjectWorker(result.root, worker)
        const own = worker ?? (await bridge.getProjectWorker(result.root))
        setProjects((all) =>
          all.map((p) => (p.project.id === ws.project.id ? ownProject(own ? { ...p, project: { ...p.project, worker: own } } : p, result.root) : p)),
        )
        setCurrentId(result.root)
      })
      .catch((error: unknown) => setProjectError(messageOf(error)))
      .finally(() => (answering.current = false))
  }, [ws])

  // The sample delivers a director's note a little after it opens; the system shows it while the window is not in front.
  const sampleOpen = ws?.project.source === 'sample'
  useEffect(() => {
    if (!sampleOpen || laterDelivered.current) return
    const timer = setTimeout(() => {
      laterDelivered.current = true
      dispatch({ type: 'deliverNotification', notification: sampleLaterNotification(t) })
    }, SAMPLE_NOTIFICATION_DELAY_MS)
    return () => clearTimeout(timer)
  }, [sampleOpen, dispatch, t])
  // A system notification carries its project and note, so a click opens that project and the place the note points at.
  const lastNote = ws?.notifications.at(-1)
  // Each note is sent once; a sample made again brings new notes, sent again.
  const notified = useRef(new WeakSet<object>())
  useEffect(() => {
    if (!ws || !lastNote || notified.current.has(lastNote)) return
    notified.current.add(lastNote)
    void bridge.notify({ id: JSON.stringify([ws.project.id, lastNote.id]), title: t('notification.director'), body: lastNote.text })
  }, [lastNote, t])
  // A clicked note waits until its project is open; an error from that switch drops it.
  const [clickedNote, setClickedNote] = useState<{ projectId: string; noteId: string } | null>(null)
  useEffect(
    () =>
      bridge.onNotificationOpen((id) => {
        const [projectId, noteId] = JSON.parse(id) as [string, string]
        setProjectError(null)
        setClickedNote({ projectId, noteId })
      }),
    [],
  )
  useEffect(() => {
    if (!clickedNote) return
    if (projectError) return setClickedNote(null)
    if (clickedNote.projectId === currentId) return setPage('project')
    const project = kept(clickedNote.projectId)
    if (project) openKept(project)
    else setClickedNote(null)
  }, [clickedNote, currentId, projectError])

  const saveSettings = (next: AppSettings): void => void bridge.setSettings(next).then(setSettings)

  // The sample and the projects made on the home page live in this window: the folder project is closed first.
  function openInMemory(make: () => Workspace): void {
    setProjectError(null)
    bridge.closeProject().then(
      () => enterProject(make()),
      (error: unknown) => setProjectError(messageOf(error)),
    )
  }
  const openSample = (): void => openInMemory(() => kept(SAMPLE_PROJECT_ID) ?? sampleWorkspace(t))

  function folderAction(run: () => Promise<ProjectOpenResult | null>): void {
    setProjectError(null)
    run().then(
      async (result) => {
        if (!result) return
        if ('problem' in result) setProjectError(result.problem)
        else enterProject(kept(result.root) ?? (await folderWorkspace(result.root, t)))
      },
      (error: unknown) => setProjectError(messageOf(error)),
    )
  }

  function openKept(project: Workspace): void {
    if (project.project.id === currentId) return setPage('project')
    if (project.project.root) folderAction(() => bridge.reopenProject(project.project.root!))
    else openInMemory(() => project)
  }

  const problemText = (problem: ProjectProblem | string, path: (full: string) => string): string =>
    typeof problem === 'string'
      ? t('project.failed', { reason: problem })
      : [t(`project.problem.${problem.code}`, { path: path(problem.path) }), problem.detail].filter(Boolean).join(' ')

  const stopAgent = useAgentRuns(ws, dispatchTo, ws?.project.worker, t)
  useTakenFiles(ws, dispatchTo)
  useChatLog(ws)
  useRecordsLog(ws)
  const now = useRef({ projects, t })
  now.current = { projects, t }
  // Recording and joining video for the agents: only the window renders and encodes.
  useEffect(
    () =>
      bridge.onWindowRequest((id, request) => {
        const work =
          request.kind === 'recordVideo'
            ? bridge
                .sceneBundle(request.sceneId)
                .then((bundle) =>
                  recordVideo(
                    bundle,
                    request.camera ? { kind: 'camera', cameraId: request.camera } : { kind: 'cut' },
                    request.depth,
                    request.from,
                    request.to ?? undefined,
                  ),
                )
            : request.kind === 'photographSet'
              ? bridge.sceneBundle(request.sceneId).then((bundle) => photographSet(bundle, request.corner, request.view, request.extras))
              : request.kind === 'photographShot'
                ? Promise.all([
                    bridge.sceneBundle(request.sceneId),
                    request.over
                      ? bridge
                          .readProjectFile(request.root, request.over)
                          .then((bytes) => (/\.(mp4|webm|mov)$/i.test(request.over!) ? takeFrame(bytes, request.at) : bytes))
                      : undefined,
                  ]).then(([bundle, over]) => photographShot(bundle, request.camera, request.frame, over, request))
                : request.kind === 'placeCamera'
                  ? bridge.sceneBundle(request.sceneId).then((bundle) => placeCamera(bundle, request.shotId, request.library, request))
                  : request.kind === 'whiteFrames'
                    ? bridge.sceneBundle(request.sceneId).then((bundle) => whiteFrames(bundle, request.frames))
                    : request.kind === 'seenInShots'
                      ? bridge
                          .sceneBundle(request.sceneId)
                          .then(async (bundle) => new TextEncoder().encode(JSON.stringify(await seenInShots(bundle, request.share))))
                      : request.kind === 'sheetOf'
                        ? sheetOf(request.pictures)
                        : request.kind === 'takeFrame'
                          ? bridge.readProjectFile(request.root, request.file).then((bytes) => takeFrame(bytes, request.at))
                          : request.kind === 'stillParts'
                            ? bridge.readProjectFile(request.root, request.file).then((bytes) => stillParts(bytes, request.from, request.to))
                            : request.kind === 'measureFrames'
                              ? bridge
                                  .readProjectFile(request.root, request.file)
                                  .then(async (bytes) => new TextEncoder().encode(JSON.stringify(await measureFrames(bytes))))
                              : request.kind === 'measureShots'
                                ? bridge
                                    .readProjectFile(request.root, request.file)
                                    .then(async (bytes) => new TextEncoder().encode(JSON.stringify(await measureShots(bytes, request.from, request.to))))
                                : request.kind === 'framesOf'
                                  ? bridge.readProjectFile(request.root, request.file).then((bytes) => framesOf(bytes, request.at))
                                  : request.kind === 'wearPicture'
                                    ? wearPicture(request.shelf, request.id)
                                    : request.kind === 'joinVideos'
                                      ? Promise.all([
                                          Promise.all(
                                            request.clips.map(async (clip) => ({ ...clip, bytes: await bridge.readProjectFile(request.root, clip.file) })),
                                          ),
                                          Promise.all(request.sounds.map(async (s) => ({ ...s, bytes: await bridge.readProjectFile(request.root, s.file) }))),
                                        ]).then(([clips, sounds]) => joinVideos(clips, request.ownSound, sounds, request.spoken))
                                      : request.kind === 'takeSound'
                                        ? bridge.readProjectFile(request.root, request.file).then((bytes) => takeSound(bytes, request.from, request.to))
                                        : request.kind === 'exportEdit' || request.kind === 'exportFilm'
                                          ? exportFor(request, now.current)
                                          : Promise.resolve(request.sound && bridge.readProjectFile(request.root, request.sound)).then((sound) =>
                                              encodePictures(request.pictures, request.fps, sound || null),
                                            )
        work.then(
          (bytes) => void bridge.replyWindow(id, bytes, null),
          (error: unknown) => void bridge.replyWindow(id, null, messageOf(error)),
        )
      }),
    [],
  )
  // The shown project's folder: its model files are read from it, and a change an agent makes to its scenes or models
  // is read back into the scene.
  const root = ws?.project.root ?? null
  useEffect(() => {
    setModelReader(root ? (file) => bridge.readProjectFile(root, file) : null)
    void bridge.watchProject(root)
    if (!root) return
    return bridge.onProjectChanged(() => {
      for (const scene of scenesRef.current) void loadScene(root, scene.id)
    })
  }, [root, dispatchTo])
  // The picture on the project's card on the home page: its first scene, drawn again a little after it last changed.
  const first = ws?.project.root ? ws.scenes.find((s) => s.files) : undefined
  useEffect(() => {
    if (!ws || !root || !first) return
    const timer = setTimeout(() => {
      const bundle = sceneBundle(ws, first.id)
      if (bundle)
        void drawCover(bundle).then(
          (bytes) => (bytes ? bridge.saveCover(root, bytes) : undefined),
          () => undefined,
        )
    }, COVER_DELAY_MS)
    return () => clearTimeout(timer)
  }, [root, first?.files])
  // A scene the director broke out gets its own file in the project folder; it is read back after an agent changes it.
  const scenesRef = useRef<Workspace['scenes']>([])
  scenesRef.current = ws?.project.root ? ws.scenes : []
  const loadScene = useCallback(
    (projectRoot: string, sceneId: string) =>
      bridge.sceneBundle(sceneId).then(
        (bundle) =>
          dispatchTo(projectRoot, {
            type: 'loadSceneFiles',
            sceneId,
            files: (({ file, prefabs, before }) => ({ scene: file, prefabs, before }))(fromSample(bundle)),
          }),
        () => undefined,
      ),
    [dispatchTo],
  )
  const made = useRef(new Set<string>())
  useEffect(() => {
    if (!ws?.project.root) return
    const projectRoot = ws.project.root
    for (const scene of ws.scenes) {
      const key = `${projectRoot}\n${scene.id}`
      if (scene.files || made.current.has(key)) continue
      made.current.add(key)
      void bridge.addScene(projectRoot, scene.id, scene.set).then(() => loadScene(projectRoot, scene.id))
    }
  }, [ws, loadScene])
  // Start on the home page opens the new-project dialog; creating makes the project folder where the user picked and
  // hands what they wrote and attached to its director.
  async function createProject(start: { idea: string; files: Attachment[] }, choice: NewProjectChoice): Promise<void> {
    setNewProject(null)
    setProjectError(null)
    try {
      const result = await bridge.createProject(choice.folder)
      if ('problem' in result) {
        setProjectError(result.problem)
        return
      }
      await bridge.setProjectWorker(result.root, choice.worker)
      await bridge.setProjectName(result.root, choice.name)
      const fresh = await folderWorkspace(result.root, t)
      enterProject(withFirstMessage({ ...fresh, project: { ...fresh.project, worker: choice.worker } }, start.idea, start.files))
    } catch (error: unknown) {
      setProjectError(messageOf(error))
    }
  }

  if (!ready || !settings) return <div className="app-root" />

  const inProject = page === 'project' && ws !== null && loadError === null
  const firstRun = !settings.setupDone
  return (
    <div className="app-root">
      <header className="topbar">
        <button data-testid="page-home" className={page === 'home' ? 'open' : ''} onClick={() => setPage('home')}>
          {t('topbar.home')}
        </button>
        {inProject && (
          <button
            className="topbar-name"
            data-testid="topbar-name"
            title={`${ws.project.title} · ${t('projectSettings.title')}`}
            onClick={() => setProjectSettingsOpen(true)}
          >
            <span>{ws.project.title}</span>
            <Settings2 />
          </button>
        )}
        <div className="sp">
          {projectError && (
            <span className="status status-error" data-testid="project-error" title={problemText(projectError, (f) => f)}>
              {problemText(projectError, fileName)}
            </span>
          )}
        </div>
        {inProject && ws.scenes.length > 0 && (
          <>
            <button data-testid="open-assets" className={drawer === 'assets' ? 'open' : ''} onClick={() => setDrawer(drawer === 'assets' ? null : 'assets')}>
              {t('assets.title')}
            </button>
          </>
        )}
        <AppMenu t={t} locale={locale} onSettings={() => setSettingsOpen(true)} />
      </header>
      {loadError ? (
        <div className="load-error" data-testid="load-error">
          <h1>{t('project.loadFailed')}</h1>
          <p>{problemText(typeof loadError === 'string' ? loadError : { code: loadError.code, path: loadError.path }, (full) => full)}</p>
          {typeof loadError !== 'string' && loadError.detail && <pre>{loadError.detail}</pre>}
          <div className="row-actions">
            <button data-testid="back-home" onClick={() => setLoadError(null)}>
              {t('project.backHome')}
            </button>
          </div>
        </div>
      ) : inProject ? (
        <ProjectPage
          ws={ws}
          freeRig={freeRig}
          dispatch={dispatch}
          t={t}
          locale={locale}
          drawer={drawer}
          setDrawer={setDrawer}
          openedNotification={clickedNote?.projectId === currentId ? clickedNote.noteId : null}
          onNotificationHandled={() => setClickedNote(null)}
          sceneExport={sceneExport}
          onStopAgent={stopAgent}
        />
      ) : (
        <Home
          t={t}
          projects={projects.filter((p) => p.project.source !== 'sample')}
          currentId={currentId}
          onNew={(idea, files) => setNewProject({ idea, files })}
          onOpenSample={openSample}
          onOpen={openKept}
          recent={settings.recentProjects.filter((root) => !projects.some((p) => p.project.root === root))}
          onOpenRecent={(root) => folderAction(() => bridge.openProjectAt(root))}
        />
      )}
      {(settingsOpen || firstRun) && (
        <SettingsDialog
          t={t}
          locale={locale}
          settings={settings}
          firstRun={firstRun}
          onChange={saveSettings}
          onClose={() => setSettingsOpen(false)}
          onFinish={(next, sample) => {
            saveSettings({ ...next, setupDone: true })
            setSettingsOpen(false)
            if (sample) openSample()
          }}
        />
      )}
      {newProject && <NewProjectDialog t={t} onCancel={() => setNewProject(null)} onCreate={(choice) => void createProject(newProject, choice)} />}
      {projectSettingsOpen && ws && (
        <ProjectSettingsDialog
          t={t}
          root={ws.project.root}
          name={ws.project.title}
          locale={locale}
          nameOf={(id) => nameOf(ws, id)}
          world={ws.project.format.world}
          worker={ws.project.worker ?? null}
          onSave={async (world, worker, name) => {
            const refused = worldRefusal(ws.project.format, ws.scenes, world, t)
            if (refused) throw new Error(refused)
            if (ws.project.root) await bridge.saveWorld(ws.project.root, world)
            dispatch({ type: 'projectWorld', world })
            if (ws.project.root && name.trim() !== ws.project.title) dispatch({ type: 'projectName', name: await bridge.setProjectName(ws.project.root, name) })
            if (worker && worker !== ws.project.worker) {
              if (ws.project.root) await bridge.setProjectWorker(ws.project.root, worker)
              dispatch({ type: 'projectWorker', worker })
            }
          }}
          onClose={() => setProjectSettingsOpen(false)}
        />
      )}
    </div>
  )
}
