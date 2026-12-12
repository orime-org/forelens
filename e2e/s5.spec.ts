import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { evaluateFrame } from '../src/shared/evaluate.js'
import { readingSample } from '../src/shared/samples/reading.js'
import { launch, report, REPORT_DIR } from './launch.js'
import { openMeasurePage } from './measure-page.js'

const PICTURE_DIR = join(REPORT_DIR, 's5-pictures')
// Labels made by a person looking at the pictures in PICTURE_DIR (design 6.8). `unknown` means the picture does not
// show which way the person faces (the cone is out of frame or hidden); those samples are left out of the score.
const LABELS = 'e2e/s5-labels.json'
// Floors for this method to count as accurate; my inference, no published precedent.
const LETTER_FLOOR = 0.95
const ANGLE_FLOOR = 0.9

type Label = { frame: number; camera: string; letter: string } & Record<string, string | number>

test('S5: the ID pass agrees with labels made by eye on which letter face and which angle each camera sees', async () => {
  test.setTimeout(300_000)
  const sample = readingSample()
  const people = Object.keys(sample.scene.entities).filter((id) => sample.scene.entities[id]!.kind === 'character')
  const samples = sample.cameras.flatMap((c) => Array.from({ length: 20 }, (_, i) => ({ frame: i * 12, camera: c.id })))
  const { app, win } = await launch()
  await openMeasurePage(win)
  type Measure = {
    s5(s: typeof samples): Promise<{ frame: number; camera: string; faces: Record<string, string>; people: Record<string, string> }[]>
    s5Pictures(s: typeof samples, w: number, h: number): Promise<string[]>
  }
  const pictures = await win.evaluate((s) => (window as unknown as { forelensMeasure: Measure }).forelensMeasure.s5Pictures(s, 960, 540), samples)
  mkdirSync(PICTURE_DIR, { recursive: true })
  pictures.forEach((url, i) => writeFileSync(join(PICTURE_DIR, `${samples[i]!.camera}-${String(samples[i]!.frame).padStart(3, '0')}.png`), Buffer.from(url.split(',')[1]!, 'base64')))
  const results = await win.evaluate((s) => (window as unknown as { forelensMeasure: Measure }).forelensMeasure.s5(s), samples)
  await app.close()

  expect(existsSync(LABELS), `label the pictures in ${PICTURE_DIR} into ${LABELS}`).toBe(true)
  const labels = JSON.parse(readFileSync(LABELS, 'utf8')) as Label[]
  // One row per scored item; `situation` is what the camera looks at, so repeats of the same pose count once.
  const rows = results.flatMap((r) => {
    const label = labels.find((l) => l.frame === r.frame && l.camera === r.camera)
    expect(label, `${r.camera} frame ${r.frame} has a label`).toBeDefined()
    const f = evaluateFrame(sample.scene, r.frame)
    const holder = f.letter!.attachedTo ? f[f.letter!.attachedTo.entityId] : null
    return [
      { camera: r.camera, frame: r.frame, item: 'letter', measured: r.faces.letter!, labelled: label!.letter, situation: JSON.stringify([r.camera, f.letter, holder]) },
      ...people.map((p) => ({ camera: r.camera, frame: r.frame, item: p, measured: r.people[p]!, labelled: String(label![p]), situation: JSON.stringify([r.camera, f[p]]) })),
    ]
  })
  const score = (kind: 'letter' | 'people') => {
    const scored = rows.filter((r) => (kind === 'letter' ? r.item === 'letter' : r.item !== 'letter') && r.labelled !== 'unknown')
    const distinct = [...new Map(scored.map((r) => [`${r.item}|${r.situation}`, r])).values()]
    const rate = (xs: typeof scored): number => xs.filter((r) => r.measured === r.labelled).length / xs.length
    return { scored: scored.length, accuracy: rate(scored), distinct: distinct.length, distinctAccuracy: rate(distinct) }
  }
  const result = {
    samples: results.length,
    letter: score('letter'),
    people: score('people'),
    disagreements: rows.filter((r) => r.labelled !== 'unknown' && r.measured !== r.labelled).map(({ situation: _s, ...r }) => r),
  }
  report('s5.json', result)
  expect(result.letter.distinctAccuracy).toBeGreaterThanOrEqual(LETTER_FLOOR)
  expect(result.people.distinctAccuracy).toBeGreaterThanOrEqual(ANGLE_FLOOR)
})
