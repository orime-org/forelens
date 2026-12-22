import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

// The next folder the system's folder picker returns.
const pickFolder = async (app: ElectronApplication, path: string): Promise<void> => {
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as typeof dialog.showOpenDialog
  }, path)
}

// The next path the system's save dialog returns; the options it was opened with are kept for `newDialogOptions`.
const nameNew = async (app: ElectronApplication, path: string): Promise<void> => {
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = (async (_win: unknown, options: Electron.SaveDialogOptions) => {
      ;(globalThis as { newDialogOptions?: unknown }).newDialogOptions = options
      return { canceled: false, filePath: p }
    }) as typeof dialog.showSaveDialog
  }, path)
}
const newDialogOptions = (app: ElectronApplication): Promise<Electron.SaveDialogOptions> =>
  app.evaluate(() => (globalThis as { newDialogOptions?: Electron.SaveDialogOptions }).newDialogOptions!)

// Home, then Open on the folder the picker returns, or New on the path the save dialog returns.
const fromHome = async (app: ElectronApplication, win: Page, action: 'project-open' | 'project-new', folder: string): Promise<void> => {
  await win.getByTestId('page-home').click()
  await (action === 'project-new' ? nameNew : pickFolder)(app, folder)
  await win.getByTestId('home').getByTestId(action).click()
}

// Exports camera A of the open scene and returns where the file was saved.
const exportCamera = async (win: Page): Promise<string> => {
  await win.getByTestId('export').click()
  await win.getByTestId('export-cam-a').click()
  await expect(win.getByTestId('export-result')).toContainText(t('export.done', { file: '' }).trim(), { timeout: 120_000 })
  return (await win.getByTestId('export-result').getAttribute('title'))!
}

const mp4s = (root: string): string[] => (existsSync(join(root, 'exports')) ? readdirSync(join(root, 'exports')).filter((f) => f.endsWith('.mp4')) : [])

test('a damaged project database still opens the window and says the scene could not be opened', async () => {
  const root = seededProject()
  writeFileSync(join(root, 'forelens.db'), 'not a database')
  const { app, win } = await launch({ project: root, ready: false })
  await expect(win.getByTestId('load-error')).toContainText(t('project.loadFailed'))
  await app.close()
})

test('a missing sound file leaves the scene open and marks the clip on the timeline', async () => {
  const root = seededProject()
  rmSync(join(root, 'audio', 'letter-rustle.wav'))
  const { app, win } = await launch({ project: root })
  await expect(win.locator('.timeline-block.missing')).toHaveText(t('timeline.soundMissing', { sound: 'letter-rustle' }))
  await app.close()
})

test('a new film opens again after a restart, and Open switches to another project folder', async () => {
  const { app, win, userData } = await launch()
  const film = join(mkdtempSync(join(tmpdir(), 'forelens-film-')), 'my-film')
  await fromHome(app, win, 'project-new', film)
  await expect(win.getByTestId('viewer')).toBeVisible()
  await expect.poll(() => existsSync(join(film, 'project.json'))).toBe(true)
  await app.close()

  const again = await launch({ userData, resume: true })
  expect(await exportCamera(again.win)).toContain('my-film')
  const other = seededProject('other-film')
  await fromHome(again.app, again.win, 'project-open', other)
  await expect(again.win.getByTestId('viewer')).toBeVisible()
  expect(await exportCamera(again.win)).toContain('other-film')
  await again.app.close()
})

test('the load error page offers Open, and the project opened from there is the one the next launch opens', async () => {
  const good = seededProject('good-film')
  const first = await launch({ project: good })
  await first.app.close()
  writeFileSync(join(good, 'forelens.db'), 'not a database')
  const broken = await launch({ userData: first.userData, ready: false })
  await expect(broken.win.getByTestId('load-error')).toBeVisible()
  const other = seededProject('other-film')
  await pickFolder(broken.app, other)
  await broken.win.getByTestId('load-error').getByTestId('project-open').click()
  await expect(broken.win.getByTestId('viewer')).toBeVisible()
  await broken.app.close()
  const again = await launch({ userData: first.userData, resume: true })
  await expect(again.win.getByTestId('topbar-name')).toContainText('other-film')
  await again.app.close()
})

test('a remembered project folder that is gone is reported, not recreated', async () => {
  const film = seededProject()
  const first = await launch({ project: film })
  await first.app.close()
  rmSync(film, { recursive: true })
  const again = await launch({ userData: first.userData, ready: false })
  await expect(again.win.getByTestId('load-error')).toContainText(t('project.problem.moved', { path: film }))
  await expect(again.win.getByTestId('load-error')).not.toContainText('Error invoking')
  expect(existsSync(film)).toBe(false)
  await again.app.close()
})

test('New asks for a project name in the projects folder and makes the project a folder of that name', async () => {
  const { app, win, userData } = await launch({ lang: 'zh-CN' })
  const projects = join(userData, 'home', 'ForeLens')
  mkdirSync(join(projects, '未命名项目'), { recursive: true })
  await fromHome(app, win, 'project-new', join(projects, 'Rooftop'))
  await expect(win.getByTestId('topbar-name')).toContainText('Rooftop')
  await expect.poll(() => existsSync(join(projects, 'Rooftop', 'project.json'))).toBe(true)
  await expect(win.locator('.scene-chip:not([data-testid="scene-film"])')).toHaveText([t('scene.numbered', { n: 1 })])
  const options = await newDialogOptions(app)
  expect(options.defaultPath).toBe(join(projects, '未命名项目 2'))
  expect(options.nameFieldLabel).toBe('项目名称：')
  expect(options.buttonLabel).toBe('创建')
  expect(options.showsTagField).toBe(false)
  await app.close()
})

test('New refuses a folder that already holds other files, in the language of the interface', async () => {
  const { app, win } = await launch({ lang: 'zh-CN' })
  const folder = mkdtempSync(join(tmpdir(), 'forelens-busy-'))
  writeFileSync(join(folder, 'notes.txt'), 'mine')
  await fromHome(app, win, 'project-new', folder)
  await expect(win.getByTestId('project-error')).toHaveText(`${basename(folder)} 不是空文件夹，请选择或新建一个空文件夹。`)
  // The status line names the folder; the full path reads on hover.
  await expect(win.getByTestId('project-error')).toHaveAttribute('title', `${folder} 不是空文件夹，请选择或新建一个空文件夹。`)
  expect(readdirSync(folder)).toEqual(['notes.txt'])
  await app.close()
})

test('an export started before switching projects is saved into the project it started in', async () => {
  const root = seededProject('first-film')
  const { app, win } = await launch({ project: root })
  await win.getByTestId('export').click()
  await win.getByTestId('export-cut').click()
  const other = seededProject('other-film')
  await fromHome(app, win, 'project-open', other)
  await expect(win.getByTestId('topbar-name')).toContainText('other-film')
  await expect.poll(() => mp4s(root).length, { timeout: 120_000 }).toBe(1)
  expect(mp4s(other)).toEqual([])
  await app.close()
})

test('New on the name of an existing file says the project could not be created, in the language of the interface', async () => {
  const { app, win } = await launch({ lang: 'zh-CN' })
  const file = join(mkdtempSync(join(tmpdir(), 'forelens-file-')), 'Rooftop')
  writeFileSync(file, 'mine')
  await fromHome(app, win, 'project-new', file)
  await expect(win.getByTestId('project-error')).toContainText('无法在 Rooftop 新建项目。')
  expect(readFileSync(file, 'utf8')).toBe('mine')
  await app.close()
})

test('New accepts a folder that holds only files the system wrote there', async () => {
  const { app, win } = await launch()
  const folder = mkdtempSync(join(tmpdir(), 'forelens-dsstore-'))
  writeFileSync(join(folder, '.DS_Store'), '')
  await fromHome(app, win, 'project-new', folder)
  await expect(win.getByTestId('viewer')).toBeVisible()
  await expect.poll(() => existsSync(join(folder, 'project.json'))).toBe(true)
  await app.close()
})

test('Open on a project that cannot be read keeps the open project and is not remembered', async () => {
  const good = seededProject('good-film')
  const first = await launch({ project: good })
  const broken = seededProject('broken-film')
  const scene = join(broken, 'scenes', 'reading', 'scene.json')
  writeFileSync(scene, readFileSync(scene, 'utf8').replace('"cam-a"', '"Cam A"'))
  await fromHome(first.app, first.win, 'project-open', broken)
  await expect(first.win.getByTestId('project-error')).toContainText(t('project.problem.unreadable', { path: 'broken-film' }))
  await expect(first.win.getByTestId('project-error')).toContainText('cameras')
  await first.win.getByTestId('project-card-current').click()
  await expect(first.win.getByTestId('topbar-name')).toContainText('good-film')
  await first.app.close()
  const again = await launch({ userData: first.userData, resume: true })
  await expect(again.win.getByTestId('topbar-name')).toContainText('good-film')
  await again.app.close()
})

test('a project saved by a newer ForeLens asks the user to update', async () => {
  const root = seededProject()
  const first = await launch({ project: root })
  await first.app.close()
  const db = new DatabaseSync(join(root, 'forelens.db'))
  db.prepare('update meta set value = value + 1 where key = ?').run('schema_version')
  db.close()
  const { app, win } = await launch({ userData: first.userData, ready: false })
  await expect(win.getByTestId('load-error')).toContainText(t('project.problem.newerVersion', { path: '' }).trim())
  await app.close()
})

test('when the switch cannot be remembered, the window keeps the open project and exports into it', async () => {
  const root = seededProject('kept-film')
  const { app, win, userData } = await launch({ project: root })
  const film = join(mkdtempSync(join(tmpdir(), 'forelens-unsaved-')), 'film')
  // A folder where settings.json goes makes remembering the new project fail.
  rmSync(join(userData, 'settings.json'), { force: true })
  mkdirSync(join(userData, 'settings.json'))
  await fromHome(app, win, 'project-new', film)
  await expect(win.getByTestId('project-error')).toBeVisible()
  await expect(win.getByTestId('project-error')).not.toContainText('Error invoking')
  await win.getByTestId('project-card-current').click()
  expect(await exportCamera(win)).toContain('kept-film')
  await app.close()
})

test('New on a folder that cannot be written says the project could not be created', async () => {
  const { app, win } = await launch()
  const folder = mkdtempSync(join(tmpdir(), 'forelens-locked-'))
  chmodSync(folder, 0o555)
  await fromHome(app, win, 'project-new', folder)
  await expect(win.getByTestId('project-error')).toContainText(t('project.problem.notCreated', { path: basename(folder) }))
  await win.getByTestId('project-card-sample').click()
  await expect(win.getByTestId('viewer')).toBeVisible()
  chmodSync(folder, 0o755)
  expect(readdirSync(folder)).toEqual([])
  await app.close()
})
