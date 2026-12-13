import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { readingSample } from '../src/shared/samples/reading.js'
import { launch, report } from './launch.js'
import { openMeasurePage } from './measure-page.js'
import { expect, test } from '@playwright/test'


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
  await win.mouse.click(box.x + box.width * 0.5 + 1, box.y + 8)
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
  const second = await launch({ userData: first.userData })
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
  // The window starts on 'system'; the explicit theme picked last is the opposite of the system's, so returning to
  // 'system' has to change the colours.
  const systemDark = await app.evaluate(({ nativeTheme }) => nativeTheme.shouldUseDarkColors)
  const DARK = 'rgb(17, 19, 23)'
  const LIGHT = 'rgb(244, 245, 247)'
  const [first, second] = systemDark ? [['dark', DARK], ['light', LIGHT]] : [['light', LIGHT], ['dark', DARK]]
  const a = await pick(first![0]!, first![1]!)
  const b = await pick(second![0]!, second![1]!)
  expect(a.equals(b)).toBe(true)
  await pick('system', systemDark ? DARK : LIGHT)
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
  const second = await launch({ userData: first.userData })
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
  const { app, win } = await launch({ userData: first.userData, ready: false })
  await expect(win.getByTestId('load-error')).toContainText('This scene could not be opened.')
  await expect(win.getByTestId('load-error')).toContainText('lengthFrames')
  await app.close()
})

function probe(file: string): { codec: string; width: number; height: number; frames: number; duration: number } {
  const out = execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=codec_name,width,height,nb_read_frames,duration', '-of', 'json', file], { encoding: 'utf8' })
  const j = JSON.parse(out) as { streams: { codec_name: string; width: number; height: number; nb_read_frames: string; duration: string }[] }
  const s = j.streams[0]!
  return { codec: s.codec_name, width: s.width, height: s.height, frames: Number(s.nb_read_frames), duration: Number(s.duration) }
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

test('a scrub repaints the stage once', async () => {
  const { app, win } = await launch()
  const box = (await win.getByTestId('timeline-lanes').boundingBox())!
  await win.evaluate(() => performance.clearMarks('forelens-draw'))
  await win.mouse.click(box.x + box.width * 0.3, box.y + 8)
  await win.waitForTimeout(300)
  expect(await win.evaluate(() => performance.getEntriesByName('forelens-draw').length)).toBe(1)
  await app.close()
})

test('the white-model video cuts where the final edit version cuts', async () => {
  const { app, win } = await launch()
  await win.getByTestId('export').click()
  await win.getByTestId('export-cut').click()
  const result = win.getByTestId('export-result')
  await expect(result).toContainText('Saved', { timeout: 120_000 })
  const file = (await result.getAttribute('title'))!
  // ffmpeg's scene-change score for every frame; the cuts are the frames with the highest scores.
  const log = spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-vf', 'scdet=threshold=0,metadata=print', '-f', 'null', '-'], { encoding: 'utf8' }).stderr
  const scores = [...log.matchAll(/frame:(\d+)[^\n]*\n[^\n]*lavfi\.scd\.mafd=[\d.]+\n[^\n]*lavfi\.scd\.score=([\d.]+)/g)].map((m) => ({ frame: Number(m[1]), score: Number(m[2]) }))
  const expected = readingSample().cut.shots.slice(1).map((s) => s.startFrame)
  const ranked = [...scores].sort((a, b) => b.score - a.score)
  const cuts = ranked.slice(0, expected.length).map((s) => s.frame).sort((a, b) => a - b)
  expect(scores.length).toBeGreaterThan(200)
  expect(cuts).toEqual(expected)
  // No other frame looks like a cut: the next strongest change stays far below the weakest real cut.
  expect(ranked[expected.length]!.score).toBeLessThan(ranked[expected.length - 1]!.score / 4)
  await app.close()
})


test('scrolling the camera list keeps every picture inside its frame', async () => {
  const { app, win } = await launch()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1024, 700))
  const list = win.locator('.thumbs')
  await expect.poll(() => list.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(80)
  const thumb = win.getByTestId('thumb-cam-c')
  // The pointer stays off the list, so no frame shows its hover background.
  await win.mouse.move(700, 300)
  await win.waitForTimeout(500)
  const before = (await thumb.screenshot()).toString('base64')
  await list.evaluate((el) => {
    el.scrollTop = 80
  })
  await win.waitForTimeout(500)
  const after = (await thumb.screenshot()).toString('base64')
  // Share of pixels that changed, leaving out the right edge where the scroll bar appears.
  const changed = await win.evaluate(async ([a, b]) => {
    const pixels = async (png: string): Promise<ImageData> => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0))], { type: 'image/png' }))
      const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
      c.drawImage(bitmap, 0, 0)
      return c.getImageData(0, 0, bitmap.width, bitmap.height)
    }
    const [x, y] = [await pixels(a), await pixels(b)]
    const edge = Math.round(x.width * 0.9)
    let differ = 0
    let total = 0
    for (let row = 0; row < x.height; row++) {
      for (let col = 0; col < edge; col++) {
        const i = (row * x.width + col) * 4
        total++
        if (Math.max(...[0, 1, 2].map((k) => Math.abs(x.data[i + k]! - y.data[i + k]!))) > 16) differ++
      }
    }
    return differ / total
  }, [before, after] as const)
  expect(changed).toBeLessThan(0.01)
  await app.close()
})

test('the timeline names the hand that reaches in the language of the interface', async () => {
  const { app, win } = await launch({ lang: 'zh-CN' })
  await expect(win.locator('.timeline-block', { hasText: '右手 → letter' })).toHaveCount(1)
  await app.close()
})

test('the white-model ceiling shows as a surface, never as the black of empty space', async () => {
  const { app, win } = await launch()
  await openMeasurePage(win)
  type Pictures = { s5Pictures(s: { frame: number; camera: string }[], w: number, h: number): Promise<string[]> }
  // cam-a looks up past the top of the back walls at frame 36; the strip above them is ceiling.
  const [url] = await win.evaluate(() => (window as unknown as { forelensMeasure: Pictures }).forelensMeasure.s5Pictures([{ frame: 36, camera: 'cam-a' }], 960, 540))
  const darkest = await win.evaluate(async (png) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(png.split(',')[1]!), (ch) => ch.charCodeAt(0))], { type: 'image/png' }))
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!
    c.drawImage(bitmap, 0, 0)
    const { data } = c.getImageData(440, 0, 180, 3)
    let darkest = 255
    for (let i = 0; i < data.length; i += 4) darkest = Math.min(darkest, Math.max(data[i]!, data[i + 1]!, data[i + 2]!))
    return darkest
  }, url!)
  report('ceiling.json', { darkestChannelMax: darkest })
  expect(darkest).toBeGreaterThan(20)
  await app.close()
})

test('the menu bar speaks the language of the interface and names the app ForeLens', async () => {
  const { app, win } = await launch({ lang: 'zh-CN' })
  const readMenu = (): Promise<{ label: string; items: string[] }[] | null> =>
    app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.items.map((i) => ({ label: i.label, items: i.submenu?.items.map((s) => s.label) ?? [] })) ?? null)
  const menu = await readMenu()
  if (process.platform === 'darwin') {
    expect(menu!.map((m) => m.label)).toEqual(['ForeLens', '编辑', '窗口'])
    expect(menu![0]!.items.filter(Boolean)).toContain('退出 ForeLens')
    expect(menu![1]!.items.filter(Boolean)).toContain('拷贝')
    expect(JSON.stringify(menu)).not.toMatch(/forelens|Reload|Developer/)
    // Choosing another language in Settings rebuilds the menu in that language.
    await win.getByTestId('settings').click()
    await win.getByTestId('language-select').selectOption('ja')
    await expect.poll(async () => (await readMenu())!.map((m) => m.label)).toEqual(['ForeLens', '編集', 'ウインドウ'])
  } else {
    expect(menu).toBeNull()
  }
  await app.close()
})
