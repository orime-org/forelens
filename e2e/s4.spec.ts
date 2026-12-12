import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { arch, cpus, platform, tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

const REPORT_DIR = 'test-results/spikes'

// Spike S4 (design 6.7): how long a 1080p, 24 fps, 10 s export takes on this machine, one file per camera.
test('S4: exports one 10 s 1080p file per camera and records how long each takes', async () => {
  test.setTimeout(900_000)
  const app = await electron.launch({ args: ['.', '--lang=en-US', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'forelens-s4-'))}`], colorScheme: null })
  const win = await app.firstWindow()
  await expect(win.getByTestId('viewer')).toBeVisible()
  const gpu = await win.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'unknown'
  })
  const exports: { target: string; seconds: number }[] = []
  for (const target of ['cut', 'cam-a', 'cam-b', 'cam-c']) {
    await win.getByTestId('export').click()
    const started = Date.now()
    await win.getByTestId(`export-${target}`).click()
    await expect(win.getByTestId('export-result')).toContainText('Saved', { timeout: 600_000 })
    exports.push({ target, seconds: (Date.now() - started) / 1000 })
  }
  await app.close()
  const report = { platform: platform(), arch: arch(), cpu: cpus()[0]?.model ?? 'unknown', cores: cpus().length, gpu, videoSeconds: 10, exports }
  mkdirSync(REPORT_DIR, { recursive: true })
  writeFileSync(join(REPORT_DIR, `s4-${platform()}.json`), JSON.stringify(report, null, 2))
  console.log(`s4-${platform()}.json: ${JSON.stringify(report)}`)
})
