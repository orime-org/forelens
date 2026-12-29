import { expect, test } from 'vitest'
import { decided, pointsCard, type Point } from '../draw-question.js'

const points: Point[] = [
  { faults: [1], question: 'How near?', now: { what: 'whole body', picture: 'a.jpg' }, mended: { what: 'face', picture: 'b.jpg' } },
  { faults: [2, 3], question: 'Which light?', now: { what: 'from the left' }, mended: { what: 'from the right' } },
]
const card = pointsCard(points, 'Your call', (key, values) => `${key} ${values?.['what']}`)
const pick = (index: number, option: number): { index: number; selected: string[] } => ({ index, selected: [card.questions[index]!.options[option]!.label] })

test('the picture the user picks decides fault by fault', () => {
  expect(card.questions[0]!.options.map((o) => o.picture)).toEqual(['b.jpg', 'a.jpg'])
  expect(decided(points, card, [pick(0, 1), pick(1, 1)], 3)).toEqual({ goOn: true, said: '', keeps: [0, 1, 2] })
  expect(decided(points, card, [pick(0, 0), pick(1, 1)], 3)).toEqual({ goOn: false, said: 'How near? face, as in b.jpg', keeps: [1, 2] })
  // Their own words count for more than the picture, and what they skipped is mended.
  expect(decided(points, card, [{ ...pick(0, 1), other: 'nearer still' }], 3)).toEqual({
    goOn: false,
    said: 'How near? nearer still / Which light? from the right',
    keeps: [],
  })
})
