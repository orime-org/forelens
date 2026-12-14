import { useState, type JSX } from 'react'
import { bridge } from '../bridge.js'
import { THIRD_PARTY } from '../../../shared/third-party.js'
import { LANGUAGE_NAMES, LOCALES, type Locale, type Translate } from '../i18n.js'
import type { AppSettings } from '../bridge.js'
import { Dialog } from './Dialog.js'

interface Props {
  t: Translate
  locale: Locale
  settings: AppSettings
  // The first time the app opens: "Before you start", with a way to look at the sample first.
  firstRun: boolean
  // Kept by the window until the gateway is wired up (design 6.4, temporary until #15 stores it encrypted).
  gatewayKey: string
  onGatewayKey(key: string): void
  onChange(next: AppSettings): void
  onClose(): void
  onFinish(next: AppSettings, openSample: boolean): void
}

const WORKERS = ['claude', 'chatgpt', 'apiKey'] as const

export function SettingsDialog({ t, locale, settings, firstRun, gatewayKey, onGatewayKey, onChange, onClose, onFinish }: Props): JSX.Element {
  const [worker, setWorker] = useState(settings.worker)
  const [projectsDir, setProjectsDir] = useState(settings.projectsDir)
  // What Save keeps; Cancel drops it. Language and appearance apply at once and are saved on their own.
  const [key, setKey] = useState(gatewayKey)
  const next = { ...settings, worker, projectsDir }
  const keep = (): void => {
    onGatewayKey(key)
    onChange(next)
  }
  const footer = firstRun ? (
    <>
      <button
        data-testid="setup-sample"
        onClick={() => {
          onGatewayKey(key)
          onFinish(next, true)
        }}
      >
        {t('setup.sample')}
      </button>
      <button
        className="primary"
        data-testid="setup-start"
        onClick={() => {
          onGatewayKey(key)
          onFinish(next, false)
        }}
      >
        {t('setup.start')}
      </button>
    </>
  ) : (
    <>
      <button onClick={onClose}>{t('dialog.cancel')}</button>
      <button
        className="primary"
        data-testid="settings-save"
        onClick={() => {
          keep()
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
        <div className="choice-cards">
          {WORKERS.map((w) => (
            <button key={w} data-testid={`worker-${w}`} className={`choice-card${worker === w ? ' on' : ''}`} onClick={() => setWorker(w)}>
              <b>{t(`setup.worker.${w}`)}</b>
              <span className="hint">{t(`setup.worker.${w}.hint`)}</span>
            </button>
          ))}
        </div>
      </section>
      <label className="field">
        <h3>{t('setup.gatewayKey')}</h3>
        <input data-testid="gateway-key" type="password" value={key} onChange={(e) => setKey(e.target.value)} />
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
      <section className="about">
        <h3>{t('settings.about')}</h3>
        <p>{t('about.credits', { author: 'Sam Wasserman', site: 'wassermanproductions.com' })}</p>
        <h4>{t('about.thirdParty')}</h4>
        <ul className="third-party" data-testid="third-party">
          {THIRD_PARTY.map((p) => (
            <li key={p.name}>
              {p.name} · {p.license}
            </li>
          ))}
        </ul>
      </section>
    </Dialog>
  )
}
