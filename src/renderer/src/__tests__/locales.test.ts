import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { IntlMessageFormat } from 'intl-messageformat'
import { describe, expect, it } from 'vitest'
import { EXPORT_PROBLEM_CODES } from '../../../shared/export-plan.js'
import { PROJECT_PROBLEM_CODES } from '../../../shared/project-problem.js'
import { LOCALES } from '../i18n.js'

const dir = join(import.meta.dirname, '../../../../locales')
const load = (code: string): Record<string, string> => JSON.parse(readFileSync(join(dir, `${code}.json`), 'utf8')) as Record<string, string>

function argumentNames(message: string): string[] {
  return [...message.matchAll(/\{\s*([a-zA-Z_][\w]*)\s*[,}]/g)].map((m) => m[1]!).sort()
}

describe('locale catalogs', () => {
  it('ship exactly the five supported languages', () => {
    expect(LOCALES).toEqual(['en', 'zh-CN', 'zh-TW', 'ja', 'ko'])
  })

  it.each(['zh-CN', 'zh-TW', 'ja', 'ko'])('%s has the same keys and placeholders as English', (code) => {
    const en = load('en')
    const other = load(code)
    expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort())
    for (const key of Object.keys(en)) expect(argumentNames(other[key]!), key).toEqual(argumentNames(en[key]!))
  })

  it.each(['en', 'zh-CN', 'zh-TW', 'ja', 'ko'])('every %s message is valid ICU', (code) => {
    for (const [key, message] of Object.entries(load(code))) expect(() => new IntlMessageFormat(message, code), key).not.toThrow()
  })

  it('has an English sentence for every project and export problem the window can show', () => {
    const en = load('en')
    for (const code of PROJECT_PROBLEM_CODES) expect(en, code).toHaveProperty([`project.problem.${code}`])
    for (const code of EXPORT_PROBLEM_CODES) expect(en, code).toHaveProperty([`export.problem.${code}`])
  })
})

