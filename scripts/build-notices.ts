// Writes THIRD-PARTY-NOTICES: the licence text of every package listed in src/shared/third-party.ts, taken from the
// package, or from third-party/<name> for one that ships none.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { THIRD_PARTY } from '../src/shared/third-party.ts'

const root = join(import.meta.dirname, '..')
const sections = THIRD_PARTY.map(({ name, license, source }) => {
  const kept = join(root, 'third-party', name)
  if (existsSync(kept)) return `${name} (${license})\nSource: ${source}\n\n${readdirSync(kept).sort().map((f) => `${f}\n\n${readFileSync(join(kept, f), 'utf8').trim()}`).join('\n\n')}\n`
  const dir = join(root, 'node_modules', name)
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f))
  if (!file) throw new Error(`${name} ships no licence file`)
  return `${name} (${license})\nSource: ${source}\n\n${readFileSync(join(dir, file), 'utf8').trim()}\n`
})
writeFileSync(join(root, 'THIRD-PARTY-NOTICES'), `ForeLens includes the following third-party software.\n\n${sections.join('\n' + '-'.repeat(72) + '\n\n')}`)
