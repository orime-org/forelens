import { expect, test } from '@playwright/test'
import { readingSample } from '../src/shared/samples/reading.js'
import { launch, report } from './launch.js'
import { openMeasurePage } from './measure-page.js'

test('S1: a frame reached by scrubbing is byte-identical to the same exported frame', async () => {
  test.setTimeout(180_000)
  const { app, win } = await launch()
  await openMeasurePage(win)
  // Every cut, the frame before it, and frames inside shots.
  const cuts = readingSample().cut.shots.map((s) => s.startFrame)
  const targets = [...new Set([...cuts, ...cuts.map((f) => f - 1), 37, 100, 200, 239])].filter((f) => f >= 0).sort((a, b) => a - b)
  const results = (await win.evaluate(
    (t) => (window as unknown as { forelensMeasure: { s1(t: number[], n: number, seed: number): Promise<unknown> } }).forelensMeasure.s1(t, 20, 1234),
    targets,
  )) as { frame: number; differingPixels: number; matricesEqual: boolean }[]
  report('s1-pixels.json', results)
  for (const r of results) {
    expect(r.differingPixels, `frame ${r.frame}`).toBe(0)
    expect(r.matricesEqual, `frame ${r.frame}`).toBe(true)
  }
  await app.close()
})

test('S1: scrubbing for 10 s with every camera and every person of the reading scene stays smooth', async () => {
  test.setTimeout(120_000)
  const { app, win } = await launch()
  const sample = readingSample()
  const people = Object.values(sample.scene.entities).filter((e) => e.kind === 'character').length
  // Scrub from inside the page: on every displayed frame, record how many stage repaints had happened, then move
  // the pointer one step through the timeline's own handler. Input then arrives at display rate, so a displayed
  // frame without a new picture is the stage falling behind.
  // The drag starts with a real press on the ruler, as a user's does; the timeline follows moves only after that press.
  const ruler = (await win.getByTestId('timeline-lanes').boundingBox())!
  await win.mouse.move(ruler.x + 1, ruler.y + 8)
  await win.mouse.down()
  const { frames, idleFrames } = await win.evaluate(
    () =>
      new Promise<{ frames: { t: number; draws: number }[]; idleFrames: number }>((done) => {
        const lanes = document.querySelector('[data-testid="timeline-lanes"]')!
        const box = lanes.getBoundingClientRect()
        const frames: { t: number; draws: number }[] = []
        let idleFrames = -1
        let first = 0
        let step = 0
        const tick = (t: number): void => {
          frames.push({ t, draws: performance.getEntriesByName('forelens-draw').length })
          first ||= t
          if (t - first < 1000) return void requestAnimationFrame(tick)
          if (idleFrames < 0) idleFrames = frames.length
          if (t - first > 11_000) return done({ frames, idleFrames })
          const phase = (step++ % 240) / 240
          const x = phase < 0.5 ? phase * 2 : 2 - phase * 2
          lanes.dispatchEvent(
            new PointerEvent('pointermove', { bubbles: true, pointerId: 1, buttons: 1, clientX: box.x + 1 + x * (box.width - 2), clientY: box.y + 8 }),
          )
          requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }),
  )
  await win.mouse.up()
  const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!
  const p95 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)]!
  const gaps = (xs: { t: number }[]): number[] => xs.slice(1).map((f, i) => f.t - xs[i]!.t)
  const refreshMs = median(gaps(frames.slice(0, idleFrames)))
  const drag = frames.slice(idleFrames)
  // A displayed frame shows a new picture when the stage repainted since the previous displayed frame.
  const pictures = drag.filter((f, i) => i > 0 && f.draws > drag[i - 1]!.draws)
  const fps = (ms: number): number => Math.round((1000 / ms) * 10) / 10
  const result = {
    cameras: sample.cameras.length,
    people,
    refreshHz: fps(refreshMs),
    displayedFrames: drag.length,
    newPictures: pictures.length,
    medianPictureFps: fps(median(gaps(pictures))),
    worst5PercentPictureFps: fps(p95(gaps(pictures))),
    droppedFrames: gaps(drag).filter((g) => g > refreshMs * 1.5).length,
  }
  report('s1-fps.json', result)
  expect(result.newPictures).toBeGreaterThan(100)
  expect(result.medianPictureFps).toBeGreaterThanOrEqual(30)
  await app.close()
})
