import { useEffect, useState, type JSX } from 'react'
import { bridge } from '../bridge.js'
import { LANGUAGE_NAMES, LOCALES, type Locale, type Translate } from '../i18n.js'
import type { AppSettings } from '../bridge.js'
import { Dialog } from './Dialog.js'
import { WorkerPicker } from './WorkerPicker.js'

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
        <WorkerPicker t={t} worker={worker} onPick={setWorker} />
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
