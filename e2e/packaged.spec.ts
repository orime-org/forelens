import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication } from '@playwright/test'
import { LANG, t } from './text.js'

// The app as users have it, installed from what is published: FORELENS_APP is the program to start.
const installed = process.env['FORELENS_APP']
test.skip(!installed, 'FORELENS_APP names no installed app')

const open = async (...more: string[]): Promise<{ app: ElectronApplication; userData: string }> => {
  const userData = mkdtempSync(join(tmpdir(), 'forelens-installed-'))
  const app = await electron.launch({
    executablePath: installed!,
    // As users start it: Playwright turns the sandbox off on Linux unless told otherwise.
    chromiumSandbox: true,
    args: [`--lang=${LANG}`, `--user-data-dir=${userData}`, ...more],
    env: { ...process.env, HOME: userData, USERPROFILE: userData },
  })
  return { app, userData }
}

test('opens as it is installed and shows the sample film', async () => {
  test.setTimeout(120_000)
  // The Linux machine of CI has no graphics card, and Chromium draws WebGL without one only when it is told to.
  const { app, userData } = await open('--enable-unsafe-swiftshader')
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
  // GitHub's Intel Mac has a virtual card that Chromium cannot draw with, and on a Mac Chromium has no drawing in software
  // (actions/runner-images#14836). The picture of the Intel app is looked at on a Mac with a real one.
  if (process.env['CI'] && process.platform === 'darwin' && process.arch === 'x64') {
    await expect(win.getByTestId('undrawable')).toBeVisible({ timeout: 60_000 })
  } else {
    // An empty view makes a picture of about 4 KB, the room one of more than 20.
    const shot = async (): Promise<number> => (await viewer.screenshot({ path: `test-results/installed-${process.platform}.png` })).length
    await expect.poll(shot, { timeout: 60_000 }).toBeGreaterThan(12_000)
  }
  await win.screenshot({ path: `test-results/installed-window-${process.platform}.png` })
  expect(existsSync(join(userData, 'settings.json'))).toBe(true)
  expect(errors).toEqual([])
  await app.close()
})

test('says so where the computer draws no 3D', async () => {
  const { app } = await open()
  const win = await app.firstWindow()
  await win.evaluate(() => {
    const given = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...more: unknown[]) {
      return kind.startsWith('webgl') ? null : Reflect.apply(given, this, [kind, ...more])
    } as typeof given
  })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.setAudioMuted(true)))
  await win.getByTestId('setup-sample').click()
  await win.getByTestId('scene-reading').click()
  await expect(win.getByTestId('undrawable')).toHaveText(t('viewer.undrawable'), { timeout: 20_000 })
  await win.screenshot({ path: `test-results/installed-without-3d-${process.platform}.png` })
  await app.close()
})
