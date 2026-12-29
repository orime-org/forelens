import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, test } from 'vitest'
import { sameHere } from '../own-records.js'

const root = realpathSync(mkdtempSync(join(tmpdir(), 'same-here-')))
afterAll(() => rmSync(root, { recursive: true }))
mkdirSync(join(root, 'pages'))
writeFileSync(join(root, 'pages/check.html'), '')
writeFileSync(join(root, 'notes.md'), '')

test('a link written before the project was moved opens the file where it is now', () => {
  expect(sameHere(root, '/Users/mei/Films/old name/pages/check.html')).toBe(join(root, 'pages/check.html'))
  expect(sameHere(root, '/Users/mei/Films/old name/pages/other.html')).toBeNull()
  // A file somewhere else that only has the same name is not this one.
  expect(sameHere(root, '/etc/notes.md')).toBeNull()
  expect(sameHere(join(root, 'pages'), '/x/y/../../../notes.md/../notes.md')).toBeNull()
  expect(sameHere(join(root, 'pages'), '/x/a/../../../../pages/../../notes.md')).toBeNull()
})
