import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderTokensCss } from '../src/renderer/src/theme/design-tokens.ts'

const root = join(import.meta.dirname, '..')
writeFileSync(join(root, 'src/renderer/src/theme/tokens.css'), renderTokensCss(readFileSync(join(root, 'DESIGN.md'), 'utf8')))
