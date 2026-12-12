import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { _electron as electron, expect, test } from '@playwright/test'

const REPORT_DIR = 'test-results/spikes'

async function launch(userData: string) {
  const app = await electron.launch({ args: ['.', '--lang=en-US', `--user-data-dir=${userData}`], colorScheme: null })
  const win = await app.firstWindow()
  await expect(win.getByTestId('viewer')).toBeVisible()
  return { app, win }
}

function report(name: string, data: unknown): void {
  mkdirSync(REPORT_DIR, { recursive: true })
  writeFileSync(join(REPORT_DIR, name), JSON.stringify(data, null, 2))
  console.log(`${name}: ${JSON.stringify(data)}`)
}

test('S1: a frame reached by scrubbing is byte-identical to the same exported frame', async () => {
  test.setTimeout(180_000)
  const { app, win } = await launch(mkdtempSync(join(tmpdir(), 'forelens-s1-')))
  await win.goto(pathToFileURL(join(process.cwd(), 'out/renderer/measure.html')).href)
  await win.waitForFunction(() => 'forelensMeasure' in window)
  const targets = [0, 37, 71, 72, 84, 119, 120, 179, 200, 239]
  const results = await win.evaluate(
    (t) => (window as unknown as { forelensMeasure: { s1(t: number[], n: number, seed: number): Promise<unknown> } }).forelensMeasure.s1(t, 20, 1234),
    targets,
  )
  report('s1-pixels.json', results)
  for (const r of results as { frame: number; differingPixels: number; matricesEqual: boolean }[]) {
    expect(r.differingPixels, `frame ${r.frame}`).toBe(0)
    expect(r.matricesEqual, `frame ${r.frame}`).toBe(true)
  }
  await app.close()
})

for (const cameraCount of [4, 5, 6]) {
  test(`S1: scrubbing for 10 s with ${cameraCount} cameras and 3 people (white model)`, async () => {
    test.setTimeout(120_000)
    const userData = mkdtempSync(join(tmpdir(), 'forelens-fps-'))
    const first = await launch(userData)
    await first.app.close()
    const file = join(userData, 'projects', 'reading', 'scenes', 'reading', 'scene.json')
    const scene = JSON.parse(readFileSync(file, 'utf8')) as {
      cameras: { id: string; position: number[]; target: number[]; focalLength: number; sensor: string }[]
      entities: Record<string, { prefab: string; name: string }>
      startState: { transforms: Record<string, { position: number[]; yawDeg: number }> }
    }
    for (let i = scene.cameras.length; i < cameraCount; i++) {
      scene.cameras.push({ id: `cam-${String.fromCharCode(97 + i)}`, position: [-2 + i, 1.6, 3], target: [0.5, 1, 0.5], focalLength: 35, sensor: 'super35' })
    }
    scene.entities.mei = { prefab: 'lin', name: 'Mei' }
    scene.entities.tao = { prefab: 'lin', name: 'Tao' }
    scene.startState.transforms.mei = { position: [-0.5, 0, -0.8], yawDeg: 0 }
    scene.startState.transforms.tao = { position: [2, 0, 1], yawDeg: -90 }
    writeFileSync(file, JSON.stringify(scene))

    const { app, win } = await launch(userData)
    const lanes = (await win.getByTestId('timeline-lanes').boundingBox())!
    const y = lanes.y + lanes.height - 4
    await win.evaluate(() => performance.clearMarks('forelens-draw'))
    await win.mouse.move(lanes.x + 1, y)
    await win.mouse.down()
    const started = Date.now()
    let step = 0
    while (Date.now() - started < 10_000) {
      const phase = (step++ % 240) / 240
      const x = phase < 0.5 ? phase * 2 : 2 - phase * 2
      await win.mouse.move(lanes.x + 1 + x * (lanes.width - 2), y)
    }
    await win.mouse.up()
    const times = await win.evaluate(() => performance.getEntriesByName('forelens-draw').map((e) => e.startTime))
    const intervals = times.slice(1).map((t, i) => t - times[i]!).sort((a, b) => a - b)
    const fps = (ms: number): number => Math.round((1000 / ms) * 10) / 10
    const result = {
      cameras: cameraCount,
      people: 3,
      draws: times.length,
      medianFps: fps(intervals[Math.floor(intervals.length / 2)]!),
      worst5PercentFps: fps(intervals[Math.floor(intervals.length * 0.95)]!),
    }
    report(`s1-fps-${cameraCount}cams.json`, result)
    expect(result.draws).toBeGreaterThan(100)
    await app.close()
  })
}
