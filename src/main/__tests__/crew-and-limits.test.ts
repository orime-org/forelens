import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { CrewMember } from '../../shared/workspace/records.js'
import { codexPaths } from '../agent-limits.js'
import { changeCrew, CrewChangeSchema } from '../agent-tools.js'

const crew: CrewMember[] = [
  { id: 'director', name: 'Director', template: 'director', description: '', addedBy: 'default' },
  { id: 'filming', name: 'Filming', template: 'filming', description: '', addedBy: 'default' },
  { id: 'mei', name: 'Mei', template: 'actor', description: '', boundEntityId: 'Mei', addedBy: 'director' },
]
const change = (raw: object): ReturnType<typeof changeCrew> => changeCrew(crew, CrewChangeSchema.parse(raw))

describe('a change of the crew', () => {
  it('adds another agent of a kind and lets one go', () => {
    expect(change({ add: [{ name: 'Filming 2', template: 'filming', responsibility: 'Scenes 6 to 10' }], remove: ['Mei'] })).toEqual({
      add: [{ id: expect.stringMatching(/^agent-/), name: 'Filming 2', template: 'filming', description: 'Scenes 6 to 10', addedBy: 'director' }],
      remove: ['mei'],
    })
  })
  it('says why it cannot be made, and keeps the two the project started with', () => {
    expect(change({ remove: ['Filming'] })).toContain('cannot be removed')
    expect(change({ remove: ['Nobody'] })).toContain('no agent named Nobody')
    expect(change({ add: [{ name: 'Mei', template: 'general', responsibility: 'x' }] })).toContain('already an agent named Mei')
    expect(change({ add: [{ name: 'Mei 2', template: 'actor', responsibility: 'x', plays: 'Mei' }] })).toContain('Mei already plays Mei')
    expect(change({ add: [{ name: 'Lin', template: 'actor', responsibility: 'x' }] })).toContain('which character')
    const more = (n: number): object => ({ add: Array.from({ length: n }, (_, i) => ({ name: `F${i}`, template: 'filming', responsibility: 'x' })) })
    expect(change(more(19))).toMatchObject({ remove: [] })
    expect(change(more(20))).toContain('20 filming agents at most')
    expect(change({})).toContain('whom')
    expect(() => change({ add: [{ name: 'Second', template: 'director', responsibility: 'x' }] })).toThrow()
  })
})

describe('what the commands of Codex can touch', () => {
  let home = ''
  afterEach(() => rmSync(home, { recursive: true, force: true }))
  const homeWith = (extra: number): string => {
    home = realpathSync(mkdtempSync(join(tmpdir(), 'forelens-home-')))
    for (const d of ['Desktop', '.ssh', 'ForeLens/film', 'ForeLens/other']) mkdirSync(join(home, d), { recursive: true })
    for (let i = 0; i < extra; i++) writeFileSync(join(home, `file ${i}`), '')
    return join(home, 'ForeLens', 'film')
  }
  it('is the project, and nothing beside the way to it', () => {
    const paths = codexPaths(homeWith(0), home)
    expect(paths).toMatchObject({
      ':workspace_roots': 'write',
      [join(home, 'ForeLens/other')]: 'deny',
      [join(home, 'Desktop')]: 'deny',
      [join(home, '.ssh')]: 'deny',
    })
    for (const open of [home, join(home, 'ForeLens'), join(home, 'ForeLens/film')]) expect(paths).not.toHaveProperty([open])
  })
  it('leaves where Codex itself is installed open, and closes what lies beside it', () => {
    const project = homeWith(0)
    mkdirSync(join(home, '.codex/packages'), { recursive: true })
    writeFileSync(join(home, '.codex/auth.json'), '')
    const was = process.env['CODEX_HOME']
    process.env['CODEX_HOME'] = join(home, '.codex')
    const paths = codexPaths(project, home)
    if (was === undefined) delete process.env['CODEX_HOME']
    else process.env['CODEX_HOME'] = was
    expect(paths).toMatchObject({ [join(home, '.codex/packages')]: 'read', [join(home, '.codex/auth.json')]: 'deny' })
    expect(paths).not.toHaveProperty([join(home, '.codex')])
  })
  it('closes a very full home folder as one', () => {
    expect(codexPaths(homeWith(1001), home)).toMatchObject({ [home]: 'deny', ':workspace_roots': 'write' })
  })
  it('takes the signs of a pattern in a name for what they are', () => {
    const project = homeWith(0)
    mkdirSync(join(home, 'a [1]'))
    expect(codexPaths(project, home)).toMatchObject({ [join(home, 'a [[]1[]]')]: 'deny', [join(home, 'a [[]1[]]/**')]: 'deny' })
  })
})
