import { useEffect, useMemo, useState, type JSX } from 'react'
import type { SceneBundle } from '../../shared/scene-file.js'
import { bridge, type AppSettings } from './bridge.js'
import { createTranslator, pickLocale } from './i18n.js'
import { ExportProblem, exportVideo } from './engine/export-video.js'
import { durationsOf, loadSoundBuffers, startPlayback, type SoundBuffers } from './engine/sound.js'
import type { ExportTarget } from '../../shared/export-plan.js'
import type { ProjectProblem } from '../../shared/project-problem.js'
import { Settings } from './Settings.js'
import { Stage, type View } from './Stage.js'
import { Timeline } from './Timeline.js'

// The last part of a path, which names the file or folder.
const fileName = (path: string): string => path.split(/[\\/]/).pop() ?? path

// An error from the main process without the wrapper Electron adds around it.
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export function App(): JSX.Element {
  const [bundle, setBundle] = useState<SceneBundle | null>(null)
  // Why the project did not open: a known problem, or an unexpected error's message.
  const [loadError, setLoadError] = useState<ProjectProblem | string | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [audio, setAudio] = useState<{ ctx: AudioContext; buffers: SoundBuffers } | null>(null)
  const [frame, setFrame] = useState(0)
  const [view, setView] = useState<View>('cut')
  // The frame playback started from; null while stopped.
  const [playFrom, setPlayFrom] = useState<number | null>(null)
  const playing = playFrom !== null
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  // Export progress 0-1 while running; the saved file or the failure afterwards.
  const [exporting, setExporting] = useState<number | null>(null)
  const [projectError, setProjectError] = useState<ProjectProblem | string | null>(null)
  const [exportResult, setExportResult] = useState<{ file: string } | { error: string } | null>(null)

  useEffect(() => {
    void bridge.getSettings().then(setSettings)
    bridge
      .getProblem()
      .then(async (problem) => {
        if (problem) return setLoadError(problem)
        const loaded = await bridge.getScene()
        const ctx = new AudioContext({ latencyHint: 'interactive' })
        const buffers = await loadSoundBuffers(ctx, loaded.sounds, bridge.getAudio)
        setAudio({ ctx, buffers })
        setBundle(loaded)
      })
      .catch((e: unknown) => setLoadError(messageOf(e)))
  }, [])

  const locale = settings?.language ?? pickLocale(navigator.languages)
  const t = useMemo(() => createTranslator(locale), [locale])
  const seconds = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale])
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  useEffect(() => {
    if (playFrom === null || !bundle || !audio) return
    const { ctx, buffers } = audio
    void ctx.resume()
    return startPlayback(ctx, bundle, buffers, playFrom, (p) => {
      setFrame(p.frame)
      if (p.ended) setPlayFrom(null)
    })
  }, [playFrom, bundle, audio])

  function switchProject(open: () => Promise<ProjectProblem | null>): void {
    setProjectError(null)
    open().then(setProjectError, (error: unknown) => setProjectError(messageOf(error)))
  }

  async function runExport(target: ExportTarget): Promise<void> {
    if (!bundle) return
    setExportOpen(false)
    setExportResult(null)
    setExporting(0)
    try {
      const bytes = await exportVideo(bundle, target, audio!.buffers, setExporting)
      setExportResult({ file: await bridge.saveExport(target, bytes) })
    } catch (error) {
      setExportResult({ error: error instanceof ExportProblem ? t(`export.problem.${error.code}`) : messageOf(error) })
    } finally {
      setExporting(null)
    }
  }

  // Switching projects reloads the window, so it waits for a running export.
  const projectButtons = (
    <>
      <button data-testid="project-new" disabled={exporting !== null} onClick={() => switchProject(bridge.newProject)}>
        {t('project.new')}
      </button>
      <button data-testid="project-open" disabled={exporting !== null} onClick={() => switchProject(bridge.openProject)}>
        {t('project.open')}
      </button>
    </>
  )
  // Why a project did not open, on the load error page.
  const problemView = (problem: ProjectProblem | string): JSX.Element =>
    typeof problem === 'string' ? (
      <p>{t('project.failed', { reason: problem })}</p>
    ) : (
      <>
        <p>{t(`project.problem.${problem.code}`, { path: problem.path })}</p>
        {problem.detail && <pre>{problem.detail}</pre>}
      </>
    )
  // The same reason as one status line: the folder by name, the full path and any detail on hover.
  const problemLine = (problem: ProjectProblem | string, path: (full: string) => string): string =>
    typeof problem === 'string'
      ? t('project.failed', { reason: problem })
      : [t(`project.problem.${problem.code}`, { path: path(problem.path) }), problem.detail].filter(Boolean).join(' ')
  const projectErrorLine = projectError && (
    <span className="status status-error" data-testid="project-error" title={problemLine(projectError, (full) => full)}>
      {problemLine(projectError, fileName)}
    </span>
  )

  if (settings && loadError) {
    return (
      <div className="app load-error" data-testid="load-error">
        <h1>{t('project.loadFailed')}</h1>
        {problemView(loadError)}
        <div className="vbar">{projectButtons}</div>
        {projectErrorLine}
      </div>
    )
  }
  if (!settings || !bundle || !audio) return <div className="app" />
  return (
    <div className="app">
      <div className="vwrap">
        <div className="vbar">
          <div className="segmented">
            <button className={view === 'cut' ? 'on' : ''} onClick={() => setView('cut')}>
              {t('viewer.cut')}
            </button>
            {bundle.cameras.map((c) => (
              <button key={c.id} className={view === c.id ? 'on' : ''} onClick={() => setView(c.id)}>
                {c.id}
              </button>
            ))}
          </div>
          <div className="sp">
            {exportResult &&
              ('file' in exportResult ? (
                <span className="status status-success" data-testid="export-result" title={exportResult.file}>
                  {t('export.done', { file: fileName(exportResult.file) })}
                </span>
              ) : (
                <span className="status status-error" data-testid="export-result" title={t('export.failed', { reason: exportResult.error })}>
                  {t('export.failed', { reason: exportResult.error })}
                </span>
              ))}
            {projectErrorLine}
          </div>
          {projectButtons}
          <div className="anchor">
            <button data-testid="export" disabled={exporting !== null} className={exportOpen ? 'open' : ''} onClick={() => setExportOpen(!exportOpen)}>
              {exporting === null ? t('toolbar.export') : t('export.running', { percent: Math.floor(exporting * 100) })}
            </button>
            {exportOpen && (
              <div className="export-menu">
                <button data-testid="export-cut" onClick={() => void runExport({ kind: 'cut' })}>
                  {t('export.whiteModel')}
                </button>
                <div className="menu-caption">{t('export.eachCamera')}</div>
                {bundle.cameras.map((c) => (
                  <button key={c.id} data-testid={`export-${c.id}`} onClick={() => void runExport({ kind: 'camera', cameraId: c.id })}>
                    {c.id}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="anchor">
            <button data-testid="settings" className={settingsOpen ? 'open' : ''} onClick={() => setSettingsOpen(!settingsOpen)}>
              {t('settings.title')}
            </button>
            {settingsOpen && <Settings settings={settings} locale={locale} onChange={(next) => void bridge.setSettings(next).then(setSettings)} t={t} />}
          </div>
        </div>
        <Stage bundle={bundle} frame={frame} view={view} onSelect={setView} t={t} />
      </div>
      <Timeline
        bundle={bundle}
        soundDurations={durationsOf(audio.buffers)}
        frame={frame}
        playing={playing}
        onFrame={(f) => {
          setPlayFrom(null)
          setFrame(f)
        }}
        onTogglePlay={() => setPlayFrom(playing ? null : frame >= bundle.scene.lengthFrames - 1 ? 0 : frame)}
        t={t}
        formatSeconds={(s) => seconds.format(s)}
      />
    </div>
  )
}
