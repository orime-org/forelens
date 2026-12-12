import { useEffect, useMemo, useState, type JSX } from 'react'
import { playbackFrame } from '../../shared/timeline.js'
import type { SceneBundle } from '../../shared/scene-file.js'
import { bridge, type AppSettings } from './bridge.js'
import { createTranslator, pickLocale } from './i18n.js'
import { Settings } from './Settings.js'
import { Stage, type View } from './Stage.js'
import { Timeline } from './Timeline.js'

export function App(): JSX.Element {
  const [sample, setSample] = useState<SceneBundle | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [frame, setFrame] = useState(0)
  const [view, setView] = useState<View>('cut')
  // The frame playback started from; null while stopped.
  const [playFrom, setPlayFrom] = useState<number | null>(null)
  const playing = playFrom !== null
  const [settingsOpen, setSettingsOpen] = useState(false)

  useEffect(() => {
    void bridge.getSettings().then(setSettings)
    bridge.getScene().then(setSample, (e: unknown) => setLoadError(e instanceof Error ? e.message : String(e)))
  }, [])

  const locale = settings?.language ?? pickLocale(navigator.languages)
  const t = useMemo(() => createTranslator(locale), [locale])
  const seconds = useMemo(() => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }), [locale])
  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  useEffect(() => {
    if (playFrom === null || !sample) return
    const startedAtMs = performance.now()
    let id = requestAnimationFrame(function tick(now) {
      const p = playbackFrame({ fromFrame: playFrom, startedAtMs, nowMs: now, fps: sample.fps, lengthFrames: sample.scene.lengthFrames })
      setFrame(p.frame)
      if (p.ended) setPlayFrom(null)
      else id = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(id)
  }, [playFrom, sample])

  if (settings && loadError) {
    return (
      <div className="app load-error" data-testid="load-error">
        <h1>{t('project.loadFailed')}</h1>
        <pre>{loadError}</pre>
      </div>
    )
  }
  if (!settings || !sample) return <div className="app" />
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
          <button data-testid="settings" className={settingsOpen ? 'on' : ''} onClick={() => setSettingsOpen(!settingsOpen)}>
            {t('settings.title')}
          </button>
        </div>
        {settingsOpen && <Settings settings={settings} locale={locale} onChange={(next) => void bridge.setSettings(next).then(setSettings)} t={t} />}
        <Stage sample={sample} frame={frame} view={view} onSelect={setView} t={t} />
      </div>
      <Timeline
        sample={sample}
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
