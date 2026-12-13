import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launch } from './launch.js'

const defaultProject = (userData: string): string => join(userData, 'projects', 'reading')

test('a damaged project database still opens the window and says the scene could not be opened', async () => {
  const first = await launch()
  await first.app.close()
  writeFileSync(join(defaultProject(first.userData), 'forelens.db'), 'not a database')
  const { app, win } = await launch({ userData: first.userData, ready: false })
  await expect(win.getByTestId('load-error')).toContainText('This scene could not be opened.')
  await app.close()
})

test('a missing sound file leaves the scene open and marks the clip on the timeline', async () => {
  const first = await launch()
  await first.app.close()
  rmSync(join(defaultProject(first.userData), 'audio', 'letter-rustle.wav'))
  const { app, win } = await launch({ userData: first.userData })
  await expect(win.locator('.timeline-block.missing')).toHaveText('letter-rustle (file missing)')
  await app.close()
})

test('a new film opens again after a restart, and Open switches to another project folder', async () => {
  const { app, win, userData } = await launch()
  const film = join(mkdtempSync(join(tmpdir(), 'forelens-film-')), 'my-film')
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
  }, film)
  await win.getByTestId('project-new').click()
  await expect(win.getByTestId('viewer')).toBeVisible()
  await expect.poll(() => existsSync(join(film, 'project.json'))).toBe(true)
  await app.close()

  const again = await launch({ userData })
  await again.win.getByTestId('export').click()
  await again.win.getByTestId('export-cam-a').click()
  await expect(again.win.getByTestId('export-result')).toContainText('Saved', { timeout: 120_000 })
  expect((await again.win.getByTestId('export-result').getAttribute('title'))!.includes('my-film')).toBe(true)

  await again.app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
  }, defaultProject(userData))
  await again.win.getByTestId('project-open').click()
  await expect(again.win.getByTestId('viewer')).toBeVisible()
  await again.win.getByTestId('export').click()
  await again.win.getByTestId('export-cam-a').click()
  await expect(again.win.getByTestId('export-result')).toContainText('Saved', { timeout: 120_000 })
  expect((await again.win.getByTestId('export-result').getAttribute('title'))!.includes(join('projects', 'reading'))).toBe(true)
  await again.app.close()
})

const pickFolder = async (app: Awaited<ReturnType<typeof launch>>['app'], path: string): Promise<void> => {
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as typeof dialog.showOpenDialog
  }, path)
}

test('the load error page offers Open, and the project opened from there is the one the next launch opens', async () => {
  const first = await launch()
  await first.app.close()
  const good = join(mkdtempSync(join(tmpdir(), 'forelens-good-')), 'film')
  const seed = await launch({ userData: first.userData })
  await pickFolder(seed.app, good)
  await seed.win.getByTestId('project-new').click()
  await expect(seed.win.getByTestId('viewer')).toBeVisible()
  await seed.app.close()
  writeFileSync(join(good, 'forelens.db'), 'not a database')
  const broken = await launch({ userData: first.userData, ready: false })
  await expect(broken.win.getByTestId('load-error')).toBeVisible()
  await pickFolder(broken.app, defaultProject(first.userData))
  await broken.win.getByTestId('project-open').click()
  await expect(broken.win.getByTestId('viewer')).toBeVisible()
  await broken.app.close()
  const again = await launch({ userData: first.userData })
  await expect(again.win.getByTestId('viewer')).toBeVisible()
  await again.app.close()
})

test('a remembered project folder that is gone is reported, not recreated', async () => {
  const { app, win, userData } = await launch()
  const film = join(mkdtempSync(join(tmpdir(), 'forelens-gone-')), 'film')
  await pickFolder(app, film)
  await win.getByTestId('project-new').click()
  await expect(win.getByTestId('viewer')).toBeVisible()
  await app.close()
  rmSync(film, { recursive: true })
  const again = await launch({ userData, ready: false })
  await expect(again.win.getByTestId('load-error')).toContainText(`${film} was moved or deleted.`)
  await expect(again.win.getByTestId('load-error')).not.toContainText('Error invoking')
  expect(existsSync(film)).toBe(false)
  await again.app.close()
})

test('New refuses a folder that already holds other files, in the language of the interface', async () => {
  const { app, win } = await launch({ lang: 'zh-CN' })
  const folder = mkdtempSync(join(tmpdir(), 'forelens-busy-'))
  writeFileSync(join(folder, 'notes.txt'), 'mine')
  await pickFolder(app, folder)
  await win.getByTestId('project-new').click()
  await expect(win.getByTestId('project-error')).toHaveText(`${basename(folder)} 不是空文件夹，请选择或新建一个空文件夹。`)
  // The status line names the folder; the full path reads on hover.
  await expect(win.getByTestId('project-error')).toHaveAttribute('title', `${folder} 不是空文件夹，请选择或新建一个空文件夹。`)
  expect(readdirSync(folder)).toEqual(['notes.txt'])
  await app.close()
})

test('New and Open wait while an export runs', async () => {
  const { app, win } = await launch()
  await win.getByTestId('export').click()
  await win.getByTestId('export-cut').click()
  await expect(win.getByTestId('project-new')).toBeDisabled()
  await expect(win.getByTestId('project-open')).toBeDisabled()
  await expect(win.getByTestId('export-result')).toContainText('Saved', { timeout: 120_000 })
  await expect(win.getByTestId('project-open')).toBeEnabled()
  await app.close()
})

test('New accepts a folder that holds only files the system wrote there', async () => {
  const { app, win } = await launch()
  const folder = mkdtempSync(join(tmpdir(), 'forelens-dsstore-'))
  writeFileSync(join(folder, '.DS_Store'), '')
  await pickFolder(app, folder)
  await win.getByTestId('project-new').click()
  await expect(win.getByTestId('viewer')).toBeVisible()
  await expect.poll(() => existsSync(join(folder, 'project.json'))).toBe(true)
  await app.close()
})

test('Open on a project that cannot be read keeps the open project and is not remembered', async () => {
  const first = await launch()
  const broken = join(mkdtempSync(join(tmpdir(), 'forelens-broken-')), 'film')
  await pickFolder(first.app, broken)
  await first.win.getByTestId('project-new').click()
  await expect(first.win.getByTestId('viewer')).toBeVisible()
  await pickFolder(first.app, defaultProject(first.userData))
  await first.win.getByTestId('project-open').click()
  await expect(first.win.getByTestId('viewer')).toBeVisible()
  const scene = join(broken, 'scenes', 'reading', 'scene.json')
  writeFileSync(scene, readFileSync(scene, 'utf8').replace('"cam-a"', '"Cam A"'))
  await pickFolder(first.app, broken)
  await first.win.getByTestId('project-open').click()
  await expect(first.win.getByTestId('project-error')).toContainText(`${basename(broken)} could not be read.`)
  await expect(first.win.getByTestId('project-error')).toContainText('cameras')
  await expect(first.win.getByTestId('viewer')).toBeVisible()
  await first.app.close()
  const again = await launch({ userData: first.userData })
  await expect(again.win.getByTestId('viewer')).toBeVisible()
  await again.app.close()
})

test('a project saved by a newer ForeLens asks the user to update', async () => {
  const first = await launch()
  await first.app.close()
  const db = new DatabaseSync(join(defaultProject(first.userData), 'forelens.db'))
  db.prepare('update meta set value = value + 1 where key = ?').run('schema_version')
  db.close()
  const { app, win } = await launch({ userData: first.userData, ready: false })
  await expect(win.getByTestId('load-error')).toContainText('was saved by a newer ForeLens. Update ForeLens to open it.')
  await app.close()
})

test('when the switch cannot be remembered, the window keeps the open project and exports into it', async () => {
  const { app, win, userData } = await launch()
  const film = join(mkdtempSync(join(tmpdir(), 'forelens-unsaved-')), 'film')
  await pickFolder(app, film)
  // A folder where settings.json goes makes remembering the new project fail.
  rmSync(join(userData, 'settings.json'), { force: true })
  mkdirSync(join(userData, 'settings.json'))
  await win.getByTestId('project-new').click()
  await expect(win.getByTestId('project-error')).toBeVisible()
  await expect(win.getByTestId('project-error')).not.toContainText('Error invoking')
  await win.getByTestId('export').click()
  await win.getByTestId('export-cam-a').click()
  await expect(win.getByTestId('export-result')).toContainText('Saved', { timeout: 120_000 })
  expect((await win.getByTestId('export-result').getAttribute('title'))!.includes(join('projects', 'reading'))).toBe(true)
  await app.close()
})


test('New on a folder that cannot be written says the project could not be created', async () => {
  const { app, win } = await launch()
  const folder = mkdtempSync(join(tmpdir(), 'forelens-locked-'))
  chmodSync(folder, 0o555)
  await pickFolder(app, folder)
  await win.getByTestId('project-new').click()
  await expect(win.getByTestId('project-error')).toContainText(`A new project could not be created in ${basename(folder)}.`)
  await expect(win.getByTestId('viewer')).toBeVisible()
  chmodSync(folder, 0o755)
  expect(readdirSync(folder)).toEqual([])
  await app.close()
})
