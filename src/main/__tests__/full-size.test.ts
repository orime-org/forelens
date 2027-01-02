import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fullSizeUntil, lookAtFullSize } from '../full-size.js'
import type { Judge } from '../judging.js'
import { noteMaker } from '../made-by.js'
import { wrongWith } from '../film-review.js'
import type { Studio } from '../studio.js'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'full-size-'))
  mkdirSync(join(root, 'generated'))
})
afterEach(() => rmSync(root, { recursive: true }))
const clip = (file: string, from?: string[], sample?: string): void => {
  writeFileSync(join(root, file), '')
  noteMaker(root, file, 'filming', from, sample ? { sample } : {})
}

describe('the full size of a clip', () => {
  it('is held against its sample, and what has changed stands against the file', async () => {
    clip('generated/s.mp4', [], 'orf_1')
    clip('generated/f.mp4', ['generated/s.mp4'])
    const studio = { text: (key: string) => key, window: () => Promise.reject(new Error('no window')) } as unknown as Studio
    let message = ''
    const judge: Judge = async (_, asked, { take }) => {
      message = asked
      const numbers = [...asked.matchAll(/^(\d+)[).]/gm)].map((m) => Number(m[1]))
      take({
        verdicts: numbers.map((n) => ({
          n,
          found: 'seen',
          holds: n !== 1,
          ...(n === 1 ? { mend: 'another coat', noticed: 'the coat is blue', weight: 'severe' } : {}),
        })),
      })
    }
    const said = await lookAtFullSize(root, studio, judge, { title: 'One', sample: 'generated/s.mp4', scenes: [] }, 'generated/f.mp4', {
      key: '',
      agentId: 'filming',
    })
    expect(message).toContain('The sample is generated/s.mp4, the full size generated/f.mp4.')
    expect(said).toContain('gen.full.wrong')
    expect(said).toContain('another coat')
    expect(wrongWith(root, 'generated/f.mp4')).toContain('another coat')
  })
  it('can be made of samples that stand in the film, and not of what is in full size already', () => {
    clip('generated/s.mp4', [], 'orf_1')
    clip('generated/f.mp4', ['generated/s.mp4'])
    expect(fullSizeUntil(root, ['generated/f.mp4'])).toBe('')
    expect(fullSizeUntil(root, ['generated/s.mp4'])).toMatch(/until \d{4}-/)
    clip('generated/j.mp4', ['generated/s.mp4'])
    noteMaker(root, 'generated/j.mp4', 'filming', undefined, { joined: { clips: [{ file: 'generated/s.mp4' }], ownSound: true, sounds: [] } })
    expect(fullSizeUntil(root, ['generated/j.mp4'])).toMatch(/until \d{4}-/)
  })
})
