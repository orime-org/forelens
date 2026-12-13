import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react'
import type { ProjectOpenResult, ProjectProblem } from '../../shared/project-problem.js'
import { bridge, type AppSettings } from './bridge.js'
import { createTranslator, pickLocale } from './i18n.js'
import { fileName, folderWorkspace } from './app/folder.js'
import { newProjectWorkspace, workspaceReducer, type Workspace, type WorkspaceAction } from './app/workspace.js'
import { sampleLaterNotification, sampleWorkspace, SAMPLE_NOTIFICATION_DELAY_MS } from './sample/project.js'
import { SettingsDialog } from './dialogs/SettingsDialog.js'
import { ProjectSettingsDialog } from './dialogs/ProjectSettingsDialog.js'
import { Home } from './home/Home.js'
import { ProjectPage, type Drawer } from './workspace/ProjectPage.js'

// An error from the main process without the wrapper Electron adds around it.
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

type Page = 'home' | 'project'

export function App(): JSX.Element {
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [page, setPage] = useState<Page>('home')
  const [ws, setWs] = useState<Workspace | null>(null)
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

  const dispatch = useCallback((action: WorkspaceAction) => setWs((w) => (w ? workspaceReducer(w, action) : w)), [])

  // The sample film is written in the interface language, so it is made again when the language changes.
  const sampleLocale = useRef(locale)
  useEffect(() => {
    if (ws?.project.source === 'sample' && sampleLocale.current !== locale) setWs(sampleWorkspace(t))
    sampleLocale.current = locale
  }, [locale, t, ws?.project.source])

  const enterProject = (next: Workspace): void => {
    setWs(next)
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

  // The sample delivers a director's note a little after it opens; the system shows it while the window is not in front.
  const sampleOpen = ws?.project.source === 'sample'
  useEffect(() => {
    if (!sampleOpen) return
    const timer = setTimeout(() => dispatch({ type: 'deliverNotification', notification: sampleLaterNotification(t) }), SAMPLE_NOTIFICATION_DELAY_MS)
    return () => clearTimeout(timer)
  }, [sampleOpen, dispatch, t])
  const lastNote = ws?.notifications.at(-1)
  const notified = useRef(new Set<string>())
  useEffect(() => {
    if (!lastNote || notified.current.has(lastNote.id)) return
    notified.current.add(lastNote.id)
    void bridge.notify({ id: lastNote.id, title: t('notification.director'), body: lastNote.text })
  }, [lastNote, t])
  const [openedNotification, setOpenedNotification] = useState<string | null>(null)
  useEffect(
    () =>
      bridge.onNotificationOpen((id) => {
        setPage('project')
        setOpenedNotification(id)
      }),
    [],
  )

  const saveSettings = (next: AppSettings): void => void bridge.setSettings(next).then(setSettings)

  async function openSample(): Promise<void> {
    await bridge.closeProject()
    enterProject(sampleWorkspace(t))
  }

  async function newFromIdea(idea: string): Promise<void> {
    await bridge.closeProject()
    enterProject(newProjectWorkspace(idea, t))
  }

  function folderAction(run: () => Promise<ProjectOpenResult | null>): void {
    setProjectError(null)
    run().then(
      async (result) => {
        if (!result) return
        if ('problem' in result) setProjectError(result.problem)
        else enterProject(await folderWorkspace(result.root, t))
      },
      (error: unknown) => setProjectError(messageOf(error)),
    )
  }

  const problemText = (problem: ProjectProblem | string, path: (full: string) => string): string =>
    typeof problem === 'string' ? t('project.failed', { reason: problem }) : [t(`project.problem.${problem.code}`, { path: path(problem.path) }), problem.detail].filter(Boolean).join(' ')

  if (!ready || !settings) return <div className="app-root" />

  const inProject = page === 'project' && ws !== null && loadError === null
  const firstRun = !settings.setupDone
  return (
    <div className="app-root">
      <header className="topbar">
        {inProject ? (
          <button className="topbar-name" data-testid="topbar-name" title={t('projectSettings.title')} onClick={() => setProjectSettingsOpen(true)}>
            {t('topbar.projectName', { project: ws.project.title })}
          </button>
        ) : (
          <span className="topbar-name" data-testid="topbar-name">
            ForeLens
          </span>
        )}
        <div className="segmented topbar-pages">
          <button data-testid="page-home" className={page === 'home' ? 'on' : ''} onClick={() => setPage('home')}>
            {t('topbar.home')}
          </button>
          <button data-testid="page-project" className={page === 'project' ? 'on' : ''} disabled={!ws} onClick={() => setPage('project')}>
            {t('topbar.project')}
          </button>
        </div>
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
            <button data-testid="open-inspector" className={drawer === 'inspector' ? 'open' : ''} onClick={() => setDrawer(drawer === 'inspector' ? null : 'inspector')}>
              {t('inspector.title')}
            </button>
          </>
        )}
        <button data-testid="settings" onClick={() => setSettingsOpen(true)}>
          {t('settings.title')}
        </button>
      </header>
      {loadError ? (
        <div className="load-error" data-testid="load-error">
          <h1>{t('project.loadFailed')}</h1>
          <p>{typeof loadError === 'string' ? t('project.failed', { reason: loadError }) : t(`project.problem.${loadError.code}`, { path: loadError.path })}</p>
          {typeof loadError !== 'string' && loadError.detail && <pre>{loadError.detail}</pre>}
          <div className="row-actions">
            <button data-testid="back-home" onClick={() => setLoadError(null)}>
              {t('project.backHome')}
            </button>
            <button data-testid="project-new" onClick={() => folderAction(bridge.newProject)}>
              {t('project.new')}
            </button>
            <button data-testid="project-open" onClick={() => folderAction(bridge.openProject)}>
              {t('project.open')}
            </button>
          </div>
        </div>
      ) : inProject ? (
        <ProjectPage ws={ws} dispatch={dispatch} t={t} locale={locale} drawer={drawer} setDrawer={setDrawer} openedNotification={openedNotification} onNotificationHandled={() => setOpenedNotification(null)} />
      ) : (
        <Home t={t} ws={ws} onNew={(idea) => void newFromIdea(idea)} onOpenSample={() => void openSample()} onOpenCurrent={() => setPage('project')} onOpenFolder={() => folderAction(bridge.openProject)} onNewFolder={() => folderAction(bridge.newProject)} />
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
            if (sample) void openSample()
          }}
        />
      )}
      {projectSettingsOpen && ws && <ProjectSettingsDialog t={t} settings={ws.project.settings} onSave={(s) => dispatch({ type: 'projectSettings', settings: s })} onClose={() => setProjectSettingsOpen(false)} />}
    </div>
  )
}
