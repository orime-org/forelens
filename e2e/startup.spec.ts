import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

test('the first launch asks for the settings of the whole app, then opens Home, and later launches go straight to Home', async () => {
  const first = await launch({ ready: false })
  await expect(first.win.getByTestId('setup-start')).toBeVisible()
  await expect(first.win.getByTestId('worker-pick')).toHaveCount(0)
  await first.win.getByTestId('gateway-key').fill('test-key')
  await first.win.getByTestId('setup-start').click()
  await expect(first.win.getByTestId('home')).toBeVisible()
  await expect(first.win.getByTestId('setup-start')).toBeHidden()
  const saved = JSON.parse(readFileSync(join(first.userData, 'settings.json'), 'utf8')) as { setupDone: boolean }
  expect(saved).toMatchObject({ setupDone: true })
  // The gateway key is kept encrypted in a file of its own, never in the settings file.
  expect(readFileSync(join(first.userData, 'settings.json'), 'utf8')).not.toContain('test-key')
  await first.app.close()

  const again = await launch({ userData: first.userData, ready: false })
  await expect(again.win.getByTestId('home')).toBeVisible()
  await expect(again.win.getByTestId('setup-start')).toBeHidden()
  await again.app.close()
})

test('Look at the sample first opens the sample film from the first-run dialog', async () => {
  const { app, win } = await launch({ ready: false })
  await win.getByTestId('setup-sample').click()
  await expect(win.getByTestId('topbar-name')).toContainText(t('sample.title'))
  await expect(win.getByTestId('viewer')).toBeVisible()
  await app.close()
})

test('a remembered project opens straight away without the first-run dialog', async () => {
  const { app, win } = await launch({ project: seededProject('remembered-film') })
  await expect(win.getByTestId('topbar-name')).toContainText('remembered-film')
  await expect(win.getByTestId('setup-start')).toBeHidden()
  await app.close()
})

test('a remembered project that cannot be opened shows the load error, and Back to Home leaves it', async () => {
  const root = seededProject()
  const first = await launch({ project: root })
  await first.app.close()
  rmSync(root, { recursive: true })
  const { app, win } = await launch({ userData: first.userData, ready: false })
  await expect(win.getByTestId('load-error')).toBeVisible()
  await win.getByTestId('back-home').click()
  await expect(win.getByTestId('home')).toBeVisible()
  await expect(win.getByTestId('load-error')).toBeHidden()
  await app.close()
})

test('a second start ends by itself and leaves the first window as it is', async () => {
  const { app, userData } = await launch({ fresh: true, ready: false })
  const second = spawnSync(createRequire(import.meta.url)('electron') as string, ['.', `--user-data-dir=${userData}`], { timeout: 20_000 })
  expect(second.signal).toBeNull()
  expect(second.status).toBe(0)
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  await app.close()
})
