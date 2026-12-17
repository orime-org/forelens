import { translatorOf, type Translate } from './translate.js'
import en from '../../../locales/en.json'
import ja from '../../../locales/ja.json'
import ko from '../../../locales/ko.json'
import zhCN from '../../../locales/zh-CN.json'
import zhTW from '../../../locales/zh-TW.json'
import sampleEn from '../../../locales/sample/en.json'
import sampleJa from '../../../locales/sample/ja.json'
import sampleKo from '../../../locales/sample/ko.json'
import sampleZhCN from '../../../locales/sample/zh-CN.json'
import sampleZhTW from '../../../locales/sample/zh-TW.json'

import { LOCALES, pickLocale, type Locale } from '../../shared/locales.js'

export { LOCALES, pickLocale, type Locale }

// Shown in their own script so a user who cannot read the current language still finds theirs.
export const LANGUAGE_NAMES: Record<Locale, string> = { en: 'English', 'zh-CN': '简体中文', 'zh-TW': '繁體中文', ja: '日本語', ko: '한국어' }

// The interface text, and the sample film's content in the same language (keys under sample.).
const CATALOGS: Record<Locale, Record<string, string>> = {
  en: { ...en, ...sampleEn },
  'zh-CN': { ...zhCN, ...sampleZhCN },
  'zh-TW': { ...zhTW, ...sampleZhTW },
  ja: { ...ja, ...sampleJa },
  ko: { ...ko, ...sampleKo },
}

export type { Translate }

export function createTranslator(locale: Locale): Translate {
  return translatorOf(CATALOGS[locale], locale)
}

/** A scene's name in lists and headings: its number, then its title unless the title only repeats the number. */
export function sceneLabel(t: Translate, index: number, title: string): string {
  const numbered = t('scene.numbered', { n: index + 1 })
  const named = title.trim()
  return named === '' || named === numbered ? numbered : t('scene.chip', { n: index + 1, title: named })
}
