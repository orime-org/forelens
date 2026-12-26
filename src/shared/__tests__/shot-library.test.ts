import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import en from '../../../locales/en.json' with { type: 'json' }
import { SHOT_GROUPS, SHOT_LIBRARY } from '../shot-library.js'

it('gives every shot of the library a name, a line about it, a group and an example picture, and keeps no picture without a shot', () => {
  const pictures = join(import.meta.dirname, '../../renderer/src/assets/shots')
  const ids = SHOT_LIBRARY.map((s) => s.id)
  expect(new Set(ids).size).toBe(ids.length)
  for (const s of SHOT_LIBRARY) {
    expect(SHOT_GROUPS).toContain(s.group)
    expect(Object.keys(en)).toEqual(expect.arrayContaining([`shot.${s.id}`, `shot.${s.id}.about`]))
    expect(existsSync(join(pictures, `${s.id}.jpg`)), s.id).toBe(true)
  }
  expect(readdirSync(pictures).sort()).toEqual(ids.map((id) => `${id}.jpg`).sort())
})
