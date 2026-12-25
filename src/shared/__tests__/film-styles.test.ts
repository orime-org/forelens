import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import en from '../../../locales/en.json' with { type: 'json' }
import { FILM_STYLES, STYLE_GROUPS } from '../film-styles.js'

it('gives every built-in style a name, a line about it, a group and an example picture, and keeps no picture without a style', () => {
  const pictures = join(import.meta.dirname, '../../renderer/src/assets/styles')
  const ids = FILM_STYLES.map((s) => s.id)
  expect(new Set(ids).size).toBe(ids.length)
  for (const s of FILM_STYLES) {
    expect(STYLE_GROUPS).toContain(s.group)
    expect(Object.keys(en)).toEqual(expect.arrayContaining([`style.${s.id}`, `style.${s.id}.about`]))
    expect(existsSync(join(pictures, `${s.id}.jpg`)), s.id).toBe(true)
  }
  expect(readdirSync(pictures).sort()).toEqual(ids.map((id) => `${id}.jpg`).sort())
})
