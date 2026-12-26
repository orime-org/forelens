import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import en from '../../../locales/en.json' with { type: 'json' }
import { COSTUME_GROUPS, COSTUMES } from '../costumes.js'

it('gives every costume names, a group and both its pictures, and keeps no picture without a costume', () => {
  const ids = COSTUMES.map((c) => c.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(new Set(COSTUMES.map((c) => c.group))).toEqual(new Set(COSTUME_GROUPS))
  expect(Object.keys(en)).toEqual(expect.arrayContaining([...COSTUME_GROUPS.map((g) => `costume.group.${g}`), ...COSTUMES.flatMap((c) => [`costume.${c.id}`, `costume.kind.${c.kind}`])]))
  for (const size of ['sheet', 'small']) expect(readdirSync(join(import.meta.dirname, '../../renderer/src/assets/costumes', size)).sort()).toEqual(ids.map((id) => `${id}.webp`).sort())
})
