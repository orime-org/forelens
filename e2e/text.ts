import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { translatorOf } from '../src/renderer/src/translate.js'

// The interface language the cases run in, and its words as the window shows them (the interface and the sample
// film's content), so a case finds and checks text as the user reads it.
export const LANG = 'zh-CN'
const catalog = (file: string): Record<string, string> =>
  JSON.parse(readFileSync(join(import.meta.dirname, '..', 'locales', file), 'utf8')) as Record<string, string>
export const t = translatorOf({ ...catalog(`${LANG}.json`), ...catalog(`sample/${LANG}.json`) }, LANG)
