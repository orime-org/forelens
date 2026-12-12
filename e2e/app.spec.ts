import { _electron as electron, expect, test } from '@playwright/test'

test('opens the main window with a 3D viewport and the preload bridge', async () => {
  const app = await electron.launch({ args: ['.'] })
  const errors: string[] = []
  const win = await app.firstWindow()
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  win.on('pageerror', (e) => errors.push(e.message))
  await expect(win).toHaveTitle('ForeLens')
  await expect(win.getByTestId('viewport')).toBeVisible()
  expect(await win.evaluate(() => (window as unknown as { forelens?: { version: number } }).forelens?.version)).toBe(1)
  expect(errors).toEqual([])
  await app.close()
})
