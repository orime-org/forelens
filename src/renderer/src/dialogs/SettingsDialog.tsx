import { useState, type JSX } from 'react'
import { bridge } from '../bridge.js'
import { LANGUAGE_NAMES, LOCALES, type Locale, type Translate } from '../i18n.js'
import type { AppSettings } from '../bridge.js'
import { Dialog } from './Dialog.js'
import { GatewayKeyField } from './GatewayKeyField.js'
import { OutsideToolsSection } from './OutsideToolsSection.js'
import { FilesSection, SoftwareSection } from './AllowedSections.js'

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

// What holds for the whole app. What belongs to one project (its folder, its agent) is in the project settings.
export function SettingsDialog({ t, locale, settings, firstRun, onChange, onClose, onFinish }: Props): JSX.Element {
  // Save keeps the key and Cancel drops it. Language and appearance apply at once and are saved on their own.
  const [key, setKey] = useState('')
  const saveKey = (): void => {
    if (key.trim()) void bridge.setGatewayKey(key.trim())
  }
  const finish = (sample: boolean): void => {
    saveKey()
    onFinish(settings, sample)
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
      <button data-testid="settings-cancel" onClick={onClose}>
        {t('dialog.cancel')}
      </button>
      <button
        className="primary"
        data-testid="settings-save"
        onClick={() => {
          saveKey()
          onClose()
        }}
      >
        {t('dialog.save')}
      </button>
    </>
  )
  return (
    <Dialog
      title={firstRun ? t('setup.title') : t('settings.title')}
      testId="settings-panel"
      className="settings-dialog"
      onClose={firstRun ? undefined : onClose}
      footer={footer}
    >
      <GatewayKeyField t={t} value={key} onChange={setKey} hint={t('setup.gatewayKey.hint')} />
      <label className="field">
        <h3>{t('settings.language')}</h3>
        <select
          data-testid="language-select"
          value={settings.language ?? locale}
          onChange={(e) => onChange({ ...settings, language: e.target.value as Locale })}
        >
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
      {!firstRun && <OutsideToolsSection t={t} root={null} />}
      {!firstRun && <SoftwareSection t={t} />}
      {!firstRun && <FilesSection t={t} />}
    </Dialog>
  )
}
