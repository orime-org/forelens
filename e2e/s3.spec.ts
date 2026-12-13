import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { readingSample } from '../src/shared/samples/reading.js'
import { launch, report } from './launch.js'
import { openMeasurePage } from './measure-page.js'
const FRAME_MS = 1000 / 24
// Each sample clip opens with a pulse at its first frame.
const PULSE_FRAMES = readingSample().sounds.map((s) => s.startFrame).sort((a, b) => a - b)

test('S3: after a scrub, each clip starts within one frame of its first frame', async () => {
  test.setTimeout(120_000)
  const { app, win } = await launch()
  await openMeasurePage(win)
  const fromFrames = [80, 70, 83, 60, 115, 100, 119, 90]
  const result = (await win.evaluate(
    (f) => (window as unknown as { forelensMeasure: { s3(f: number[]): Promise<unknown> } }).forelensMeasure.s3(f),
    fromFrames,
  )) as { trials: { scheduleErrorMs: number; pictureErrorMs: number }[] }
  report('s3-live.json', result)
  for (const trial of result.trials) {
    expect(Math.abs(trial.scheduleErrorMs)).toBeLessThan(FRAME_MS)
    expect(Math.abs(trial.pictureErrorMs)).toBeLessThan(FRAME_MS)
    // The picture follows the sound that is being heard, so it is never ahead of it beyond clock rounding.
    expect(trial.pictureErrorMs).toBeGreaterThan(-5)
  }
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

interface Streams {
  video: number
  audio: number
  videoStart: number
  audioStart: number
  audioCodec: string
}

function streams(file: string): Streams {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,duration,start_time', '-of', 'json', file], { encoding: 'utf8' })
  const all = (JSON.parse(out) as { streams: { codec_type: string; codec_name: string; duration: string; start_time: string }[] }).streams
  const of = (type: string) => all.find((s) => s.codec_type === type)!
  return {
    video: Number(of('video').duration),
    audio: Number(of('audio').duration),
    videoStart: Number(of('video').start_time),
    audioStart: Number(of('audio').start_time),
    audioCodec: of('audio').codec_name,
  }
}

test('S3: the exported file carries the mixed sound in step with the picture', async () => {
  test.setTimeout(180_000)
  const { app, win } = await launch()
  await win.getByTestId('export').click()
  await win.getByTestId('export-cut').click()
  const result = win.getByTestId('export-result')
  await expect(result).toContainText('Saved', { timeout: 120_000 })
  const file = (await result.getAttribute('title'))!
  const info = streams(file)
  // Pulse times count from the audio stream's first sample; the file places that sample at audioStart and the
  // first picture at videoStart.
  const pulses = pulseTimes(file)
  const errorsMs = PULSE_FRAMES.map((f, i) => Math.round(((pulses[i] ?? NaN) + info.audioStart - info.videoStart - f / 24) * 1e6) / 1e3)
  report('s3-export.json', { pulses, errorsMs, ...info })
  expect(pulses).toHaveLength(PULSE_FRAMES.length)
  for (const e of errorsMs) expect(Math.abs(e)).toBeLessThan(FRAME_MS)
  expect(Math.abs(info.audio - info.video)).toBeLessThan(FRAME_MS / 1000)
  await app.close()
})
