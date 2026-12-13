import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test'

export const REPORT_DIR = 'test-results/spikes'
export const AUDIBLE = process.env.FORELENS_AUDIBLE === '1'

// Starts the built app with its own user data folder. Pass `ready: false` when the main screen is not expected.
// Console errors and page errors are collected in `errors`.
export async function launch(options: { userData?: string; lang?: string; ready?: boolean } = {}): Promise<{ app: ElectronApplication; win: Page; userData: string; errors: string[] }> {
  const userData = options.userData ?? mkdtempSync(join(tmpdir(), 'forelens-'))
  const app = await electron.launch({ args: ['.', `--lang=${options.lang ?? 'en-US'}`, `--user-data-dir=${userData}`], colorScheme: null })
  const win = await app.firstWindow()
  // Automated runs stay silent, as Playwright's own Chromium launch does with --mute-audio. FORELENS_AUDIBLE=1 is the
  // one manual run that plays through the real output, to record the latency the system reports for it.
  if (!AUDIBLE) await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.setAudioMuted(true)))
  const errors: string[] = []
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  win.on('pageerror', (e) => errors.push(e.message))
  if (options.ready !== false) await expect(win.getByTestId('viewer')).toBeVisible()
  return { app, win, userData, errors }
}

export function report(name: string, data: unknown): void {
  mkdirSync(REPORT_DIR, { recursive: true })
  writeFileSync(join(REPORT_DIR, name), JSON.stringify(data, null, 2))
  console.log(`${name}: ${JSON.stringify(data)}`)
}
