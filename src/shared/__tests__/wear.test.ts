import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import en from '../../../locales/en.json' with { type: 'json' }
import { WEAR, type WearShelf } from '../wear.js'

it.each([
  ['costume', ['costumes/sheet', 'costumes/small'], '.webp'],
  ['hair', ['hairstyles'], '.jpg'],
] satisfies [WearShelf, string[], string][])(
  'gives every %s names, a group and its pictures, and keeps no picture of anything else',
  (shelf, folders, ending) => {
    const { groups, all } = WEAR[shelf]
    const ids = all.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(all.map((c) => c.group))).toEqual(new Set(groups))
    expect(Object.keys(en)).toEqual(
      expect.arrayContaining([
        ...groups.map((g) => `${shelf}.group.${g}`),
        ...all.flatMap((c) => [`${shelf}.${c.id}`, ...(c.kind ? [`${shelf}.kind.${c.kind}`] : [])]),
      ]),
    )
    for (const folder of folders)
      expect(readdirSync(join(import.meta.dirname, '../../renderer/src/assets', folder)).sort()).toEqual(ids.map((id) => id + ending).sort())
  },
)
