import { IntlMessageFormat, type PrimitiveType } from 'intl-messageformat'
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

export type Translate = (key: string, values?: Record<string, PrimitiveType>) => string

export function createTranslator(locale: Locale): Translate {
  const catalog = CATALOGS[locale]
  return (key, values) => {
    const message = catalog[key]
    if (message === undefined) throw new Error(`missing message ${key} in ${locale}`)
    return new IntlMessageFormat(message, locale).format(values) as string
  }
}
