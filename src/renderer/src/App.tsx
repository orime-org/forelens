import { useEffect, useMemo, useState, type JSX } from 'react'
import type { SceneBundle } from '../../shared/scene-file.js'
import { bridge, type AppSettings } from './bridge.js'
import { createTranslator, pickLocale } from './i18n.js'
import { exportVideo } from './engine/export-video.js'
import { audioClockFrame, durationsOf, loadSoundBuffers, startSounds, type SoundBuffers } from './engine/sound.js'
import type { ExportTarget } from '../../shared/export-plan.js'
import type { ProjectProblem } from '../../shared/project-problem.js'
import { Settings } from './Settings.js'
import { Stage, type View } from './Stage.js'
import { Timeline } from './Timeline.js'

// Scheduling margin between pressing play and the first sound, so every clip is queued before it is due.
const START_LEAD_SEC = 0.05

export function App(): JSX.Element {
  const [sample, setSample] = useState<SceneBundle | null>(null)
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
        const bundle = await bridge.getScene()
        const ctx = new AudioContext({ latencyHint: 'interactive' })
        const buffers = await loadSoundBuffers(ctx, bundle.sounds, bridge.getAudio)
        setAudio({ ctx, buffers })
        setSample(bundle)
      })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : String(e)))
  }, [])

  const locale = settings?.language ?? pickLocale(navigator.languages)
  const t = useMemo(() => createTranslator(locale), [locale])
  const seconds = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale])
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  useEffect(() => {
    if (playFrom === null || !sample || !audio) return
    const { ctx, buffers } = audio
    void ctx.resume()
    const startTime = ctx.currentTime + START_LEAD_SEC
    const stopSounds = startSounds(ctx, ctx.destination, sample.sounds, buffers, sample.fps, playFrom, startTime)
    let id = requestAnimationFrame(function tick() {
      const p = audioClockFrame(ctx, startTime, playFrom, sample.fps, sample.scene.lengthFrames)
      setFrame(p.frame)
      if (p.ended) setPlayFrom(null)
      else id = requestAnimationFrame(tick)
    })
    return () => {
      cancelAnimationFrame(id)
      stopSounds()
    }
  }, [playFrom, sample, audio])

  function switchProject(open: () => Promise<ProjectProblem | null>): void {
    setProjectError(null)
    open().then(setProjectError, (error: unknown) => setProjectError(error instanceof Error ? error.message : String(error)))
  }

  async function runExport(target: ExportTarget): Promise<void> {
    if (!sample) return
    setExportOpen(false)
    setExportResult(null)
    setExporting(0)
    try {
      const bytes = await exportVideo(sample, target, audio!.buffers, setExporting)
      setExportResult({ file: await bridge.saveExport(target, bytes) })
    } catch (error) {
      setExportResult({ error: error instanceof Error ? error.message : String(error) })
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
  const describe = (problem: ProjectProblem | string): string =>
    typeof problem === 'string' ? t('project.failed', { reason: problem }) : t(`project.problem.${problem.code}`, { path: problem.path })
  const projectErrorLine = projectError && (
    <div className="export-result" data-testid="project-error">
      {describe(projectError)}
    </div>
  )

  if (settings && loadError) {
    return (
      <div className="app load-error" data-testid="load-error">
        <h1>{t('project.loadFailed')}</h1>
        <p>{describe(loadError)}</p>
        {typeof loadError !== 'string' && loadError.detail && <pre>{loadError.detail}</pre>}
        <div className="vbar">{projectButtons}</div>
        {projectErrorLine}
      </div>
    )
  }
  if (!settings || !sample || !audio) return <div className="app" />
  return (
    <div className="app">
      <div className="vwrap">
        <div className="vbar">
          <button className={view === 'cut' ? 'on' : ''} onClick={() => setView('cut')}>
            {t('viewer.cut')}
          </button>
          {sample.cameras.map((c) => (
            <button key={c.id} className={view === c.id ? 'on' : ''} onClick={() => setView(c.id)}>
              {c.id}
            </button>
          ))}
          <span className="sp" />
          {projectButtons}
          <button data-testid="export" disabled={exporting !== null} className={exportOpen ? 'on' : ''} onClick={() => setExportOpen(!exportOpen)}>
            {exporting === null ? t('toolbar.export') : t('export.running', { percent: Math.floor(exporting * 100) })}
          </button>
          <button data-testid="settings" className={settingsOpen ? 'on' : ''} onClick={() => setSettingsOpen(!settingsOpen)}>
            {t('settings.title')}
          </button>
        </div>
        {exportOpen && (
          <div className="export-menu">
            <button data-testid="export-cut" onClick={() => void runExport({ kind: 'cut' })}>
              {t('export.whiteModel')}
            </button>
            {sample.cameras.map((c) => (
              <button key={c.id} data-testid={`export-${c.id}`} onClick={() => void runExport({ kind: 'camera', cameraId: c.id })}>
                {t('export.eachCamera')} · {c.id}
              </button>
            ))}
          </div>
        )}
        {exportResult && (
          <div className="export-result" data-testid="export-result" title={'file' in exportResult ? exportResult.file : undefined}>
            {'file' in exportResult ? t('export.done', { file: exportResult.file.split(/[\\/]/).pop() ?? '' }) : t('export.failed', { reason: exportResult.error })}
          </div>
        )}
        {projectErrorLine}
        {settingsOpen && <Settings settings={settings} locale={locale} onChange={(next) => void bridge.setSettings(next).then(setSettings)} t={t} />}
        <Stage sample={sample} frame={frame} view={view} onSelect={setView} t={t} />
      </div>
      <Timeline
        sample={sample}
        soundDurations={durationsOf(audio.buffers)}
        frame={frame}
        playing={playing}
        onFrame={(f) => {
          setPlayFrom(null)
          setFrame(f)
        }}
        onTogglePlay={() => setPlayFrom(playing ? null : frame >= sample.scene.lengthFrames - 1 ? 0 : frame)}
        t={t}
        formatSeconds={(s) => seconds.format(s)}
      />
    </div>
  )
}
