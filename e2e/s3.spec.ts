import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { readingPulseFrames, readingSample } from '../src/shared/samples/reading.js'
import { AUDIBLE, launch, report } from './launch.js'
import { openMeasurePage } from './measure-page.js'
const FRAME_MS = 1000 / 24
// Each sample clip opens with a pulse at its first frame; the room tone also carries one every second.
const CLIP_STARTS = readingSample().sounds.map((s) => s.startFrame).sort((a, b) => a - b)
const PULSE_FRAMES = readingPulseFrames()
const defaultOutputLabel = async (): Promise<string> =>
  (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'audiooutput' && d.deviceId === 'default')?.label ?? ''

test('S3: after a scrub, clips that start and clips already playing are both within one frame of the picture', async () => {
  test.setTimeout(120_000)
  const { app, win } = await launch()
  await openMeasurePage(win)
  const deviceBefore = await win.evaluate(defaultOutputLabel)
  const fromFrames = [80, 70, 83, 60, 115, 100, 119, 90, 125, 128, 150]
  const result = (await win.evaluate(
    ([f, p]) => (window as unknown as { forelensMeasure: { s3(f: number[], p: number[]): Promise<unknown> } }).forelensMeasure.s3(f, p),
    [fromFrames, PULSE_FRAMES] as const,
  )) as { trials: { fromFrame: number; pulseFrame: number; scheduleErrorMs: number; clipStart: string | null }[]; outputLatency: number; outputTimestamp: AudioTimestamp }
  const deviceAfter = await win.evaluate(defaultOutputLabel)
  const { outputLatency, outputTimestamp, ...schedule } = result
  // The reported output latency is a reference for the device that played (design 6.6): only the audible run keeps it,
  // and a run where the system moved the output mid-way keeps neither device's figure. Schedule errors do not depend on it.
  if (AUDIBLE) report('s3-live-latency.json', deviceAfter === deviceBefore ? { device: deviceBefore, outputLatency, outputTimestamp } : { outputChanged: { from: deviceBefore, to: deviceAfter } })
  report('s3-live.json', schedule)
  // Both kinds of pulse are measured: a clip starting, and a marker inside the room tone already playing.
  expect(result.trials.some((t) => t.clipStart === null)).toBe(true)
  // From frame 150 the next pulse is the line's own marker at 154, inside a clip that started at 130.
  expect(result.trials.find((t) => t.fromFrame === 150)).toMatchObject({ pulseFrame: 154, clipStart: null })
  expect(result.trials.some((t) => t.clipStart !== null)).toBe(true)
  for (const trial of result.trials) expect(Math.abs(trial.scheduleErrorMs)).toBeLessThan(FRAME_MS)
  await app.close()
  if (AUDIBLE) expect(deviceAfter, 'the system output changed while playing, so the latency record is void: keep one output and run S3 again').toBe(deviceBefore)
})

test('S3: after a scrub in the app, the frame where a clip starts reaches the screen within one frame of its sound', async () => {
  test.setTimeout(120_000)
  const { app, win } = await launch()
  // Records, in the app itself: the AudioContext, every clip start, and the display refresh after each stage draw.
  await win.addInitScript(() => {
    const w = window as unknown as { __ctx: AudioContext; __starts: { when: number; offset: number }[]; __shown: { frame: number; at: number }[] }
    w.__starts = []
    w.__shown = []
    const Original = window.AudioContext
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options)
        w.__ctx = this
      }
    }
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (when?: number, offset?: number, duration?: number) {
      w.__starts.push({ when: when ?? 0, offset: offset ?? 0 })
      return start.call(this, when, offset, duration)
    }
    const mark = performance.mark.bind(performance)
    performance.mark = (name: string, options?: PerformanceMarkOptions) => {
      const entry = mark(name, options)
      if (name === 'forelens-draw') requestAnimationFrame((at) => w.__shown.push({ frame: options?.detail as number, at }))
      return entry
    }
  })
  await win.reload()
  await expect(win.getByTestId('viewer')).toBeVisible()
  const sample = readingSample()
  const length = sample.scene.lengthFrames
  const lanes = (await win.getByTestId('timeline-lanes').boundingBox())!
  const refreshMs = await win.evaluate(
    () =>
      new Promise<number>((done) => {
        const times: number[] = []
        const tick = (t: number): void => {
          times.push(t)
          if (times.length < 61) requestAnimationFrame(tick)
          else done((times.at(-1)! - times[0]!) / 60)
        }
        requestAnimationFrame(tick)
      }),
  )
  const trials: { fromFrame: number; pulseFrame: number; pictureErrorMs: number }[] = []
  for (const fromFrame of [80, 70, 83, 60, 115, 100, 119, 90]) {
    const pulseFrame = CLIP_STARTS.find((f) => f >= fromFrame)!
    await win.mouse.click(lanes.x + ((fromFrame + 0.5) / length) * lanes.width, lanes.y + 8)
    await expect(win.getByText(`Frame ${fromFrame}`, { exact: true })).toBeVisible()
    await win.evaluate(() => {
      const w = window as unknown as { __starts: unknown[]; __shown: unknown[] }
      w.__starts = []
      w.__shown = []
    })
    await win.getByTestId('play').click()
    await win.waitForFunction((f) => (window as unknown as { __shown: { frame: number }[] }).__shown.some((s) => s.frame >= f), pulseFrame)
    const measured = await win.evaluate(([f, refresh]) => {
      const w = window as unknown as { __ctx: AudioContext; __starts: { when: number; offset: number }[]; __shown: { frame: number; at: number }[] }
      // The clip that starts at the pulse frame begins at its first sample; clips already under way start part-way in.
      const when = Math.min(...w.__starts.filter((s) => s.offset === 0).map((s) => s.when))
      const out = w.__ctx.getOutputTimestamp()
      const atSpeakers = out.performanceTime! + (when - out.contextTime!) * 1000
      // The draw runs after the rendering update of the frame it was asked in, so the canvas is composited in the
      // next frame, which starts at the refresh recorded here and is on screen one refresh later.
      const shown = w.__shown.find((s) => s.frame >= f)!.at + refresh
      return shown - atSpeakers
    }, [pulseFrame, refreshMs] as const)
    await win.getByTestId('play').click()
    trials.push({ fromFrame, pulseFrame, pictureErrorMs: Math.round(measured * 1000) / 1000 })
  }
  // One refresh after the frame that composites the draw is the earliest moment the frame can be on screen; the
  // display's own latency after that is not measured.
  report('s3-app.json', { refreshMs, trials })
  for (const trial of trials) {
    expect(Math.abs(trial.pictureErrorMs), `from ${trial.fromFrame}`).toBeLessThan(FRAME_MS)
    expect(trial.pictureErrorMs, `from ${trial.fromFrame}`).toBeGreaterThan(-5)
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
