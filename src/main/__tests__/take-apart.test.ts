import { describe, expect, it } from 'vitest'
import { pageOf, rhythmWords, shotsOf } from '../take-apart.js'

describe('a film taken apart', () => {
  it('has the measured cuts, those the agent saw and none of those it ruled out', () => {
    expect(shotsOf([2, 5, 8], 0, 10, [6.5], [5.1])).toEqual([
      { from: 0, to: 2 },
      { from: 2, to: 6.5 },
      { from: 6.5, to: 8 },
      { from: 8, to: 10 },
    ])
    // Neither the same cut twice nor one outside the part looked at.
    expect(shotsOf([2, 12], 1, 10, [2.05])).toEqual([
      { from: 1, to: 2 },
      { from: 2, to: 10 },
    ])
  })
  it('tells how its lengths go on, which the average hides', () => {
    const words = rhythmWords(shotsOf([4, 8, 10, 12, 13], 0, 14))
    expect(words).toContain('6 shots, 2.3 s each on average')
    expect(words).toContain('4.0, 2.0, 1.0 s on average')
  })
  it('is shown with each shot cut out of the sheet it is on, and what was written as text', () => {
    const shots = shotsOf([1, 2, 3, 4, 5, 6], 0, 7)
    const seen = shots.map((_, i) => ({
      n: i + 1,
      size: 'close',
      camera: 'still',
      moves: 'people',
      made: 'filmed',
      over: 'subtitles',
      shows: i === 6 ? '<b>last</b>' : 'x',
      why: 'y',
    }))
    const sheets = [
      { file: 'renders/apart/a-1.jpg', rows: 5 },
      { file: 'renders/apart/a-2.jpg', rows: 2 },
    ]
    const page = pageOf(
      'assets/originals/a b.mp4',
      shots,
      seen,
      'l',
      sheets,
      { width: 1920, height: 1080 },
      { kind: 'on', on: 5, cuts: 6, chance: 0.3, perMinute: 120 },
      (key) => key,
    )
    expect(page.match(/class="shot"/g)).toHaveLength(7)
    expect(page).toContain('src="/renders/apart/a-2.jpg" alt="" style="aspect-ratio:5760/1080;object-fit:cover;object-position:0 100.000%"')
    expect(page).toContain('&#60;b&#62;last')
    expect(page).toContain('apart.beat.on')
    expect(page).toContain('src="/assets/originals/a%20b.mp4"')
  })
})
