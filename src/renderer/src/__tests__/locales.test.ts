import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { IntlMessageFormat } from 'intl-messageformat'
import { describe, expect, it } from 'vitest'
import { EXPORT_PROBLEM_CODES } from '../../../shared/export-plan.js'
import { PROJECT_PROBLEM_CODES } from '../../../shared/project-problem.js'
import { createTranslator, LOCALES } from '../i18n.js'
import { sampleWorkspace } from '../sample/project.js'
import { ASSET_STEPS, GENERATION_STATUSES, STALE_REASONS, TASK_STATUSES, TEMPLATES } from '../../../shared/workspace/records.js'
import { readdirSync, statSync } from 'node:fs'

// Every .ts and .tsx file under a folder, tests left out.
function sourceFiles(root: string): string[] {
  return readdirSync(root).flatMap((name) => {
    const path = join(root, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sourceFiles(path)
    return /\.tsx?$/.test(name) ? [path] : []
  })
}

const dir = join(import.meta.dirname, '../../../../locales')
const load = (code: string): Record<string, string> => JSON.parse(readFileSync(join(dir, `${code}.json`), 'utf8')) as Record<string, string>
const CATALOG_SETS = [
  { name: 'interface', path: (code: string) => code },
  { name: 'sample film', path: (code: string) => `sample/${code}` },
]

function argumentNames(message: string): string[] {
  return [...message.matchAll(/\{\s*([a-zA-Z_][\w]*)\s*[,}]/g)].map((m) => m[1]!).sort()
}

describe('locale catalogs', () => {
  it('ship exactly the five supported languages', () => {
    expect(LOCALES).toEqual(['en', 'zh-CN', 'zh-TW', 'ja', 'ko'])
  })

  for (const set of CATALOG_SETS) {
    it.each(['zh-CN', 'zh-TW', 'ja', 'ko'])(`%s has the same ${set.name} keys and placeholders as English`, (code) => {
      const en = load(set.path('en'))
      const other = load(set.path(code))
      expect(Object.keys(other).sort()).toEqual(Object.keys(en).sort())
      for (const key of Object.keys(en)) expect(argumentNames(other[key]!), key).toEqual(argumentNames(en[key]!))
    })

    it.each(['en', 'zh-CN', 'zh-TW', 'ja', 'ko'])(`every %s ${set.name} message is valid ICU`, (code) => {
      for (const [key, message] of Object.entries(load(set.path(code)))) expect(() => new IntlMessageFormat(message, code), key).not.toThrow()
    })
  }

  it('keeps sample content apart from interface text', () => {
    expect(Object.keys(load('en')).filter((k) => k.startsWith('sample.'))).toEqual([])
    expect(Object.keys(load('sample/en')).filter((k) => !k.startsWith('sample.'))).toEqual([])
  })

  it('has every message key the renderer names literally', () => {
    const known = { ...load('en'), ...load('sample/en') }
    const missing = sourceFiles(join(import.meta.dirname, '..'))
      .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\b(?:t|text)\(\s*'([a-zA-Z][\w.]*)'/g)].map((m) => m[1]!))
      .filter((key) => !(key in known))
    expect([...new Set(missing)]).toEqual([])
  })

  it.each(['en', 'zh-CN', 'zh-TW', 'ja', 'ko'] as const)('builds the whole sample film in %s', (code) => {
    expect(() => sampleWorkspace(createTranslator(code))).not.toThrow()
  })

  it('has a message for every value the renderer turns into a key', () => {
    const en = load('en')
    for (const tpl of TEMPLATES) {
      expect(en, tpl).toHaveProperty([`template.${tpl}`])
      expect(en, tpl).toHaveProperty([`templateDescription.${tpl}`])
    }
    for (const status of TASK_STATUSES) expect(en, status).toHaveProperty([`task.status.${status}`])
    for (const status of GENERATION_STATUSES) expect(en, status).toHaveProperty([`generation.status.${status}`])
    for (const reason of STALE_REASONS) expect(en, reason).toHaveProperty([`generation.stale.${reason}`])
    for (const step of ASSET_STEPS) expect(en, step).toHaveProperty([`asset.step.${step}`])
  })

  it('has an English sentence for every project and export problem the window can show', () => {
    const en = load('en')
    for (const code of PROJECT_PROBLEM_CODES) expect(en, code).toHaveProperty([`project.problem.${code}`])
    for (const code of EXPORT_PROBLEM_CODES) expect(en, code).toHaveProperty([`export.problem.${code}`])
  })
})
