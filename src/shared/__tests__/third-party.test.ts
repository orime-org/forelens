import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COPIED, PROGRAMS, THIRD_PARTY } from '../third-party.js'

const root = join(import.meta.dirname, '../../..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> }

describe('third-party notices', () => {
  it('lists every package shipped inside the app, Electron included', () => {
    expect(THIRD_PARTY.map((p) => p.name).sort()).toEqual([...Object.keys(pkg.dependencies), 'electron'].sort())
  })

  it('gives each package the licence its own package.json declares', () => {
    for (const p of THIRD_PARTY) {
      const own = JSON.parse(readFileSync(join(root, 'node_modules', p.name, 'package.json'), 'utf8')) as { license: string }
      expect(p.license, p.name).toBe(own.license)
    }
  })

  it('credits the author of copied code as its notice asks', () => {
    const notice = readFileSync(join(root, 'NOTICE'), 'utf8')
    for (const p of COPIED) expect(notice, p.name).toContain(p.author)
  })

  it('ships the full licence text of each package in THIRD-PARTY-NOTICES', () => {
    const notices = readFileSync(join(root, 'THIRD-PARTY-NOTICES'), 'utf8')
    for (const p of [...THIRD_PARTY, ...PROGRAMS]) expect(notices, p.name).toContain(`${p.name} (${p.license})`)
  })
})
