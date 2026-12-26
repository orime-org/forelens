import { execFileSync } from 'node:child_process'
import { arch, cpus, platform } from 'node:os'
import { expect, test } from '@playwright/test'
import { readingSample } from '../src/shared/samples/reading.js'
import { launch, report, seededProject } from './launch.js'
import { t } from './text.js'

function probe(file: string): { width: number; height: number; frameRate: string; frames: number; seconds: number } {
  const out = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-count_frames',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,r_frame_rate,nb_read_frames,duration',
      '-of',
      'json',
      file,
    ],
    { encoding: 'utf8' },
  )
  const s = (JSON.parse(out) as { streams: { width: number; height: number; r_frame_rate: string; nb_read_frames: string; duration: string }[] }).streams[0]!
  return { width: s.width, height: s.height, frameRate: s.r_frame_rate, frames: Number(s.nb_read_frames), seconds: Number(s.duration) }
}

// Spike S4 (design 6.7): how long a 1080p, 24 fps, 10 s export takes on this machine, one file per camera.
test('S4: exports the cut and one file per camera and records how long each takes', async () => {
  test.setTimeout(1_800_000)
  const { app, win } = await launch({ project: seededProject() })
  const gpu = await win.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown'
  })
  const exports: { target: string; exportSeconds: number; video: ReturnType<typeof probe> }[] = []
  // GitHub's Linux and Windows machines have no graphics card, and drawing by processor takes them about a minute a file:
  // a pull request exports the cut and one camera there, main exports them all.
  const cameras = readingSample().cameras.map((c) => c.id)
  const quick = process.env['GITHUB_EVENT_NAME'] === 'pull_request' && gpu.includes('SwiftShader')
  for (const target of ['cut', ...(quick ? cameras.slice(0, 1) : cameras)]) {
    await win.getByTestId('export').click()
    // Timed inside the page, from the click to the moment the export's result is shown, saved or failed.
    const timing = win.evaluate(
      (id) =>
        new Promise<{ ms: number; text: string }>((done) => {
          // The result line is removed when an export starts and comes back when it ends.
          let cleared = false
          let started = 0
          document.querySelector(`[data-testid="export-${id}"]`)!.addEventListener('click', () => (started = performance.now()), { capture: true, once: true })
          const observer = new MutationObserver(() => {
            const el = document.querySelector('[data-testid="export-result"]')
            if (!el) cleared = true
            else if (started && cleared) {
              observer.disconnect()
              done({ ms: performance.now() - started, text: el.textContent ?? '' })
            }
          })
          observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true })
        }),
      target,
    )
    await win.getByTestId(`export-${target}`).click()
    const result = win.getByTestId('export-result')
    const outcome = await timing
    expect(outcome.text, target).toContain(t('export.done', { file: '' }).trim())
    const took = outcome.ms / 1000
    const file = (await result.getAttribute('title'))!
    const video = probe(file)
    expect(video, target).toMatchObject({ width: 1920, height: 1080, frameRate: '24/1', frames: readingSample().scene.lengthFrames })
    exports.push({ target, exportSeconds: took, video })
  }
  await app.close()
  report(`s4-${platform()}.json`, { platform: platform(), arch: arch(), cpu: cpus()[0]?.model ?? 'unknown', cores: cpus().length, gpu, exports })
})
