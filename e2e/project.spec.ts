import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
