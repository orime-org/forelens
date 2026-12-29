import { describe, expect, it } from 'vitest'
import { countProblems, numbered, pieceNames, piecesOf, thingsProblem, type ListedScene, type PlaceThings } from '../workspace/things.js'

const shop: PlaceThings = {
  place: 'Shop',
  things: [
    { name: 'table', count: 1 },
    { name: 'chair', count: 2 },
    { name: 'chopsticks', count: 1 },
  ],
}
const street: PlaceThings = { place: 'Street', things: [{ name: 'eave', count: 1 }] }
const scene = (title: string, place: string, rest: Partial<ListedScene> = {}): ListedScene => ({ title, place, shots: 4, comes: [], goes: [], ...rest })
const film = [
  scene('One', 'Shop', { comes: [{ name: 'bag', count: 1, shot: 2, why: 'he brings it' }] }),
  scene('Two', 'Street', { comes: [{ name: 'bag', count: 1, shot: 1, why: 'on his back' }] }),
  scene('Three', 'Shop', {
    goes: [
      { name: 'bag', count: 1, shot: 1, why: 'he takes it along' },
      { name: 'chair', count: 1, shot: 3, why: 'it breaks' },
    ],
  }),
  scene('Four', 'Shop'),
]
const lists = (scenes = film): string[] => {
  const places = [shop, street]
  return piecesOf(scenes, places, numbered([], ['Mei'], scenes, places)).map((p) => pieceNames(p!))
}

describe('the list of things of a film', () => {
  it('goes on from one scene of a place into the next, and gives each piece one number', () => {
    expect(lists()).toEqual([
      'No 2 table; No 3, 4 chair ×2; No 5 chopsticks; No 7 bag (from shot 2 on: he brings it)',
      'No 6 eave; No 7 bag (on his back)',
      'No 2 table; No 3 chair; No 4 chair (until shot 3: it breaks); No 5 chopsticks; No 7 bag (until shot 1: he takes it along)',
      'No 2 table; No 3 chair; No 5 chopsticks',
    ])
  })

  it('keeps the numbers there are when something is put on the list later', () => {
    const before = numbered([], ['Mei'], film, [shop, street])
    const more = { ...shop, things: [{ name: 'lamp', count: 1 }, ...shop.things] }
    const after = numbered(before, ['Mei'], film, [more, street])
    expect(after.slice(0, before.length)).toEqual(before)
    expect(after.slice(before.length)).toEqual([{ no: before.length + 1, name: 'lamp', nth: 1 }])
  })

  it('has no list for a scene in a place nobody has listed, and says so of a plan', () => {
    expect(piecesOf(film, [street], [])[0]).toBeNull()
    expect(thingsProblem(film, [street], [])).toContain('"stands" is missing for: Shop')
    expect(thingsProblem(film, [shop, street], ['Mei'])).toBeNull()
  })

  it('finds what goes and was never there, a shot there is not, and a person on the list', () => {
    const wrong = [
      scene('One', 'Shop', { goes: [{ name: 'lamp', count: 1, shot: 9, why: 'sold' }], comes: [{ name: 'Mei', count: 1, shot: 1, why: 'she walks in' }] }),
    ]
    const said = thingsProblem(wrong, [shop], ['Mei'])
    expect(said).toContain('1 "lamp" go in shot 9, and 0 are there')
    expect(said).toContain('the scene has 4')
    expect(said).toContain('"Mei" is a character')
  })

  it('counts the white model: what is missing, without a number, or not on the list', () => {
    const [pieces] = piecesOf([scene('One', 'Shop')], [shop], numbered([], [], [], [shop]))
    const built = [
      { called: 'table', no: [1] },
      { called: 'chair', no: [2] },
      { called: 'side of the chair', no: [2] },
      { called: 'vase', no: [] },
      { called: 'window', no: [9] },
    ]
    expect(countProblems(pieces!, built, [4])).toEqual([
      'On the list and not in the scene: No 3 chair',
      'In the scene without a number: vase',
      'window has No 9, which is not on the list of this scene',
    ])
    expect(countProblems(pieces!, [{ called: 'all', no: [1, 2, 3, 4] }], [])).toEqual([])
  })
})
