import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { readingSample } from '../src/shared/samples/reading.js'
import type { SceneBundle } from '../src/shared/scene-file.js'
import { seedProject } from '../src/main/scene-store.js'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test'
import { LANG } from './text.js'

export const REPORT_DIR = 'test-results/spikes'
const AGENT_BIN = join(import.meta.dirname, 'fixtures', 'agent-bin')
export const AUDIBLE = process.env.FORELENS_AUDIBLE === '1'

// A real project folder named `name` with the reading scene (or another), as the app's New Project writes it, in a fresh temporary
// folder.
export function seededProject(name = 'reading', scene: SceneBundle = readingSample()): string {
  const root = join(mkdtempSync(join(tmpdir(), 'forelens-film-')), name)
  seedProject(root, scene)
  return root
}

type Launched = { app: ElectronApplication; win: Page; userData: string; errors: string[] }
interface Options {
  userData?: string
  lang?: string
  ready?: boolean
  project?: string
  resume?: boolean
  scene?: string
  // A case that changes the app's main process or the page's clock in ways a restart does not undo gets an app of its own.
  fresh?: boolean
}

// Starts the built app with its own user data folder. Console errors and page errors are collected in `errors`.
async function start(userData: string, lang: string, e2e: boolean): Promise<Launched> {
  // The run's home is inside its user data folder, so the default projects folder (~/ForeLens) is never made in the
  // real home. os.homedir() reads HOME on macOS and Linux and USERPROFILE on Windows.
  const home = join(userData, 'home')
  mkdirSync(home, { recursive: true })
  // A stand-in `claude` comes first on PATH, so the director answers without the user's own account.
  const env = { ...process.env, PATH: [AGENT_BIN, process.env['PATH']].join(delimiter), HOME: home, USERPROFILE: home, ...(e2e ? { FORELENS_E2E: '1' } : {}) }
  const app = await electron.launch({ args: ['.', `--lang=${lang}`, `--user-data-dir=${userData}`], env, colorScheme: null })
  const win = await app.firstWindow()
  // Automated runs stay silent, as Playwright's own Chromium launch does with --mute-audio. FORELENS_AUDIBLE=1 is the
  // one manual run that plays through the real output, to record the latency the system reports for it.
  if (!AUDIBLE) await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.setAudioMuted(true)))
  const errors: string[] = []
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  win.on('pageerror', (e) => errors.push(e.message))
  return { app, win, userData, errors }
}

// One app stays open for the whole run, so the window does not come and go for every case; `close()` on it does
// nothing, and the run's end closes it.
let shared: (Launched & { home: string }) | undefined
const keptOpen = (app: ElectronApplication): ElectronApplication =>
  new Proxy(app, {
    get: (target, name) => {
      if (name === 'close') return async (): Promise<void> => undefined
      const value: unknown = Reflect.get(target, name, target)
      return typeof value === 'function' ? (value as (...a: unknown[]) => unknown).bind(target) : value
    },
  })

// The app as a case starts from: the sample film open on its reading scene (`scene` picks another), unless asked
// otherwise: `resume` expects the project the last run remembered; `project` starts with that folder remembered, as
// after it was opened before; `ready: false` expects no stage (first run, home, a load error). Cases with their own
// user data folder or language, or `fresh`, start an app of their own; the rest share the one kept open, started
// again from the settings a first start reads.
export async function launch(options: Options = {}): Promise<Launched> {
  let launched: Launched
  const remembered = options.project ? JSON.stringify({ language: null, theme: 'system', lastProject: options.project, setupDone: true }) : null
  if (options.fresh || options.userData || options.lang) {
    const userData = options.userData ?? mkdtempSync(join(tmpdir(), 'forelens-'))
    // The app kept open holds its user data folder: a start on the same one needs it closed.
    if (shared?.userData === userData) {
      await shared.app.close()
      shared = undefined
    }
    if (options.project) {
      const file = join(userData, 'settings.json')
      const before = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as object) : { language: null, theme: 'system' }
      writeFileSync(file, JSON.stringify({ ...before, lastProject: options.project, setupDone: true }))
    }
    launched = await start(userData, options.lang ?? LANG, false)
  } else {
    if (!shared) {
      const started = await start(mkdtempSync(join(tmpdir(), 'forelens-')), LANG, true)
      await started.win.waitForLoadState()
      shared = { ...started, home: started.win.url() }
    }
    const { app, win, userData } = shared
    await app.evaluate(
      (_electron, settings) => (globalThis as unknown as { forelensRestart: (s: string | null) => void }).forelensRestart(settings),
      remembered,
    )
    shared.errors.length = 0
    // Back to the app's own page: a case may have taken the window to another (the measuring page).
    await win.goto(shared.home)
    // The default projects folder is emptied, as a new user data folder would have it, once the app has closed the
    // project in it: Windows does not delete a folder in use.
    rmSync(join(userData, 'home'), { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    mkdirSync(join(userData, 'home'), { recursive: true })
    launched = { app: keptOpen(app), win, userData, errors: shared.errors }
  }
  const { win } = launched
  if (options.ready !== false) {
    if (!options.project && !options.resume) {
      const setup = win.getByTestId('setup-sample')
      const sample = win.getByTestId('project-card-sample')
      await expect(setup.or(sample).first()).toBeVisible()
      await ((await setup.isVisible()) ? setup : sample).click()
      // The sample opens on its first scene; the spikes and most cases measure the reading scene.
      await win.getByTestId(`scene-${options.scene ?? 'reading'}`).click()
    }
    await expect(win.getByTestId('viewer')).toBeVisible()
  }
  return launched
}

export function report(name: string, data: unknown): void {
  mkdirSync(REPORT_DIR, { recursive: true })
  writeFileSync(join(REPORT_DIR, name), JSON.stringify(data, null, 2))
  console.log(`${name}: ${JSON.stringify(data)}`)
}
