import { useEffect, useState, type JSX } from 'react'
import { bridge } from '../bridge.js'
import { LANGUAGE_NAMES, LOCALES, type Locale, type Translate } from '../i18n.js'
import type { AppSettings } from '../bridge.js'
import { Dialog } from './Dialog.js'

interface Props {
  t: Translate
  locale: Locale
  settings: AppSettings
  // The first time the app opens: "Before you start", with a way to look at the sample first.
  firstRun: boolean
  onChange(next: AppSettings): void
  onClose(): void
  onFinish(next: AppSettings, openSample: boolean): void
}

const WORKERS = ['claude', 'chatgpt', 'apiKey'] as const

// Who does the work, picked by the user; each card says whether that program is installed and signed in here.
export function WorkerCards({ t, worker, onPick }: { t: Translate; worker: AppSettings['worker']; onPick(w: (typeof WORKERS)[number]): void }): JSX.Element {
  // Whether Claude Code and Codex are installed and signed in here, shown on their cards.
  const [ready, setReady] = useState<Partial<Record<'claude' | 'chatgpt', { installed: boolean; loggedIn: boolean }>>>({})
  useEffect(() => {
    void Promise.all([bridge.agentStatus('claude'), bridge.agentStatus('codex')]).then(([claude, chatgpt]) => setReady({ claude, chatgpt }))
  }, [])
  const stateOf = (w: (typeof WORKERS)[number]): string => {
    if (w === 'apiKey') return t('setup.state.later')
    const s = ready[w]
    if (!s) return t('setup.state.checking')
    return t(!s.installed ? `setup.state.notInstalled.${w}` : !s.loggedIn ? `setup.state.notLoggedIn.${w}` : 'setup.state.ready')
  }
  // Only a program that is installed and signed in here can be picked.
  const usable = (w: (typeof WORKERS)[number]): boolean => w !== 'apiKey' && ready[w]?.installed === true && ready[w]?.loggedIn === true
  const checking = (w: (typeof WORKERS)[number]): boolean => w !== 'apiKey' && !ready[w]
  const label = (w: (typeof WORKERS)[number]): string => (usable(w) || checking(w) ? stateOf(w) : `${t('setup.state.unavailable')}${stateOf(w)}`)
  return (
    <div className="choice-cards">
      {WORKERS.map((w) => (
        <button key={w} data-testid={`worker-${w}`} className={`choice-card${worker === w ? ' on' : ''}`} disabled={!usable(w)} onClick={() => onPick(w)}>
          <b>{t(`setup.worker.${w}`)}</b>
          <span className="hint">{t(`setup.worker.${w}.hint`)}</span>
          <span className="hint" data-testid={`worker-state-${w}`}>{label(w)}</span>
        </button>
      ))}
    </div>
  )
}

export function SettingsDialog({ t, locale, settings, firstRun, onChange, onClose, onFinish }: Props): JSX.Element {
  const [worker, setWorker] = useState(settings.worker)
  const [projectsDir, setProjectsDir] = useState(settings.projectsDir)
  // What Save keeps; Cancel drops it. Language and appearance apply at once and are saved on their own.
  // A new gateway key typed here; the saved one stays encrypted in the main process and is never shown.
  const [key, setKey] = useState('')
  const [keySaved, setKeySaved] = useState(false)
  useEffect(() => {
    void bridge.hasGatewayKey().then(setKeySaved)
  }, [])
  const saveKey = (): void => {
    if (key.trim()) void bridge.setGatewayKey(key.trim())
  }
  const next = { ...settings, worker, projectsDir }
  const finish = (sample: boolean): void => {
    saveKey()
    onFinish(next, sample)
  }
  const footer = firstRun ? (
    <>
      <button data-testid="setup-sample" onClick={() => finish(true)}>
        {t('setup.sample')}
      </button>
      <button className="primary" data-testid="setup-start" onClick={() => finish(false)}>
        {t('setup.start')}
      </button>
    </>
  ) : (
    <>
      <button data-testid="settings-cancel" onClick={onClose}>{t('dialog.cancel')}</button>
      <button
        className="primary"
        data-testid="settings-save"
        onClick={() => {
          saveKey()
          onChange(next)
          onClose()
        }}
      >
        {t('dialog.save')}
      </button>
    </>
  )
  return (
    <Dialog title={firstRun ? t('setup.title') : t('settings.title')} testId="settings-panel" className="settings-dialog" onClose={firstRun ? undefined : onClose} footer={footer}>
      <section className="field">
        <h3>{t('setup.worker')}</h3>
        <WorkerCards t={t} worker={worker} onPick={setWorker} />
      </section>
      <label className="field">
        <h3>{t('setup.gatewayKey')}</h3>
        <input data-testid="gateway-key" type="password" value={key} placeholder={keySaved ? t('newProject.gatewayKey.saved') : ''} onChange={(e) => setKey(e.target.value)} />
        <span className="hint">{t('setup.gatewayKey.hint')}</span>
      </label>
      <section className="field">
        <h3>{t('setup.projectsDir')}</h3>
        <div className="row-actions">
          <code className="path" data-testid="projects-dir" title={projectsDir ?? ''}>
            {projectsDir}
          </code>
          <button data-testid="projects-dir-change" onClick={() => void bridge.pickProjectsDir().then((dir) => dir && setProjectsDir(dir))}>
            {t('setup.projectsDir.change')}
          </button>
        </div>
      </section>
      <label className="field">
        <h3>{t('settings.language')}</h3>
        <select data-testid="language-select" value={settings.language ?? locale} onChange={(e) => onChange({ ...settings, language: e.target.value as Locale })}>
          {LOCALES.map((l) => (
            <option key={l} value={l}>
              {LANGUAGE_NAMES[l]}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <h3>{t('settings.appearance')}</h3>
        <select data-testid="theme-select" value={settings.theme} onChange={(e) => onChange({ ...settings, theme: e.target.value as AppSettings['theme'] })}>
          <option value="system">{t('theme.system')}</option>
          <option value="light">{t('theme.light')}</option>
          <option value="dark">{t('theme.dark')}</option>
        </select>
      </label>
    </Dialog>
  )
}
