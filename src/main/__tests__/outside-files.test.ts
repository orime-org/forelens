import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { AskUser } from '../../shared/ask-user.js'
import type { ToolAnswer } from '../agent-tools.js'
import { closed, OutsideFiles } from '../outside-files.js'

const [ONCE, ALWAYS, NO] = ['agent.permission.once', 'outside.always', 'agent.permission.no']
let home: string
let root: string
let desk: string
let always: string[]
let cards: AskUser['questions']
type Use = (tool: 'take_outside_files' | 'put_outside_files', args: object) => Promise<ToolAnswer>
const turn = (...says: string[]): Use => {
  const files = new OutsideFiles({
    home,
    always: () => always,
    setAlways: (paths) => void (always = paths),
    text: (key, values) => [key, ...Object.values(values ?? {})].join(' '),
  })
  const tools = files.tools(root, 'Director', async (card) => {
    cards.push(card.questions[0]!)
    return [{ index: 0, selected: [says.shift() ?? 'nothing'] }]
  })
  return (tool, args) => tools.find((t) => t.name === tool)!.run({ why: 'For the titles', ...args }, new AbortController().signal)
}

beforeEach(() => {
  home = realpathSync.native(mkdtempSync(join(tmpdir(), 'forelens-home-')))
  root = join(home, 'ForeLens', 'film')
  desk = join(home, 'Desktop', 'photos')
  for (const dir of [root, desk, join(home, '.ssh'), join(home, 'Library', 'Keychains')]) mkdirSync(dir, { recursive: true })
  writeFileSync(join(desk, 'face.png'), 'a face')
  writeFileSync(join(home, '.ssh', 'id_rsa'), 'a key')
  ;[always, cards] = [[], []]
})

describe('files outside the project', () => {
  it('asks once in a turn, lists a folder and copies a file of it into the project', async () => {
    const use = turn(ONCE)
    const list = await use('take_outside_files', { paths: [desk] })
    expect(list.text).toContain('face.png (1 KB)')
    const got = await use('take_outside_files', { paths: [join(desk, 'face.png')] })
    const copy = /is now (\S+) in the project/.exec(got.text)![1]!
    expect(readFileSync(join(root, copy), 'utf8')).toBe('a face')
    expect(cards).toHaveLength(1)
    expect(cards[0]!.detail).toContain(`- ${desk}`)
    expect(always).toEqual([])
    await turn(NO)('take_outside_files', { paths: [desk] })
    expect(cards).toHaveLength(2)
  })

  it('does not ask again for what is allowed for good, and for that only', async () => {
    await turn(ALWAYS)('take_outside_files', { paths: ['~/Desktop/photos/'] })
    expect(always).toEqual([desk])
    expect((await turn()('take_outside_files', { paths: [join(desk, 'face.png')] })).error).toBeUndefined()
    expect(cards).toHaveLength(1)
    mkdirSync(`${desk}-private`)
    expect((await turn(NO)('take_outside_files', { paths: [`${desk}-private`] })).error).toBe(true)
    expect(cards).toHaveLength(2)
  })

  it('takes nothing the user does not allow', async () => {
    const no = await turn(NO)('take_outside_files', { paths: [join(desk, 'face.png')] })
    expect(no).toMatchObject({ error: true })
    expect(existsSync(join(root, 'assets'))).toBe(false)
  })

  it('never uses keys and settings, a folder they lie in, or a link that leads there', async () => {
    symlinkSync(join(home, '.ssh'), join(desk, 'link'))
    const all = [
      join(home, '.ssh', 'id_rsa'),
      '~/.ssh',
      '~',
      '~/Library/Keychains',
      resolve('/'),
      join(desk, 'link', 'id_rsa'),
      `${desk}/../../.ssh`,
      'Desktop',
    ]
    for (const path of all) expect(await turn(ALWAYS)('take_outside_files', { paths: [path] }), path).toMatchObject({ error: true })
    expect(cards).toHaveLength(0)
    expect((await turn(ONCE)('take_outside_files', { paths: [desk] })).text).not.toContain('link')
    expect(closed(join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs'), home)).toBe(false)
    expect(closed(join(home, 'Library', 'Mobile Documents'), home)).toBe(true)
  })

  it('puts files of the project outside, asking every time and writing over nothing', async () => {
    writeFileSync(join(root, 'face.png'), 'a new face')
    for (const n of [1, 2]) {
      const put = await turn(ONCE)('put_outside_files', { files: ['face.png'], folder: desk })
      expect(put.text).toContain(join(desk, `face ${n + 1}.png`))
    }
    expect(cards.map((c) => c.options.map((o) => o.label))).toEqual([
      [ONCE, NO],
      [ONCE, NO],
    ])
    expect(readFileSync(join(desk, 'face.png'), 'utf8')).toBe('a face')
    expect(readFileSync(join(desk, 'face 3.png'), 'utf8')).toBe('a new face')
    expect(await turn(ONCE)('put_outside_files', { files: ['../../.ssh/id_rsa'], folder: desk })).toMatchObject({ error: true })
  })
})
