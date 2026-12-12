import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { _electron as electron, expect, test } from '@playwright/test'

const REPORT_DIR = 'test-results/spikes'
const FRAME_MS = 1000 / 24
// The sample clips start at these frames (src/shared/samples/reading.ts).
const PULSE_FRAMES = [0, 84, 120]

async function launch() {
  const app = await electron.launch({ args: ['.', '--lang=en-US', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'forelens-s3-'))}`], colorScheme: null })
  const win = await app.firstWindow()
  await expect(win.getByTestId('viewer')).toBeVisible()
  return { app, win }
}

function report(name: string, data: unknown): void {
  mkdirSync(REPORT_DIR, { recursive: true })
  writeFileSync(join(REPORT_DIR, name), JSON.stringify(data, null, 2))
  console.log(`${name}: ${JSON.stringify(data)}`)
}

test('S3: after a scrub, each clip starts within one frame of its first frame', async () => {
  test.setTimeout(120_000)
  const { app, win } = await launch()
  await win.goto(pathToFileURL(join(process.cwd(), 'out/renderer/measure.html')).href)
  await win.waitForFunction(() => 'forelensMeasure' in window)
  const fromFrames = [80, 70, 83, 60, 115, 100, 119, 90]
  const result = (await win.evaluate(
    (f) => (window as unknown as { forelensMeasure: { s3(f: number[]): Promise<unknown> } }).forelensMeasure.s3(f),
    fromFrames,
  )) as { trials: { errorMs: number }[] }
  report('s3-live.json', result)
  for (const trial of result.trials) expect(Math.abs(trial.errorMs)).toBeLessThan(FRAME_MS)
  await app.close()
})

// Times in seconds where the decoded audio first rises above half scale after at least 0.1 s of quiet.
function pulseTimes(file: string): number[] {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], { maxBuffer: 64 * 1024 * 1024 })
  const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
  const times: number[] = []
  let last = -1
  samples.forEach((x, i) => {
    const t = i / 48000
    if (Math.abs(x) > 0.5 && t - last > 0.1) times.push(t)
    if (Math.abs(x) > 0.5) last = t
  })
  return times
}

function streamDurations(file: string): { video: number; audio: number; audioCodec: string } {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,duration', '-of', 'json', file], { encoding: 'utf8' })
  const streams = (JSON.parse(out) as { streams: { codec_type: string; codec_name: string; duration: string }[] }).streams
  const of = (type: string) => streams.find((s) => s.codec_type === type)!
  return { video: Number(of('video').duration), audio: Number(of('audio').duration), audioCodec: of('audio').codec_name }
}

test('S3: the exported file carries the mixed sound in step with the picture', async () => {
  test.setTimeout(180_000)
  const { app, win } = await launch()
  await win.getByTestId('export').click()
  await win.getByTestId('export-cut').click()
  const result = win.getByTestId('export-result')
  await expect(result).toContainText('Saved', { timeout: 120_000 })
  const file = (await result.getAttribute('title'))!
  const pulses = pulseTimes(file)
  const errorsMs = PULSE_FRAMES.map((f, i) => Math.round(((pulses[i] ?? NaN) - f / 24) * 1e6) / 1e3)
  const durations = streamDurations(file)
  report('s3-export.json', { pulses, errorsMs, ...durations })
  expect(pulses).toHaveLength(PULSE_FRAMES.length)
  for (const e of errorsMs) expect(Math.abs(e)).toBeLessThan(FRAME_MS)
  expect(Math.abs(durations.audio - durations.video)).toBeLessThan(FRAME_MS / 1000)
  await app.close()
})
