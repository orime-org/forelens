import { describe, expect, it } from 'vitest'
import { pictureProblem, type Library, type Made, type Stands } from '../workspace/pictures.js'
import { movedSince, standingProblem, standsBehind, viewProblem, viewsAsNow } from '../workspace/standing.js'

const picture = (file: string, base?: true): object => ({
  id: file,
  name: 'Shop',
  kind: 'location',
  owner: null,
  label: 'Shop',
  url: `forelens-file://project/${file}`,
  media: 'image',
  source: 'generated',
  step: 'ready',
  ...(base ? { base } : {}),
})
const film = (...assets: object[]): Library =>
  ({ assets, agents: [], script: { sections: [] }, scenes: [{ id: 's1', title: 'One', set: { name: 'Shop' } }] }) as unknown as Library
const chair = (x: number, yaw = 0): Stands => ({ chair: { name: 'Chair', at: [x, 0, yaw] }, table: { name: 'Table', at: [0, 0, 0] } })
const made: Made[] = [
  { file: 'renders/s1/set-1-aaaaaaaa.jpg', from: [], stands: chair(0.7) },
  { file: 'generated/shop.png', from: ['renders/s1/set-1-aaaaaaaa.jpg'] },
  { file: 'renders/s1/set-1-bbbbbbbb.jpg', from: [], stands: chair(1.2) },
  { file: 'generated/now.png', from: ['generated/shop.png', 'renders/s1/set-1-bbbbbbbb.jpg'] },
  { file: 'generated/old-project.png', from: ['renders/s1/set-1.jpg'] },
]
const here = [{ id: 's1', title: 'One', place: 'Shop', stands: chair(1.2) }]

describe('a picture of a place, held against its set as it is now', () => {
  it('tells what was moved, turned or taken away, and nothing of a nudge', () => {
    expect(movedSince(chair(0.7), chair(1.2))).toEqual(['Chair is 0.5 m from where the picture has it'])
    expect(movedSince(chair(1.2, 350), chair(1.3, 5))).toEqual([])
    expect(movedSince(chair(1.2, -90), chair(1.2, 180))).toEqual(['Chair is turned by 90°'])
    expect(movedSince(chair(1.2), {})).toEqual(['Chair is gone', 'Table is gone'])
  })
  it('goes by the still a picture itself was painted over, not by that of the picture it was drawn from', () => {
    expect(standsBehind(made, 'generated/shop.png')).toEqual(chair(0.7))
    expect(standsBehind(made, 'generated/now.png')).toEqual(chair(1.2))
    expect(standsBehind(made, 'generated/old-project.png')).toBeNull()
  })
  it('has a further view painted over a still of the set, and not over a drawing of it', () => {
    const library = film(picture('generated/shop.png', true))
    const ask = (...images: string[]): string | null => viewProblem(library, made, 'Shop', { images })
    expect(ask('renders/s1/lines.png', 'generated/shop.png')).toContain('photograph_shot with everybody')
    expect(ask('renders/s1/set-1-bbbbbbbb.jpg', 'generated/shop.png')).toBeNull()
    expect(ask('generated/shop.png', 'renders/s1/cut-frame-279-empty.jpg')).toBeNull()
    expect(viewProblem(library, made, 'Table', { images: ['generated/shop.png'] })).toBeNull()
  })
  it('turns down the old picture, and takes the view of the set as it is now in place of the base picture', () => {
    const before = film(picture('generated/shop.png', true))
    for (const input of [{ images: ['generated/shop.png'] }, {}])
      expect(standingProblem(before, made, here, input)).toContain('photograph_set of s1, then generate with `shows` "Shop"')
    const after = film(picture('generated/shop.png', true), picture('generated/now.png'))
    expect(standingProblem(after, made, here, { images: ['generated/shop.png'] })).toContain('Give generated/now.png in its place')
    const input = { images: ['generated/now.png'] }
    expect(standingProblem(after, made, here, input)).toBeNull()
    expect(pictureProblem(after, ['Shop'], input, ['s1'])).toContain('missing: Shop')
    expect(pictureProblem(after, ['Shop'], input, ['s1'], viewsAsNow(after, made, here))).toBeNull()
  })
  it('says nothing of a picture whose set was not noted', () => {
    const old = film(picture('generated/old-project.png', true))
    expect(standingProblem(old, made, here, { images: ['generated/old-project.png'] })).toBeNull()
  })
})
