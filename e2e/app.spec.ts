import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'

async function launch(userData = mkdtempSync(join(tmpdir(), 'forelens-e2e-'))): Promise<{ app: ElectronApplication; win: Page; userData: string; errors: string[] }> {
  const app = await electron.launch({ args: ['.', '--lang=en-US', `--user-data-dir=${userData}`], colorScheme: null })
  const win = await app.firstWindow()
  const errors: string[] = []
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  win.on('pageerror', (e) => errors.push(e.message))
  await expect(win.getByTestId('viewer')).toBeVisible()
  return { app, win, userData, errors }
}

test('opens the main screen with the viewer, every camera and the cut on air', async () => {
  const { app, win, errors } = await launch()
  await expect(win).toHaveTitle('ForeLens')
  for (const id of ['cam-a', 'cam-b', 'cam-c']) await expect(win.getByTestId(`thumb-${id}`)).toBeVisible()
  await expect(win.getByTestId('thumb-cam-a')).toHaveClass(/live/)
  await expect(win.getByTestId('time')).toHaveText('0.0 / 10.0 s')
  await expect(win.getByTestId('viewer').locator('.entity-label', { hasText: 'Lin' })).toBeVisible()
  expect(await win.evaluate(() => (window as unknown as { forelens: { version: number } }).forelens.version)).toBe(1)
  expect(errors).toEqual([])
  await app.close()
})

test('scrubbing the timeline moves the picture, the time and the camera on air', async () => {
  const { app, win } = await launch()
  const before = await win.getByTestId('viewer').screenshot()
  const lanes = win.getByTestId('timeline-lanes')
  const box = (await lanes.boundingBox())!
  await win.mouse.click(box.x + box.width * 0.5 + 1, box.y + box.height - 4)
  await expect(win.getByTestId('time')).toHaveText('5.0 / 10.0 s')
  await expect(win.getByText('Frame 120')).toBeVisible()
  await expect(win.getByTestId('thumb-cam-b')).toHaveClass(/live/)
  const after = await win.getByTestId('viewer').screenshot()
  expect(after.equals(before)).toBe(false)
  await app.close()
})

test('play advances the frame and pause stops it', async () => {
  const { app, win } = await launch()
  await win.getByTestId('play').click()
  await expect(win.getByTestId('play')).toHaveText(/Pause/)
  await expect(win.getByTestId('time')).not.toHaveText('0.0 / 10.0 s', { timeout: 3000 })
  await win.getByTestId('play').click()
  const stopped = await win.getByTestId('time').textContent()
  await win.waitForTimeout(400)
  await expect(win.getByTestId('time')).toHaveText(stopped!)
  await app.close()
})

test('the chosen language applies at once and survives a restart', async () => {
  const first = await launch()
  await first.win.getByTestId('settings').click()
  await first.win.getByTestId('language-select').selectOption('zh-CN')
  await expect(first.win.getByTestId('play')).toHaveText('▶ 播放')
  await first.app.close()
  const second = await launch(first.userData)
  await expect(second.win.getByTestId('play')).toHaveText('▶ 播放')
  await second.app.close()
})

test('the theme setting switches the interface colours and leaves the viewport black', async () => {
  const { app, win } = await launch()
  const background = (): Promise<string> => win.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const insideViewer = async (): Promise<Buffer> => {
    const b = (await win.getByTestId('viewer').boundingBox())!
    return win.screenshot({ clip: { x: b.x + 4, y: b.y + 30, width: b.width - 8, height: b.height - 34 } })
  }
  const pick = async (theme: string, bg: string): Promise<Buffer> => {
    await win.getByTestId('settings').click()
    await win.getByTestId('theme-select').selectOption(theme)
    await expect.poll(background).toBe(bg)
    await win.getByTestId('settings').click()
    await expect(win.getByTestId('settings-panel')).toBeHidden()
    return insideViewer()
  }
  const dark = await pick('dark', 'rgb(17, 19, 23)')
  const light = await pick('light', 'rgb(244, 245, 247)')
  expect(light.equals(dark)).toBe(true)
  await app.close()
})

const sceneFile = (userData: string): string => join(userData, 'projects', 'reading', 'scenes', 'reading', 'scene.json')

test('the scene is read from the project folder on every launch', async () => {
  const first = await launch()
  await first.app.close()
  const file = sceneFile(first.userData)
  const scene = JSON.parse(readFileSync(file, 'utf8')) as { editVersions: { shots: { cameraId: string }[] }[] }
  scene.editVersions[0]!.shots[0]!.cameraId = 'cam-b'
  writeFileSync(file, JSON.stringify(scene))
  const second = await launch(first.userData)
  await expect(second.win.getByTestId('thumb-cam-b')).toHaveClass(/live/)
  await second.app.close()
})

test('a damaged scene file shows what is wrong', async () => {
  const first = await launch()
  await first.app.close()
  const file = sceneFile(first.userData)
  const scene = JSON.parse(readFileSync(file, 'utf8')) as { lengthFrames: number }
  scene.lengthFrames = -1
  writeFileSync(file, JSON.stringify(scene))
  const app = await electron.launch({ args: ['.', '--lang=en-US', `--user-data-dir=${first.userData}`], colorScheme: null })
  const win = await app.firstWindow()
  await expect(win.getByTestId('load-error')).toContainText('This scene could not be opened.')
  await expect(win.getByTestId('load-error')).toContainText('lengthFrames')
  await app.close()
})

function probe(file: string): { codec: string; width: number; height: number; frames: number; duration: number } {
  const out = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,nb_read_frames:format=duration', '-of', 'json', file], { encoding: 'utf8' })
  const j = JSON.parse(out) as { streams: { codec_name: string; width: number; height: number; nb_read_frames: string }[]; format: { duration: string } }
  const s = j.streams[0]!
  return { codec: s.codec_name, width: s.width, height: s.height, frames: Number(s.nb_read_frames), duration: Number(j.format.duration) }
}

for (const [label, button] of [['white-model video', 'export-cut'], ['one camera', 'export-cam-b']] as const) {
  test(`exports the ${label} as a 10 s 1920x1080 H.264 file in the project folder`, async () => {
    const { app, win, userData } = await launch()
    await win.getByTestId('export').click()
    await win.getByTestId(button).click()
    const result = win.getByTestId('export-result')
    await expect(result).toContainText('Saved', { timeout: 120_000 })
    const file = (await result.getAttribute('title'))!
    expect(file.startsWith(join(realpathSync(userData), 'projects', 'reading', 'exports'))).toBe(true)
    expect(probe(file)).toEqual({ codec: 'h264', width: 1920, height: 1080, frames: 240, duration: 10 })
    await app.close()
  })
}
