// Writes THIRD-PARTY-NOTICES: the licence text of every package listed in src/shared/third-party.ts.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PROGRAMS, THIRD_PARTY } from '../src/shared/third-party.ts'
import { DRIVER_DIR, fetchDriver } from './fetch-driver.ts'

const root = join(import.meta.dirname, '..')
const sections = THIRD_PARTY.map(({ name, license, source }) => {
  const dir = join(root, 'node_modules', name)
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f))
  if (!file) throw new Error(`${name} ships no licence file`)
  return `${name} (${license})\nSource: ${source}\n\n${readFileSync(join(dir, file), 'utf8').trim()}\n`
})
await fetchDriver()
for (const { name, license, source } of PROGRAMS) {
  const texts = ['LICENSE', 'THIRD_PARTY_NOTICES.md'].map((f) => readFileSync(join(DRIVER_DIR, f), 'utf8').trim())
  sections.push(`${name} (${license})\nSource: ${source}\n\n${texts.join('\n\n')}\n`)
}
writeFileSync(join(root, 'THIRD-PARTY-NOTICES'), `ForeLens includes the following third-party software.\n\n${sections.join('\n' + '-'.repeat(72) + '\n\n')}`)
