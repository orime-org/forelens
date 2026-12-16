import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { prototypeScene } from '../src/shared/samples/prototype.js'
import { readingSample } from '../src/shared/samples/reading.js'
import { entityColors } from '../src/renderer/src/engine/scene-graph.js'
import { launch, seededProject } from './launch.js'

// The reading scene as it was first built: its door opens by itself and its letter opens at once.
const withProblems = (): string => seededProject('reading', prototypeScene())
const openCount = async (win: Page): Promise<number> => Number(await win.getByTestId('problems-reading').textContent())

test('the sample film shows no problems', async () => {
  const { app, win, errors } = await launch()
  await win.getByTestId('open-inspector').click()
  await expect(win.getByTestId('inspector-physics')).toContainText('No problems')
  for (const id of ['receiving', 'reading', 'visitor']) await expect(win.getByTestId(`problems-${id}`)).toHaveCount(0)
  expect(errors).toEqual([])
  await app.close()
})

test('a problem is marked on its row, says what is wrong and how to fix it, and a story reason keeps it', async () => {
  const root = withProblems()
  const { app, win, userData } = await launch({ project: root })
  await expect(win.getByTestId('problems-reading')).toBeVisible()
  const before = await openCount(win)
  const mark = win.getByTestId('physics-door').first()
  await mark.click()
  const box = win.getByTestId('problem-box')
  await expect(box).toContainText('Door · Turns with nobody touching it')
  await expect(box).toContainText('Frames 54–60')
  await expect(box).toContainText('360 degrees a second')
  await expect(box).toContainText('push or pull it')
  await expect(win.getByText('Frame 54', { exact: true })).toBeVisible()
  await expect(win.getByTestId('problem-keep')).toBeDisabled()
  await win.getByTestId('problem-reason').fill('The wind blows the door open')
  await win.getByTestId('problem-keep').click()
  await expect(box).toBeHidden()
  await expect.poll(() => openCount(win)).toBe(before - 1)
  await expect(mark).toHaveClass(/kept/)
  await app.close()
  expect(readFileSync(join(root, 'scenes/reading/scene.json'), 'utf8')).toContain('The wind blows the door open')

  // The reason is still there the next time, and taking it away brings the problem back.
  const again = await launch({ userData, resume: true })
  await expect.poll(() => openCount(again.win)).toBe(before - 1)
  await again.win.getByTestId('physics-door').first().click()
  await expect(again.win.getByTestId('problem-box')).toContainText('The wind blows the door open')
  await again.win.getByTestId('problem-remove-reason').click()
  await expect.poll(() => openCount(again.win)).toBe(before)
  await again.app.close()
})

test('problems on the same frames are turned through in one box, and the place can still be annotated', async () => {
  const { app, win } = await launch({ project: withProblems() })
  await win.getByTestId('physics-letter').first().click()
  const box = win.getByTestId('problem-box')
  await expect(win.getByTestId('problem-next')).toContainText('1/2')
  const first = await box.locator('.problem-title').textContent()
  await win.getByTestId('problem-next').click()
  await expect(win.getByTestId('problem-next')).toContainText('2/2')
  expect(await box.locator('.problem-title').textContent()).not.toBe(first)
  await win.getByTestId('problem-annotate').click()
  await expect(box).toBeHidden()
  await expect(win.getByTestId('annotation-box')).toContainText('Letter')
  await app.close()
})

test('the inspector lists the problems of the person or thing whose row was opened, and of the whole scene', async () => {
  const { app, win } = await launch({ project: withProblems() })
  await win.getByTestId('row-door').click()
  const section = win.getByTestId('inspector-physics')
  await expect(section).toContainText('Action check · Door')
  const ofDoor = await win.getByTestId('problem-item').count()
  expect(ofDoor).toBeGreaterThan(0)
  await win.getByTestId('physics-all').click()
  expect(await win.getByTestId('problem-item').count()).toBe(await openCount(win))
  await win.getByTestId('problem-item').filter({ hasText: 'Tao' }).first().click()
  await expect(win.getByTestId('problem-box')).toContainText('Tao · Pace does not fit the action')
  await app.close()
})

test('the laws of physics are set in the project settings, checked at once and kept', async () => {
  const root = seededProject()
  const { app, win, userData } = await launch({ project: root })
  await expect(win.getByTestId('problems-reading')).toHaveCount(0)
  const before = await win.getByTestId('viewer').screenshot()
  await win.getByTestId('topbar-name').click()
  await win.getByTestId('world-preset').selectOption('reversed')
  await expect(win.getByTestId('world-gravity')).toHaveValue('-9.81')
  await win.getByTestId('world-gravity').fill('3')
  await expect(win.getByTestId('world-preset')).toHaveValue('custom')
  await win.getByTestId('world-gravity').fill('')
  await expect(win.getByTestId('project-settings-save')).toBeDisabled()
  await win.getByTestId('world-preset').selectOption('reversed')
  await win.getByTestId('project-settings-save').click()
  await expect(win.getByTestId('project-settings')).toBeHidden()
  // Everyone stands on the floor, which is now above them: they hang in the air, head down.
  await expect(win.getByTestId('problems-reading')).toBeVisible()
  expect((await win.getByTestId('viewer').screenshot()).equals(before)).toBe(false)
  await app.close()
  const again = await launch({ userData, resume: true })
  await expect(again.win.getByTestId('problems-reading')).toBeVisible()
  await again.win.getByTestId('topbar-name').click()
  await expect(again.win.getByTestId('world-preset')).toHaveValue('reversed')
  await again.app.close()
})

test('the exported white model shows the letter being opened', async () => {
  test.setTimeout(180_000)
  const { app, win } = await launch({ project: seededProject() })
  await win.getByTestId('export').click()
  await win.getByTestId('export-cam-c').click()
  const result = win.getByTestId('export-result')
  await expect(result).toContainText('Saved', { timeout: 120_000 })
  const file = (await result.getAttribute('title'))!
  await app.close()
  // How much of the letter's colour each frame shows, from before it is opened to after.
  const ids = Object.keys(readingSample().scene.entities)
  const colour = entityColors(ids.length)[ids.indexOf('letter')]!
  const [r, g, b] = [colour >> 16, (colour >> 8) & 255, colour & 255]
  const hue = (x: number, y: number, z: number): number => Math.atan2(Math.sqrt(3) * (y - z), 2 * x - y - z)
  const shown = (frame: number): number => {
    const raw = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `select=eq(n\\,${frame})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 26 }).stdout
    let n = 0
    for (let i = 0; i < raw.length; i += 3) {
      const [x, y, z] = [raw[i]!, raw[i + 1]!, raw[i + 2]!]
      if (Math.max(x, y, z) - Math.min(x, y, z) > 40 && Math.abs(hue(x, y, z) - hue(r, g, b)) < 0.1) n++
    }
    return n
  }
  const sizes = [96, 103, 110, 119].map(shown)
  console.log('letter pixels', sizes)
  for (let i = 1; i < sizes.length; i++) expect(sizes[i]!).toBeGreaterThan(sizes[i - 1]! * 1.1)
})
