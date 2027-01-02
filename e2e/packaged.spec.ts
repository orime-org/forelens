import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'
import { LANG } from './text.js'

// The app as users have it, installed from what is published: FORELENS_APP is the program to start.
const installed = process.env['FORELENS_APP']
test.skip(!installed, 'FORELENS_APP names no installed app')

test('opens as it is installed and shows the sample film', async () => {
  test.setTimeout(120_000)
  const userData = mkdtempSync(join(tmpdir(), 'forelens-installed-'))
  const app = await electron.launch({
    executablePath: installed!,
    // As users start it: Playwright turns the sandbox off on Linux unless told otherwise.
    chromiumSandbox: true,
    args: [`--lang=${LANG}`, `--user-data-dir=${userData}`],
    env: { ...process.env, HOME: userData, USERPROFILE: userData },
  })
  const win = await app.firstWindow()
  const errors: string[] = []
  win.on('pageerror', (e) => errors.push(e.message))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.setAudioMuted(true)))
  const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')) as { version: string }
  expect(await app.evaluate(({ app: a }) => [a.isPackaged, a.getVersion()])).toEqual([true, version])
  await win.getByTestId('setup-sample').click()
  await win.getByTestId('scene-reading').click()
  const viewer = win.getByTestId('viewer')
  await expect(viewer).toBeVisible()
  // An empty view makes a picture of about 4 KB, the room one of more than 20.
  const shot = async (): Promise<number> => (await viewer.screenshot({ path: `test-results/installed-${process.platform}.png` })).length
  await expect.poll(shot, { timeout: 60_000 }).toBeGreaterThan(12_000)
  await win.screenshot({ path: `test-results/installed-window-${process.platform}.png` })
  expect(existsSync(join(userData, 'settings.json'))).toBe(true)
  expect(errors).toEqual([])
  await app.close()
})
