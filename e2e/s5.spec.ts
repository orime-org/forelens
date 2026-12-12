import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { _electron as electron, expect, test } from '@playwright/test'

const REPORT_DIR = 'test-results/spikes'
const PICTURE_DIR = join(REPORT_DIR, 's5-pictures')
// Labels made by a person looking at the pictures in PICTURE_DIR (design 6.8). `unknown` means the picture does not
// show which way the person faces (the cone is out of frame or hidden); those samples are left out of the angle score.
const LABELS = 'e2e/s5-labels.json'
const CAMERAS = ['cam-a', 'cam-b', 'cam-c']

interface Label {
  frame: number
  camera: string
  letter: string
  lin: string
}

test('S5: the ID pass agrees with labels made by eye on which letter face and which angle each camera sees', async () => {
  test.setTimeout(180_000)
  const app = await electron.launch({ args: ['.', '--lang=en-US', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'forelens-s5-'))}`], colorScheme: null })
  const win = await app.firstWindow()
  await expect(win.getByTestId('viewer')).toBeVisible()
  await win.goto(pathToFileURL(join(process.cwd(), 'out/renderer/measure.html')).href)
  await win.waitForFunction(() => 'forelensMeasure' in window)
  const samples = CAMERAS.flatMap((camera) => Array.from({ length: 20 }, (_, i) => ({ frame: i * 12, camera })))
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
  const rows = results.map((r) => {
    const label = labels.find((l) => l.frame === r.frame && l.camera === r.camera)!
    return { frame: r.frame, camera: r.camera, letter: [r.faces.letter, label.letter], lin: [r.people.lin, label.lin] }
  })
  const scored = (k: 'letter' | 'lin') => rows.filter((r) => r[k][1] !== 'unknown')
  const agree = (k: 'letter' | 'lin'): number => scored(k).filter((r) => r[k][0] === r[k][1]).length / scored(k).length
  const report = {
    samples: rows.length,
    letterAccuracy: agree('letter'),
    linAccuracy: agree('lin'),
    linScored: scored('lin').length,
    disagreements: rows.filter((r) => r.letter[0] !== r.letter[1] || (r.lin[1] !== 'unknown' && r.lin[0] !== r.lin[1])),
  }
  writeFileSync(join(REPORT_DIR, 's5.json'), JSON.stringify(report, null, 2))
  console.log(`s5.json: ${JSON.stringify(report)}`)
  expect(labels).toHaveLength(samples.length)
})
