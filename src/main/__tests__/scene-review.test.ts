import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readingSample } from '../../shared/samples/reading.js'
import type { Judge } from '../judging.js'
import { brokenChanges, changesOf, reviewScene } from '../scene-review.js'

let root: string
beforeEach(() => void (root = mkdtempSync(join(tmpdir(), 'review-'))))
afterEach(() => rmSync(root, { recursive: true }))

const numbers = (message: string): number[] => {
  const only = /new or different: ([\d, ]+)/.exec(message)?.[1]
  return only ? only.split(', ').map(Number) : [...message.matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]))
}
const work = (judge: Judge, mark = 'aaaaaaaa', bundle = readingSample()) => reviewScene({ root, sceneId: 'reading', title: 'Reading', mark, bundle, meant: [], planned: ['Lin reads'], judge, pictures: async (frames) => [`${frames.length}.jpg`] })
const everythingHolds: Judge = async (_, message, { take }) => void take({ verdicts: numbers(message).map((n) => ({ n, found: 'a hand', holds: true })) })

describe('the changes of a scene', () => {
  it('names everything that moves, sits, is taken, opened or reached for, and whose hand is on it', () => {
    const texts = changesOf(readingSample()).changes.map((c) => c.text.split('\n')[0]!)
    const has = (pattern: RegExp): boolean => texts.some((t) => pattern.test(t))
    expect(has(/Door \(door\) changes place or turns\. Mei \(mei\)'s hand is on it in frames/)).toBe(true)
    expect(has(/Lin \(lin\) changes height/)).toBe(true)
    expect(has(/Letter \(letter\), held by nobody until then, is now held by Lin \(lin\) \(hand_r\)/)).toBe(true)
    expect(has(/Letter \(letter\) becomes "open", by Lin/)).toBe(true)
    expect(has(/Lin \(lin\) reaches with hand_r for Letter/)).toBe(true)
  })
})

describe('a cut that leaves out time', () => {
  it('is a change of its own, with where everyone was and is', () => {
    const b = readingSample()
    const cut = b.cut.shots[1]!.startFrame
    const at = b.scene.startState.transforms['lin']!
    b.scene.tracks['lin'] = [{ op: 'move', entityId: 'lin', keys: [{ frame: cut - 1, position: at.position, yawDeg: at.yawDeg }, { frame: cut, position: [at.position[0] + 1.5, 0, at.position[2]], yawDeg: at.yawDeg }] }]
    const lin = changesOf(b).changes.map((c) => c.text).filter((t) => t.includes('(lin) is somewhere else') || t.includes('Lin (lin) changes place'))
    expect(lin).toEqual([expect.stringMatching(new RegExp(`^the cut at frame ${cut} .*leaves out time[^]*before: at[^]*after: at`))])
  })
})

describe('reviewing a scene', () => {
  it('says how it stands once every change is judged, for the scene as it is then', async () => {
    expect(brokenChanges(root, 'reading', 'aaaaaaaa')).toBeNull()
    expect(await work(everythingHolds)).toMatch(/Nothing keeps scene reading from going on.*a hand/s)
    expect(brokenChanges(root, 'reading', 'aaaaaaaa')).toBe(0)
    expect(brokenChanges(root, 'reading', 'bbbbbbbb')).toBeNull()
  })

  it('counts what does not hold, and has it judged again only when it comes as it was', async () => {
    const said = await work(async (_, message, { take }) => void take({ verdicts: numbers(message).map((n) => (n === 2 ? { n, found: 'nothing', holds: false, weight: 'severe', noticed: 'It moves by itself.', mend: 'principle 1: move it later' } : { n, found: 'a hand', holds: true })) }))
    expect(said).toMatch(/^1 of the .*principle 1: move it later/s)
    expect(brokenChanges(root, 'reading', 'aaaaaaaa')).toBe(1)
    let asked: number[] = []
    await work(async (a, message, b) => {
      asked = numbers(message)
      return everythingHolds(a, message, b)
    })
    expect(asked).toEqual([2])
    expect(brokenChanges(root, 'reading', 'aaaaaaaa')).toBe(0)
  })

  it('does not stand as judged when changes were left out, and takes no fault without what would mend it', async () => {
    let answer = ''
    await expect(work(async (_, __, { take }) => void (answer = take({ verdicts: [{ n: 1, found: 'a hand', holds: true }] })))).rejects.toThrow(/not judged/)
    expect(answer).toMatch(/^Not judged yet: 2, 3/)
    expect(brokenChanges(root, 'reading', 'aaaaaaaa')).toBeNull()
    await expect(work(async (_, __, { take }) => void take({ verdicts: [{ n: 2, found: 'nothing', holds: false }] }))).rejects.toThrow(/say in mend/)
    await expect(work(async (_, __, { take }) => void take({ verdicts: [{ n: 2, found: 'nothing', holds: false, mend: 'later' }] }))).rejects.toThrow(/say in weight/)
  })
})
