import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { resolveSegments } from '../src/shared/edit-version.js'
import { prototypeScene } from '../src/shared/samples/prototype.js'
import { launch, report, REPORT_DIR } from './launch.js'
import { openMeasurePage } from './measure-page.js'

const PICTURE_DIR = join(REPORT_DIR, 's5-pictures')
// Which labelled entities show in each picture in PICTURE_DIR, judged by a person looking at it (design 6.8).
const LABELS = 'e2e/s5-labels.json'

interface Label {
  frame: number
  camera: string
  visible: Record<string, boolean>
}

test('S5: the ID pass finds the same people and props in each sampled picture as a person looking at it', async () => {
  test.setTimeout(300_000)
  const sample = prototypeScene()
  const samples = sample.cameras.flatMap((c) => Array.from({ length: 20 }, (_, i) => ({ frame: i * 12, camera: c.id })))
  const { app, win } = await launch()
  await openMeasurePage(win)
  type Measure = {
    s5(s: typeof samples): Promise<{ frame: number; camera: string; visible: Record<string, boolean> }[]>
    s5Pictures(s: typeof samples, w: number, h: number): Promise<string[]>
  }
  const pictures = await win.evaluate((s) => (window as unknown as { forelensMeasure: Measure }).forelensMeasure.s5Pictures(s, 960, 540), samples)
  mkdirSync(PICTURE_DIR, { recursive: true })
  pictures.forEach((url, i) =>
    writeFileSync(join(PICTURE_DIR, `${samples[i]!.camera}-${String(samples[i]!.frame).padStart(3, '0')}.png`), Buffer.from(url.split(',')[1]!, 'base64')),
  )
  const results = await win.evaluate((s) => (window as unknown as { forelensMeasure: Measure }).forelensMeasure.s5(s), samples)
  await app.close()

  const labels = JSON.parse(readFileSync(LABELS, 'utf8')) as Label[]
  const rows = results.flatMap((r) => {
    const label = labels.find((l) => l.frame === r.frame && l.camera === r.camera)
    expect(label, `${r.camera} frame ${r.frame} has a label`).toBeDefined()
    expect(Object.keys(label!.visible).sort(), `${r.camera} frame ${r.frame} labels every entity`).toEqual(Object.keys(sample.scene.entities).sort())
    return Object.entries(label!.visible).map(([entity, labelled]) => ({ camera: r.camera, frame: r.frame, entity, labelled, measured: r.visible[entity] }))
  })
  const disagreements = rows.filter((r) => r.labelled !== r.measured)
  report('s5.json', { samples: results.length, checks: rows.length, shown: rows.filter((r) => r.labelled).length, disagreements })
  expect(disagreements).toEqual([])
})

const SHOT_PICTURE_DIR = join(REPORT_DIR, 's5-shot-pictures')
// Which entities each shot of the final cut shows, judged by a person looking at the pictures in SHOT_PICTURE_DIR:
// every second frame of each shot through that shot's camera.
const SHOT_LABELS = 'e2e/s5-shot-labels.json'

test('S5: the engine finds the same people and props in each shot of the final cut as a person looking at it', async () => {
  test.setTimeout(300_000)
  const { app, win } = await launch()
  await openMeasurePage(win)
  const cast = await win.evaluate(() => (window as unknown as { forelensMeasure: { s5Shots(): Promise<Record<string, string[]>> } }).forelensMeasure.s5Shots())
  const sample = prototypeScene()
  const shotFrames = resolveSegments(sample.cut, sample.scene.lengthFrames).flatMap((seg) =>
    Array.from({ length: Math.ceil((seg.endFrame - seg.startFrame) / 2) }, (_, i) => ({
      shot: seg.shotId,
      frame: seg.startFrame + i * 2,
      camera: seg.cameraId,
    })),
  )
  type Pictures = { s5Pictures(s: { frame: number; camera: string }[], w: number, h: number): Promise<string[]> }
  const pictures = await win.evaluate(
    (s) => (window as unknown as { forelensMeasure: Pictures }).forelensMeasure.s5Pictures(s, 960, 540),
    shotFrames.map(({ frame, camera }) => ({ frame, camera })),
  )
  mkdirSync(SHOT_PICTURE_DIR, { recursive: true })
  pictures.forEach((url, i) =>
    writeFileSync(
      join(SHOT_PICTURE_DIR, `${shotFrames[i]!.shot}-${String(shotFrames[i]!.frame).padStart(3, '0')}.png`),
      Buffer.from(url.split(',')[1]!, 'base64'),
    ),
  )
  await app.close()
  const labels = JSON.parse(readFileSync(SHOT_LABELS, 'utf8')) as Record<string, string[]>
  report('s5-shots.json', { cast, labels })
  expect(Object.keys(cast).sort()).toEqual(sample.cut.shots.map((s) => s.shotId).sort())
  expect(cast).toEqual(labels)
})
