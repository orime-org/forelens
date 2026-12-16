import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { readingSample } from '../src/shared/samples/reading.js'
import type { SceneBundle } from '../src/shared/scene-file.js'
import { seedProject } from '../src/main/scene-store.js'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test'

export const REPORT_DIR = 'test-results/spikes'
export const AUDIBLE = process.env.FORELENS_AUDIBLE === '1'

// A real project folder named `name` with the reading scene (or another), as the app's New Project writes it, in a fresh temporary
// folder.
export function seededProject(name = 'reading', scene: SceneBundle = readingSample()): string {
  const root = join(mkdtempSync(join(tmpdir(), 'forelens-film-')), name)
  seedProject(root, scene)
  return root
}

// Starts the built app with its own user data folder and opens the sample film on its reading scene (`scene` picks
// another), unless asked otherwise: `resume` expects the project the last run remembered; `project`
// starts with that folder remembered, as after it was opened before; `ready: false` expects no stage (first run, home,
// a load error). Console errors and page errors are collected in `errors`.
export async function launch(options: { userData?: string; lang?: string; ready?: boolean; project?: string; resume?: boolean; scene?: string } = {}): Promise<{ app: ElectronApplication; win: Page; userData: string; errors: string[] }> {
  const userData = options.userData ?? mkdtempSync(join(tmpdir(), 'forelens-'))
  if (options.project) {
    const file = join(userData, 'settings.json')
    const before = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as object) : { language: null, theme: 'system' }
    writeFileSync(file, JSON.stringify({ ...before, lastProject: options.project, setupDone: true }))
  }
  // The run's home is inside its user data folder, so the default projects folder (~/ForeLens) is never made in the
  // real home. os.homedir() reads HOME on macOS and Linux and USERPROFILE on Windows.
  const home = join(userData, 'home')
  mkdirSync(home, { recursive: true })
  const app = await electron.launch({ args: ['.', `--lang=${options.lang ?? 'en-US'}`, `--user-data-dir=${userData}`], env: { ...process.env, HOME: home, USERPROFILE: home }, colorScheme: null })
  const win = await app.firstWindow()
  // Automated runs stay silent, as Playwright's own Chromium launch does with --mute-audio. FORELENS_AUDIBLE=1 is the
  // one manual run that plays through the real output, to record the latency the system reports for it.
  if (!AUDIBLE) await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.setAudioMuted(true)))
  const errors: string[] = []
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  win.on('pageerror', (e) => errors.push(e.message))
  if (options.ready !== false) {
    if (!options.project && !options.resume) {
      const setup = win.getByTestId('setup-sample')
      const sample = win.getByTestId('project-card-sample')
      await expect(setup.or(sample).first()).toBeVisible()
      await (await setup.isVisible() ? setup : sample).click()
      // The sample opens on its first scene; the spikes and most cases measure the reading scene.
      await win.getByTestId(`scene-${options.scene ?? 'reading'}`).click()
    }
    await expect(win.getByTestId('viewer')).toBeVisible()
  }
  return { app, win, userData, errors }
}

export function report(name: string, data: unknown): void {
  mkdirSync(REPORT_DIR, { recursive: true })
  writeFileSync(join(REPORT_DIR, name), JSON.stringify(data, null, 2))
  console.log(`${name}: ${JSON.stringify(data)}`)
}
