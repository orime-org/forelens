import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  blinks,
  closely,
  drawn,
  drawnBefore,
  framesChanged,
  goneTooSoon,
  keepDrawn,
  laidTogether,
  markOf,
  samePicture,
  secondsToRead,
  stretches,
} from '../drawn-shot.js'
import { whileOpen, type ShotFrame } from '../../shared/shot-page.js'

let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'forelens-drawn-'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const pictures = (...of: string[]): Uint8Array[] => of.map((p) => Uint8Array.of(p.charCodeAt(0) * 2))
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

it('takes a picture for the same when points of it are one level off, and for another when a letter-sized spot of it is', () => {
  const [width, height] = [50, 30]
  const picture = (change: (at: number, i: number) => number): Uint8Array => Uint8Array.from({ length: width * height * 4 }, (_, i) => change(100, i))
  const mark = markOf(
    picture((v) => v),
    { width, height },
  )
  expect(mark).toHaveLength(3 * 2 * 3)
  const off = picture((v, i) => (i % 7 === 0 ? v + 1 : v))
  expect(samePicture(mark, markOf(off, { width, height }))).toBe(true)
  // Six by six points in the last, narrower square.
  const spot = picture((v, i) => (Math.floor(i / 4) % width >= 44 && Math.floor(i / 4 / width) >= 24 ? 255 : v))
  expect(samePicture(mark, markOf(spot, { width, height }))).toBe(false)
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

it('finds what is there for one frame only, and takes neither a cut nor something that goes by for it', () => {
  // Pictures of six squares in a row, each as bright as its figure.
  const frames = (...rows: number[][]): Uint8Array[] => rows.map((r) => Uint8Array.from(r.flatMap((v) => [v, v, v])))
  const [still, width] = [[9, 9, 9, 9, 9, 9], 120]
  const blink = frames(still, still, still, [9, 9, 9, 90, 9, 9], still, still)
  expect(blinks(blink, width)).toEqual([3])
  expect(closely(blink, width)).toEqual([2, 3, 4])
  expect(blinks(frames(still, still, [90, 90, 90, 90, 90, 90], [90, 90, 90, 90, 90, 90]), width)).toEqual([])
  // A figure that counts, and comes by the same look again.
  expect(blinks(frames(still, [9, 30, 9, 9, 9, 9], [9, 60, 9, 9, 9, 9], [9, 30, 9, 9, 9, 9], [9, 80, 9, 9, 9, 9]), width)).toEqual([])
  // Going by in leaps, and one that only comes past at the edge.
  expect(blinks(frames(still, [90, 9, 9, 9, 9, 9], [9, 9, 90, 9, 9, 9], [9, 9, 9, 9, 90, 9], still), width)).toEqual([])
  expect(blinks(frames([90, 9, 9, 9, 9, 9], [90, 9, 9, 9, 9, 9], [9, 90, 9, 9, 9, 9], [9, 9, 90, 9, 9, 9], [9, 9, 90, 9, 9, 9]), width)).toEqual([])
})

it('lays instants together by their light, and leaves what stands still as it was', () => {
  const all = Uint8Array.from({ length: 256 }, (_, v) => v)
  expect(laidTogether(Array(16).fill(all))).toEqual(all)
  // Half the time white and half black is half the light, which a screen shows with 188.
  expect([...laidTogether([Uint8Array.of(255), Uint8Array.of(0)])]).toEqual([188])
})

it('goes on for half a frame while the shutter is open, the last frame on the way it came', () => {
  const at = (frame: number): ShotFrame => ({
    frame,
    frames: 2,
    seconds: frame / 24,
    fps: 24,
    width: 1920,
    height: 1080,
    sceneFrame: 10 + frame,
    camera: { position: [frame, 0, 0], target: [0, 0, 0], fov: 30, roll: 0 },
    things: { ball: { position: [0, 2 * frame, 0], quaternion: [0, 0, 0, 1] } },
  })
  const frames = [at(0), at(1)]
  for (const [i, from] of [
    [0, 0],
    [1, 1],
  ] as const) {
    const open = whileOpen(frames, i)
    expect(open).toHaveLength(15)
    const last = open.at(-1)!
    expect([last.frame, last.sceneFrame]).toEqual([i, 10 + i])
    expect(last.seconds * 24).toBeCloseTo(from + 15 / 32)
    expect(last.camera.position[0]).toBeCloseTo(from + 15 / 32)
    expect(last.things['ball']!.position[1]).toBeCloseTo(2 * (from + 15 / 32))
  }
  expect(whileOpen([at(0)], 0).at(-1)!.camera.position).toEqual([0, 0, 0])
})
