import type { Waiver } from '../src/shared/physics.js'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { prototypeScene } from '../src/shared/samples/prototype.js'
import { readingSample } from '../src/shared/samples/reading.js'
import { entityColors } from '../src/shared/entity-colors.js'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

// A project folder keeps the names its scene was written with, whatever the interface language.
const names = prototypeScene().names

// The reading scene as it was first built: its door opens by itself and its letter opens at once.
const withProblems = (): string => seededProject('reading', prototypeScene())
// Turns the open problem box to the page that says `text`; problems still open come before ones a reason keeps.
const pageTo = async (win: Page, text: string): Promise<void> => {
  const box = win.getByTestId('problem-box')
  for (let page = 0; page < 5 && !(await box.textContent())!.includes(text); page++) await win.getByTestId('problem-next').click()
  await expect(box).toContainText(text)
}
const openCount = async (win: Page): Promise<number> => Number(await win.getByTestId('problems-reading').textContent())

test('the sample film shows no problems', async () => {
  const { app, win, errors } = await launch()
  await win.getByTestId('row-lin').click()
  await win.getByTestId('physics-all').click()
  await expect(win.getByTestId('inspector-physics')).toContainText(t('physics.none'))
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
  await expect(box).toContainText(`${names.door} · ${t('physics.rule.spinsUp')}`)
  await expect(box).toContainText(t('physics.frames', { from: 54, to: 60 }))
  await expect(box).toContainText(t('physics.found.spinsUp', { measured: 360 }))
  await expect(box).toContainText(t('physics.fix.spinsUp'))
  await expect(win.getByText(t('timeline.frame', { frame: 54 }), { exact: true })).toBeVisible()
  await expect(win.getByTestId('problem-keep')).toBeDisabled()
  await win.getByTestId('problem-reason').fill('The wind blows the door open')
  await win.getByTestId('problem-keep').click()
  await expect(box).toBeHidden()
  await expect.poll(() => openCount(win)).toBe(before - 1)
  // The door also changes at frame 60 with nobody doing it, in the same place: its mark stays red for that.
  await expect(mark).not.toHaveClass(/kept/)
  await app.close()
  expect(readFileSync(join(root, 'scenes/reading/scene.json'), 'utf8')).toContain('The wind blows the door open')

  // The reason is still there the next time, and taking it away brings the problem back.
  const again = await launch({ userData, resume: true })
  await expect.poll(() => openCount(again.win)).toBe(before - 1)
  await again.win.getByTestId('physics-door').first().click()
  await pageTo(again.win, 'The wind blows the door open')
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
  await expect(win.getByTestId('annotation-box')).toContainText(names.letter!)
  await app.close()
})

test('the inspector lists the problems of the person or thing whose row was opened, and of the whole scene', async () => {
  const { app, win } = await launch({ project: withProblems() })
  await win.getByTestId('row-door').click()
  const section = win.getByTestId('inspector-physics')
  await expect(section).toContainText(t('physics.headingOne', { name: names.door! }))
  const ofDoor = await win.getByTestId('problem-item').count()
  expect(ofDoor).toBeGreaterThan(0)
  await win.getByTestId('physics-all').click()
  expect(await win.getByTestId('problem-item').count()).toBe(await openCount(win))
  await win.getByTestId('problem-item').filter({ hasText: 'Tao' }).first().click()
  await expect(win.getByTestId('problem-box')).toContainText(`${names.tao} · ${t('physics.rule.clipPace')}`)
  await app.close()
})

test('the number at a scene lists its open problems, and a click on one goes to it', async () => {
  const { app, win } = await launch({ project: withProblems() })
  const count = await openCount(win)
  await win.getByTestId('scene-film').click()
  await win.getByTestId('problems-reading').click()
  const list = win.getByTestId('problems-menu-reading')
  await expect(list).toContainText(t('physics.count', { count }))
  await expect(list.getByTestId('problem-item')).toHaveCount(count)
  await list.getByTestId('problem-item').filter({ hasText: names.door! }).first().click()
  await expect(list).toBeHidden()
  await expect(win.getByTestId('problem-box')).toContainText(`${names.door} · `)
  await expect(win.getByTestId('viewer')).toBeVisible()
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
  await expect(result).toContainText(t('export.done', { file: '' }).trim(), { timeout: 120_000 })
  const file = (await result.getAttribute('title'))!
  await app.close()
  // How much of the letter's colour each frame shows, from before it is opened to after.
  const ids = Object.keys(readingSample().scene.entities)
  const colour = entityColors(ids.length)[ids.indexOf('letter')]!
  const [r, g, b] = [colour >> 16, (colour >> 8) & 255, colour & 255]
  const hue = (x: number, y: number, z: number): number => Math.atan2(Math.sqrt(3) * (y - z), 2 * x - y - z)
  const shown = (frame: number): number => {
    const raw = spawnSync(
      'ffmpeg',
      ['-v', 'error', '-i', file, '-vf', `select=eq(n\\,${frame})`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
      { maxBuffer: 1 << 26 },
    ).stdout
    let n = 0
    for (let i = 0; i < raw.length; i += 3) {
      const [x, y, z] = [raw[i]!, raw[i + 1]!, raw[i + 2]!]
      if (Math.max(x, y, z) - Math.min(x, y, z) > 40 && Math.abs(hue(x, y, z) - hue(r, g, b)) < 0.1) n++
    }
    return n
  }
  // From 8 frames into the unfolding to the frame after it ends.
  const unfold = readingSample().spans.linUnfold!
  const sizes = [unfold.startFrame + 8, unfold.startFrame + 15, unfold.startFrame + 22, unfold.endFrame + 1].map(shown)
  console.log('letter pixels', sizes)
  for (let i = 1; i < sizes.length; i++) expect(sizes[i]!).toBeGreaterThan(sizes[i - 1]! * 1.1)
})

test('a reason being written is not lost by a click on the edge of its box or beside it', async () => {
  const { app, win } = await launch({ project: withProblems() })
  await win.getByTestId('physics-door').first().click()
  const box = win.getByTestId('problem-box')
  await win.getByTestId('problem-reason').fill('The wind')
  const b = (await box.boundingBox())!
  await win.mouse.click(b.x + 5, b.y + b.height / 2)
  await win.mouse.click(b.x - 40, b.y + 20)
  await expect(win.getByTestId('problem-reason')).toHaveValue('The wind')
  // With nothing written, a click beside it closes it and one on its edge does not.
  await win.getByTestId('problem-reason').fill('')
  await win.mouse.click(b.x + 5, b.y + b.height / 2)
  await expect(box).toBeVisible()
  await win.mouse.click(b.x - 40, b.y + 20)
  await expect(box).toBeHidden()
  await app.close()
})

test('a mark stays red while one of its problems is open, and everything about the box follows the page it is on', async () => {
  const { app, win } = await launch({ project: withProblems() })
  const mark = win.getByTestId('physics-letter').first()
  await mark.click()
  await win.getByTestId('problem-next').click()
  await expect(win.getByTestId('problem-box')).toContainText(t('physics.rule.tooQuick'))
  await win.getByTestId('problem-annotate').click()
  await expect(win.getByTestId('annotation-box')).toContainText(t('physics.rule.tooQuick'))
  await win.keyboard.press('Escape')
  await mark.click()
  await win.getByTestId('problem-reason').fill('magic')
  await win.getByTestId('problem-keep').click()
  await expect.poll(() => openCount(win)).toBe(6)
  await expect(mark).not.toHaveClass(/kept/)
  await expect(mark).toHaveAttribute('title', t('physics.rule.tooQuick'))
  // The door's problems are on different frames: the stage goes along.
  await win.getByTestId('physics-door').first().click()
  await expect(win.getByText(t('timeline.frame', { frame: 54 }), { exact: true })).toBeVisible()
  await win.getByTestId('problem-next').click()
  await expect(win.getByTestId('problem-box')).toContainText(t('physics.frames', { from: 60, to: 60 }))
  await expect(win.getByText(t('timeline.frame', { frame: 60 }), { exact: true })).toBeVisible()
  await app.close()
})

for (const lang of ['en-US', 'zh-CN', 'zh-TW', 'ja', 'ko']) {
  test(`the problem box stays in the window, with its buttons on one line, on every page (${lang})`, async () => {
    const { app, win } = await launch({ project: withProblems(), lang })
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 600))
    await win.getByTestId('physics-door').last().click()
    for (let page = 0; page < 3; page++) {
      const height = await win.evaluate(() => innerHeight)
      await expect
        .poll(
          async () => {
            const b = (await win.getByTestId('problem-box').boundingBox())!
            return b.y + b.height
          },
          { message: `page ${page + 1}` },
        )
        .toBeLessThanOrEqual(height)
      const heights = await win.locator('.problem-box .annotation-actions button').evaluateAll((all) => all.map((b) => b.getBoundingClientRect().height))
      expect(new Set(heights.map(Math.round)).size, `page ${page + 1}: ${heights.join()}`).toBe(1)
      await win.getByTestId('problem-next').click()
    }
    await app.close()
  })
}

test('opening a problem shows the preview that has it, not the finished video', async () => {
  const { app, win } = await launch()
  await win.getByTestId('topbar-name').click()
  await win.getByTestId('world-preset').selectOption('reversed')
  await win.getByTestId('project-settings-save').click()
  await win.getByTestId('look-final').click()
  await win.locator('.physics-mark').first().click()
  await expect(win.getByTestId('problem-box')).toBeVisible()
  await expect(win.getByTestId('look-preview')).toHaveClass(/on/)
  await app.close()
})

test('the whole list of a scene has every problem, also after the inspector was closed', async () => {
  const { app, win } = await launch({ project: withProblems() })
  await win.getByTestId('row-letter').click()
  await expect(win.getByTestId('inspector-physics')).toContainText(t('physics.headingOne', { name: names.letter! }))
  await win.getByTestId('inspector-close').click()
  await win.getByTestId('row-letter').click()
  await win.getByTestId('physics-all').click()
  await expect(win.getByTestId('problem-item')).toHaveCount(7)
  await app.close()
})

test('the problem box keeps what is written on every page and saves it once, and stays in a smaller window', async () => {
  const root = withProblems()
  const { app, win } = await launch({ project: root })
  const size = (width: number, height: number): Promise<void> =>
    app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0]!.setContentSize(s[0]!, s[1]!), [width, height])
  await size(1400, 880)
  await win.getByTestId('physics-door').last().click()
  await win.getByTestId('problem-reason').fill('A long story reason')
  for (let i = 0; i < 3; i++) await win.getByTestId('problem-next').click()
  await expect(win.getByTestId('problem-reason')).toHaveValue('A long story reason')
  await size(1000, 600)
  await expect
    .poll(async () => {
      const b = (await win.getByTestId('problem-box').boundingBox())!
      return b.y + b.height
    })
    .toBeLessThanOrEqual(600)
  await win.getByTestId('problem-keep').dblclick()
  await expect(win.getByTestId('problem-box')).toBeHidden()
  await win.waitForTimeout(500)
  expect((JSON.parse(readFileSync(join(root, 'scenes/reading/scene.json'), 'utf8')) as { waivers: unknown[] }).waivers).toHaveLength(1)
  await app.close()
})

test('a box taller than the window scrolls to its buttons', async () => {
  const base = prototypeScene()
  // A scene file holds what was written, so the reason goes into the written scene.
  const scene = {
    ...base,
    written: {
      ...base.written,
      waivers: [{ id: 'w', rule: 'untouched', entityId: 'door', startFrame: 54, endFrame: 60, reason: 'the wind blows hard '.repeat(60) }] satisfies Waiver[],
    },
  }
  const { app, win } = await launch({ project: seededProject('reading', scene) })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1000, 600))
  await win.getByTestId('physics-door').first().click()
  await pageTo(win, 'the wind blows hard')
  await win.getByTestId('problem-remove-reason').scrollIntoViewIfNeeded()
  const button = (await win.getByTestId('problem-remove-reason').boundingBox())!
  expect(button.y + button.height).toBeLessThanOrEqual(600)
  await app.close()
})

test('keeping reasons saves what is written on every page of the box', async () => {
  const root = withProblems()
  const { app, win } = await launch({ project: root })
  await win.getByTestId('physics-door').last().click()
  await win.getByTestId('problem-reason').fill('First reason')
  await win.getByTestId('problem-next').click()
  await win.getByTestId('problem-reason').fill('Second reason')
  await win.getByTestId('problem-keep').click()
  await expect(win.getByTestId('problem-box')).toBeHidden()
  await expect
    .poll(() =>
      (JSON.parse(readFileSync(join(root, 'scenes/reading/scene.json'), 'utf8')) as { waivers: { reason: string }[] }).waivers.map((w) => w.reason).sort(),
    )
    .toEqual(['First reason', 'Second reason'])
  await app.close()
})
