import { expect, test } from 'vitest'
import { isCheck, madeOf, titleOf, viewedAs } from '../made-files.js'

test('says what a file is by where the tools write it', () => {
  expect(madeOf('renders/s1/cut-white.mp4')).toEqual({ kind: 'white', scene: 's1' })
  expect(madeOf('renders/s1/r2-depth-24-96.mp4')).toEqual({ kind: 'depth', scene: 's1', title: 'r2 24-96' })
  expect(madeOf('renders/s1/real-1798023005864.mp4')).toEqual({ kind: 'real', scene: 's1' })
  for (const still of ['set-2', 'set-2-0a1b2c3d']) expect(madeOf(`renders/s1/${still}.jpg`)).toEqual({ kind: 'set', scene: 's1' })
  expect(madeOf('renders/s1/title-code.mp4')).toEqual({ kind: 'code', scene: 's1', title: 'title' })
  expect(madeOf('renders/s1/refs/shot-02.mp4')).toEqual({ kind: 'video', scene: 's1', title: 'shot-02' })
  expect(madeOf('renders/previz-v2.mp4')).toEqual({ kind: 'video', title: 'previz-v2' })
  expect(madeOf('audio/mouse-click.wav')).toEqual({ kind: 'audio', title: 'mouse-click' })
  expect(madeOf('models/egg.glb')).toEqual({ kind: 'model', title: 'egg' })
})

test('reads a generated file name as a title', () => {
  expect(titleOf('generated/-Lighthouse-first-look-2K-0d164292-4.png')).toBe('Lighthouse-first-look-2K')
  expect(titleOf('generated/Lighthouse-8a1537cd.mp4')).toBe('Lighthouse')
  expect(titleOf('generated/0d164292-4.png')).toBe('0d164292-4')
})

test('shows data and notes as text, and leaves what it cannot show to the system', () => {
  expect(['notes.md', 'check/result.json', 'spending.jsonl', 'lines.srt', 'check.py'].map(viewedAs)).toEqual(Array(5).fill('text'))
  expect(['script.docx', 'brief.pdf', 'chair.glb'].map(viewedAs)).toEqual([null, null, null])
})

test('tells the stills an agent checks its work with from what it made', () => {
  const checks = [
    'renders/kitchen/cam-a-frame-12.jpg',
    'renders/kitchen/review-stills/trial/3.png',
    'renders/compared/a-0.5.jpg',
    'renders/looked/film-1.jpg',
    'renders/frames/a-last.jpg',
  ]
  const made = [
    'renders/kitchen/set-1.jpg',
    'renders/kitchen/storm-code.png',
    'renders/kitchen/cut-white.mp4',
    'renders/kitchen/mended.mp4',
    'generated/Mei-0d164292-0.png',
    'pages/plan.html',
  ]
  expect(checks.filter((path) => !isCheck(path))).toEqual([])
  expect(made.filter(isCheck)).toEqual([])
})
