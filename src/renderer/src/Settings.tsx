import type { JSX } from 'react'
import { THIRD_PARTY } from '../../shared/third-party.js'
import { LANGUAGE_NAMES, LOCALES, type Locale, type Translate } from './i18n.js'
import type { AppSettings } from './bridge.js'

interface Props {
  settings: AppSettings
  locale: Locale
  onChange(next: AppSettings): void
  t: Translate
}

export function Settings({ settings, locale, onChange, t }: Props): JSX.Element {
  return (
    <div className="settings-panel" data-testid="settings-panel">
      <label>
        {t('settings.language')}
        <select data-testid="language-select" value={settings.language ?? locale} onChange={(e) => onChange({ ...settings, language: e.target.value as Locale })}>
          {LOCALES.map((l) => (
            <option key={l} value={l}>
              {LANGUAGE_NAMES[l]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('settings.appearance')}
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
    </div>
  )
}
