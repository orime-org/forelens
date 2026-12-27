import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { drawn, drawnBefore, framesChanged, goneTooSoon, keepDrawn, secondsToRead, stretches } from '../drawn-shot.js'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'forelens-drawn-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const pictures = (...of: string[]): Uint8Array[] => of.map((p) => new TextEncoder().encode(p))
const size = { width: 1920, height: 1080 }

it('says which frames are another picture than in the last rendering, and keeps no word of one whose video is gone', () => {
  const video = 'renders/one/s1-code.mp4'
  keepDrawn(root, video, drawn(pictures('a', 'b', 'c', 'd', 'e'), size))
  expect(drawnBefore(root, video)).toBeNull()
  mkdirSync(join(root, 'renders/one'), { recursive: true })
  writeFileSync(join(root, video), '')
  const before = drawnBefore(root, video)!
  expect(framesChanged(before, drawn(pictures('a', 'B', 'C', 'd', 'E'), size))).toEqual([1, 2, 4])
  expect(framesChanged(before, drawn(pictures('a', 'b'), size))).toBeNull()
  expect(framesChanged(before, drawn(pictures('a', 'b', 'c', 'd', 'e'), { width: 1280, height: 720 }))).toBeNull()
  expect(stretches([1, 2, 4], 2)).toBe('0.50-1.50, 2.00-2.50')
})

it('names the words that are gone before they are read, and none of the steps of a counter', () => {
  expect(secondsToRead('三天后')).toBe(1.5)
  expect(secondsToRead('他把最后一碗面留给了那个孩子')).toBeCloseTo(2.8)
  const texts = [
    { text: 'Three days later', frames: 24 },
    { text: 'Three days earlier', frames: 48 },
    { text: '1,024 km', frames: 1 },
  ]
  expect(goneTooSoon(texts, 24)).toEqual(['"Three days later" 1.0 s of 1.5'])
})
