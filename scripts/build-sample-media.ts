// Writes the sample film's media into src/renderer/src/sample/media/: the final cut of each sample scene version that has
// a video, exported by the app's own exporter, and still pictures from its renderer. Run after `pnpm build:test`: node scripts/build-sample-media.ts
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { _electron as electron } from '@playwright/test'

const root = join(import.meta.dirname, '..')
const dir = join(root, 'src/renderer/src/sample/media')
const app = await electron.launch({ args: [root] })
try {
  const win = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.setAudioMuted(true)))
  await win.goto(pathToFileURL(join(root, 'out/renderer/measure.html')).href)
  await win.waitForFunction(() => 'forelensMeasure' in window)
  const files = await win.evaluate(() =>
    (window as unknown as { forelensMeasure: { sampleMedia(): Promise<Record<string, string>> } }).forelensMeasure.sampleMedia(),
  )
  mkdirSync(dir, { recursive: true })
  for (const [name, base64] of Object.entries(files)) writeFileSync(join(dir, name), Buffer.from(base64, 'base64'))
  console.log(`wrote ${Object.keys(files).length} files to ${dir}`)
} finally {
  await app.close()
}
