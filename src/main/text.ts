import { app } from 'electron'
import en from '../../locales/en.json'
import ja from '../../locales/ja.json'
import ko from '../../locales/ko.json'
import zhCN from '../../locales/zh-CN.json'
import zhTW from '../../locales/zh-TW.json'
import { pickLocale, type Locale } from '../shared/locales.js'

const CATALOGS: Record<Locale, Record<string, string>> = { en, 'zh-CN': zhCN, 'zh-TW': zhTW, ja, ko }

// Text the main process shows itself (the menu bar, system dialogs) in the interface language.
export function textFor(language: Locale | null): (key: string) => string {
  const catalog = CATALOGS[language ?? pickLocale([app.getLocale(), ...app.getPreferredSystemLanguages()])]
  return (key) => catalog[key] ?? key
}
