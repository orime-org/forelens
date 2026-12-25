import { existsSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

// The user paths of the UI demo, walked on the sample film.

// The current time on the timeline, in seconds.
const seconds = async (win: Page): Promise<number> => parseFloat((await win.getByTestId('time').textContent())!)

const viewerPoint = async (win: Page, fx: number, fy: number): Promise<{ x: number; y: number }> => {
  const b = (await win.getByTestId('viewer').boundingBox())!
  return { x: b.x + b.width * fx, y: b.y + b.height * fy }
}

// Sends a note at a point of the picture and returns its id, read from the new mark on the timeline.
const noteAt = async (win: Page, fx: number, fy: number): Promise<string> => {
  const marks = (): Promise<string[]> => win.locator('[data-testid^="mark-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('mark-'.length)))
  const before = await marks()
  const at = await viewerPoint(win, fx, fy)
  await win.mouse.click(at.x, at.y)
  await win.getByTestId('annotation-text').fill('Here')
  await win.getByTestId('annotation-send').click()
  await expect(win.getByTestId('annotation-box')).toHaveCount(0)
  return (await marks()).find((id) => !before.includes(id))!
}
// The picture inside the viewer, clear of its edges, where a caret from a control nearby can blink.
const viewerShot = async (win: Page): Promise<Buffer> => {
  const b = (await win.getByTestId('viewer').boundingBox())!
  return win.screenshot({ animations: 'disabled', clip: { x: b.x + 8, y: b.y + 8, width: b.width - 16, height: b.height - 16 } })
}
// Drags across the free view from a point clear of pins, moving it when annotation mode is off.
const dragView = async (win: Page): Promise<void> => {
  const from = await viewerPoint(win, 0.3, 0.8)
  await win.mouse.move(from.x, from.y)
  await win.mouse.down()
  await win.mouse.move(from.x + 120, from.y + 40, { steps: 10 })
  await win.mouse.up()
}
// Moves the playhead to a share of the scene's length by clicking the ruler.
const seekTo = async (win: Page, share: number): Promise<void> => {
  const lanes = (await win.getByTestId('timeline-lanes').boundingBox())!
  await win.mouse.click(lanes.x + lanes.width * share, lanes.y + 6)
}
const videoTime = (win: Page): Promise<number> => win.getByTestId('final-video').evaluate((v: HTMLVideoElement) => v.currentTime)

test('a new project from an idea starts with the director alone and no scenes', async () => {
  const { app, win } = await launch({ ready: false })
  await win.getByTestId('setup-start').click()
  await expect(win.getByTestId('setup-start')).toBeHidden()
  await win.getByTestId('home-idea').fill('A letter arrives after three years')
  await win.getByTestId('home-create').click()
  await expect(win.getByTestId('rail').locator('[data-testid^="rail-"]')).toHaveCount(1)
  await expect(win.getByTestId('rail-director')).toBeVisible()
  await expect(win.getByTestId('no-scenes')).toBeVisible()
  await expect(win.getByTestId('topbar-name')).toContainText('A letter a')
  await app.close()
})

test('the top-right menu opens settings, about and the third-party list each on its own', async () => {
  const { app, win } = await launch()
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-about').click()
  await expect(win.getByTestId('about-panel')).toBeVisible()
  await expect(win.getByTestId('third-party')).toHaveCount(0)
  await expect(win.getByTestId('about-current')).toHaveText(await app.evaluate(({ app }) => app.getVersion()))
  await win.keyboard.press('Escape')
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-third-party').click()
  await expect(win.getByTestId('third-party')).toBeVisible()
  await win.keyboard.press('Escape')
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  await expect(win.getByTestId('settings-panel')).toBeVisible()
  await expect(win.getByTestId('third-party')).toHaveCount(0)
  await app.close()
})

test('the user adds an agent from the rail, edits it and deletes it; the director cannot be deleted', async () => {
  const { app, win } = await launch()
  const before = await win.getByTestId('rail').locator('[data-testid^="rail-"]').count()
  await win.getByTestId('add-agent').click()
  await win.getByTestId('template-general').click()
  await win.getByTestId('agent-name').fill('Stunt coordinator')
  await win.getByTestId('agent-save').click()
  await expect(win.getByTestId('rail').locator('[data-testid^="rail-"]')).toHaveCount(before + 1)
  await expect(win.getByTestId('agent-panel')).toContainText('Stunt coordinator')
  await win.getByTestId('agent-edit').click()
  await win.getByTestId('agent-delete').click()
  await expect(win.getByTestId('rail').locator('[data-testid^="rail-"]')).toHaveCount(before)
  await win.getByTestId('rail-director').click()
  await win.getByTestId('agent-edit').click()
  await expect(win.getByTestId('agent-delete')).toHaveCount(0)
  await app.close()
})

const openScript = async (win: Page): Promise<void> => {
  await win.getByTestId('rail-director').click()
  await win.getByTestId('tab-output').click()
  await win.getByTestId('paper-script').click()
}

test("the director's output opens the whole script", async () => {
  const { app, win } = await launch()
  await openScript(win)
  await expect(win.getByTestId('script-document')).toBeVisible()
  await expect(win.getByTestId('script-document')).toContainText(t('sample.script.reading.line'))
  await app.close()
})

test('following a camera, the free view with the cut in a small window, and back to the cut', async () => {
  const { app, win } = await launch()
  await win.getByTestId('view-cam-b').click()
  await expect(win.getByTestId('viewer')).toContainText('cam-b')
  await expect(win.getByTestId('pip')).toBeVisible()
  await win.getByTestId('view-free').click()
  await expect(win.getByTestId('pip')).toBeVisible()
  await win.getByTestId('pip').click()
  await expect(win.getByTestId('view-cut')).toHaveClass(/on/)
  await app.close()
})

test('a note on the picture goes to the agent pointed at and shows as a pin and a task', async () => {
  const { app, win } = await launch()
  await win.getByTestId('annotate').click()
  const at = await viewerPoint(win, 0.3, 0.6)
  await win.mouse.click(at.x, at.y)
  await expect(win.getByTestId('annotation-box')).toBeVisible()
  await win.getByTestId('annotation-text').fill('Make this brighter')
  await win.getByTestId('annotation-send').click()
  await expect(win.getByTestId('annotation-box')).toBeHidden()
  await expect(win.locator('[data-testid^="pin-"]').last()).toBeVisible()
  await expect(win.getByTestId('agent-panel')).toContainText('Make this brighter')
  await app.close()
})

test('a note on the real video goes out with the moment it is on', async () => {
  const { app, win } = await launch({ scene: 'receiving' })
  await win.getByTestId('look-final').click()
  await expect.poll(() => win.getByTestId('final-video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(1)
  await win.getByTestId('annotate').click()
  const at = await viewerPoint(win, 0.3, 0.6)
  await win.mouse.click(at.x, at.y)
  await win.getByTestId('annotation-text').fill('This hand is wrong')
  await win.getByTestId('annotation-send').click()
  await expect(win.getByTestId('message').filter({ hasText: 'This hand is wrong' }).locator('.file-chip img')).toHaveCount(1)
  await app.close()
})

test('in annotation mode the buttons over the picture still do their own job and open no note', async () => {
  test.setTimeout(90_000)
  const final = await launch({ scene: 'receiving' })
  await final.win.getByTestId('look-final').click()
  await final.win.getByTestId('version-2').click()
  await final.win.getByTestId('annotate').click()
  await final.win.getByTestId('genbar').getByRole('button').click()
  await expect(final.win.getByTestId('annotation-box')).toHaveCount(0)
  await final.app.close()
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('play').click()
  await expect(win.getByTestId('film-ended')).toBeVisible({ timeout: 30_000 })
  await win.getByTestId('annotate').click()
  await win.getByTestId('film-ended').getByRole('button').click()
  await expect(win.getByTestId('play')).toContainText(t('timeline.pause'))
  await expect(win.getByTestId('annotation-box')).toHaveCount(0)
  await app.close()
})

test('a note in the free view goes to the agent of what was clicked', async () => {
  const { app, win } = await launch()
  await win.getByTestId('view-free').click()
  await win.getByTestId('annotate').click()
  let found = false
  // The window in the top-right corner (the cut) is left out: a click there leaves the free view.
  const pip = (await win.getByTestId('pip').boundingBox())!
  for (let fy = 0.4; fy < 0.95 && !found; fy += 0.05)
    for (let fx = 0.05; fx < 0.95 && !found; fx += 0.04) {
      await expect(win.getByTestId('viewer')).toHaveAttribute('data-camera', 'free')
      const at = await viewerPoint(win, fx, fy)
      if (at.x >= pip.x && at.x <= pip.x + pip.width && at.y >= pip.y && at.y <= pip.y + pip.height) continue
      await win.mouse.click(at.x, at.y)
      if ((await win.getByTestId('annotation-box').count()) === 0) continue
      found = (await win.getByTestId('annotation-to-lin').getAttribute('class')) === 'on'
      await expect(win.getByTestId('annotation-text')).toHaveValue('')
      if (!found) {
        await win.keyboard.press('Escape')
        await expect(win.getByTestId('annotation-box')).toHaveCount(0)
      }
    }
  expect(found).toBe(true)
  await app.close()
})

test('a mark in the timeline note row goes back to the camera the note was made on', async () => {
  const { app, win } = await launch()
  await win.getByTestId('thumb-cam-c').click()
  await win.getByTestId('annotate').click()
  const id = await noteAt(win, 0.5, 0.5)
  await win.getByTestId('view-cut').click()
  await expect(win.getByTestId(`pin-${id}`)).toHaveCount(0)
  await win.getByTestId(`mark-${id}`).click()
  await expect(win.getByTestId('thumb-cam-c')).toHaveClass(/sel/)
  await expect(win.getByTestId(`pin-${id}`)).toBeVisible()
  await app.close()
})

test('a note made on one edit version opens on that version again', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('annotate').click()
  const id = await noteAt(win, 0.5, 0.5)
  await win.getByTestId('cut-select').selectOption('cut-2')
  await expect(win.getByTestId(`pin-${id}`)).toHaveCount(0)
  await win.getByTestId(`mark-${id}`).click()
  await expect(win.getByTestId('cut-select')).toHaveValue('cut-1')
  await expect(win.getByTestId(`pin-${id}`)).toBeVisible()
  await app.close()
})

test('a note in the final look of a scene without a finished video is a note on the cut', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('thumb-cam-d').click()
  await win.getByTestId('look-final').click()
  await win.getByTestId('annotate').click()
  const id = await noteAt(win, 0.5, 0.5)
  await win.getByTestId('look-preview').click()
  await win.getByTestId('thumb-cam-d').click()
  await win.getByTestId(`mark-${id}`).click()
  await expect(win.getByTestId('view-cut')).toHaveClass(/on/)
  await app.close()
})

test('annotating in the free view holds the view still against a drag but still zooms, also after the edit version or the scene changes', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  // Annotation mode first, so the free view's controls are made while it is on.
  await win.getByTestId('annotate').click()
  await win.getByTestId('view-free').click()
  await win.getByTestId('cut-select').selectOption('cut-2')
  await win.getByTestId('scene-receiving').click()
  await expect(win.getByTestId('view-free')).toHaveClass(/on/)
  await expect(win.getByTestId('annotate')).toHaveClass(/annotating-on/)
  // The new scene's first frames are still being drawn; take the still picture once two shots agree.
  await win.mouse.move(2, 2)
  await expect.poll(async () => (await viewerShot(win)).equals(await viewerShot(win))).toBe(true)
  const still = await viewerShot(win)
  const from = await viewerPoint(win, 0.5, 0.6)
  await win.mouse.move(from.x, from.y)
  await win.mouse.down()
  await win.mouse.move(from.x + 120, from.y + 40, { steps: 10 })
  await win.mouse.up()
  await win.keyboard.press('Escape')
  await expect(win.getByTestId('annotation-box')).toHaveCount(0)
  await win.mouse.move(2, 2)
  expect((await viewerShot(win)).equals(still)).toBe(true)
  await win.mouse.move(from.x, from.y)
  await win.mouse.wheel(0, -400)
  await win.mouse.move(2, 2)
  await expect.poll(async () => (await viewerShot(win)).equals(still)).toBe(false)
  await app.close()
})

test('a pin in the free view shows while the view is where the note was made, and its mark brings the view back', async () => {
  const { app, win } = await launch()
  await win.getByTestId('view-free').click()
  await win.getByTestId('annotate').click()
  const id = await noteAt(win, 0.5, 0.6)
  await expect(win.getByTestId(`pin-${id}`)).toBeVisible()
  // Sending the note ends annotation mode, so the drag moves the view.
  await expect(win.getByTestId('annotate')).not.toHaveClass(/annotating-on/)
  await dragView(win)
  await expect(win.getByTestId(`pin-${id}`)).toHaveCount(0)
  await win.getByTestId('view-cut').click()
  await win.getByTestId(`mark-${id}`).click()
  await expect(win.getByTestId('view-free')).toHaveClass(/on/)
  await expect(win.getByTestId(`pin-${id}`)).toBeVisible()
  // Every open is a jump of its own.
  await dragView(win)
  await expect(win.getByTestId(`pin-${id}`)).toHaveCount(0)
  await win.getByTestId(`mark-${id}`).click()
  await expect(win.getByTestId(`pin-${id}`)).toBeVisible()
  await app.close()
})

test("a note's free-view place is not carried into another scene", async () => {
  const { app, win } = await launch({ scene: 'receiving' })
  await win.getByTestId('view-free').click()
  const fresh = await viewerShot(win)
  await win.getByTestId('scene-reading').click()
  await dragView(win)
  await win.getByTestId('annotate').click()
  const id = await noteAt(win, 0.5, 0.6)
  await win.getByTestId('view-cut').click()
  await win.getByTestId(`mark-${id}`).click()
  await expect(win.getByTestId(`pin-${id}`)).toBeVisible()
  await win.getByTestId('scene-receiving').click()
  await expect(win.getByTestId('view-free')).toHaveClass(/on/)
  await win.mouse.move(2, 2)
  await expect.poll(async () => (await viewerShot(win)).equals(fresh)).toBe(true)
  await app.close()
})

test('the free view keeps where the user left it within a scene: across views, looks, edit versions, an agent page, the whole film and the home page', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('view-free').click()
  await dragView(win)
  await win.getByTestId('annotate').click()
  const id = await noteAt(win, 0.5, 0.6)
  const pin = win.getByTestId(`pin-${id}`)
  await expect(pin).toBeVisible()
  await win.getByTestId('view-cut').click()
  await win.getByTestId('view-free').click()
  await expect(pin).toBeVisible()
  await win.getByTestId('look-final').click()
  await win.getByTestId('look-preview').click()
  await expect(pin).toBeVisible()
  await win.getByTestId('cut-select').selectOption('cut-2')
  await expect(pin).toBeVisible()
  await win.getByTestId('notice-look').click()
  await win.getByTestId('page-close').click()
  await expect(pin).toBeVisible()
  await win.getByTestId('scene-film').click()
  await win.getByTestId('scene-visitor').click()
  await expect(win.getByTestId('view-free')).toHaveClass(/on/)
  await expect(pin).toBeVisible()
  await win.getByTestId('page-home').click()
  await win.getByTestId('project-card-sample').click()
  await expect(win.getByTestId('view-free')).toHaveClass(/on/)
  await expect(pin).toBeVisible()
  await app.close()
})

test('the finished video follows the playhead while stopped, also when a note on it is opened', async () => {
  const { app, win } = await launch()
  await win.getByTestId('look-final').click()
  await expect(win.getByTestId('final-video')).toBeVisible()
  await seekTo(win, 0.5)
  await expect.poll(() => videoTime(win)).toBeGreaterThan(1)
  const at = await videoTime(win)
  await win.getByTestId('annotate').click()
  const id = await noteAt(win, 0.5, 0.5)
  await seekTo(win, 0.1)
  await expect.poll(() => videoTime(win)).toBeLessThan(at - 1)
  await win.getByTestId(`mark-${id}`).click()
  await expect.poll(async () => Math.abs((await videoTime(win)) - at)).toBeLessThan(0.1)
  await app.close()
})

test('a note on the timeline opened from its task leaves the whole film and an agent page for its scene', async () => {
  const { app, win } = await launch({ scene: 'receiving' })
  await win.getByTestId('scene-film').click()
  await win.getByTestId('rail-editor').click()
  await win.getByTestId('tab-tasks').click()
  await win.getByTestId('task-k3').click()
  await expect(win.getByTestId('timeline-lanes')).toBeVisible()
  await expect(win.getByTestId('scene-film')).not.toHaveClass(/on/)
  await win.getByTestId('notice-look').click()
  await expect(win.getByTestId('page-close')).toBeVisible()
  await win.getByTestId('rail-editor').click()
  await win.getByTestId('tab-tasks').click()
  await win.getByTestId('task-k3').click()
  await expect(win.getByTestId('page-close')).toHaveCount(0)
  await expect(win.getByTestId('timeline-lanes')).toBeVisible()
  await app.close()
})

test('a pin shows only on the camera it was made on, and opening its note goes back to that camera', async () => {
  const { app, win } = await launch()
  await win.getByTestId('thumb-cam-c').click()
  await win.getByTestId('annotate').click()
  await expect(win.locator('[data-testid^="pin-"]')).toHaveCount(0)
  const at = await viewerPoint(win, 0.5, 0.5)
  await win.mouse.click(at.x, at.y)
  await win.getByTestId('annotation-text').fill('Here')
  await win.getByTestId('annotation-send').click()
  const pin = win.locator('[data-testid^="pin-"]')
  await expect(pin).toHaveCount(1)
  const id = (await pin.getAttribute('data-testid'))!
  await win.getByTestId('view-cut').click()
  await expect(win.getByTestId('pin-p1')).toBeVisible()
  await expect(win.getByTestId(id)).toHaveCount(0)
  await win.getByTestId('thumb-cam-c').click()
  await expect(win.getByTestId(id)).toBeVisible()
  await win.getByTestId('scene-receiving').click()
  await win.getByTestId('rail-art').click()
  await win.getByTestId('tab-tasks').click()
  await win.getByTestId('task-k2').click()
  await expect(win.getByTestId('thumb-cam-e')).toHaveClass(/sel/)
  await expect(win.getByTestId('pin-p2')).toBeVisible()
  await app.close()
})

test('Take a look opens the agent page on the stage, and closing it returns to the scene', async () => {
  const { app, win } = await launch()
  await win.getByTestId('notice-look').click()
  await expect(win.getByTestId('page-view')).toBeVisible()
  // The notice is about the looks page, so that page opens, not another page by the same agent.
  await expect(win.getByTestId('page-view')).toContainText(t('sample.page.looks.title'))
  await expect(win.getByTestId('page-frame')).toBeVisible()
  await win.getByTestId('page-close').click()
  await expect(win.getByTestId('page-view')).toBeHidden()
  await expect(win.getByTestId('viewer')).toBeVisible()
  await app.close()
})

test('a message to a busy agent waits above the input, and can be sent now, taken back or deleted', async () => {
  const { app, win } = await launch()
  await win.getByTestId('rail-editor').click()
  const composer = win.getByTestId('composer')
  for (const text of ['first', 'second', 'third']) {
    await composer.fill(text)
    await win.getByTestId('send').click()
  }
  await expect(win.getByTestId('queue-tray')).toContainText('first')
  // A withdrawn message goes back above what is being typed, and only once.
  await composer.fill('typing')
  await win.getByTestId('queue-withdraw').first().click()
  await expect(composer).toHaveValue('first\ntyping')
  await win.getByTestId('rail-director').click()
  await win.getByTestId('rail-editor').click()
  await expect(composer).toHaveValue('first\ntyping')
  await win.getByTestId('queue-remove').first().click()
  await expect(win.getByTestId('queue-tray')).not.toContainText('second')
  await win.getByTestId('queue-remove').first().click()
  await expect(win.getByTestId('queue-tray')).toBeHidden()
  await app.close()
})

test("the director's All tasks groups the crew's work, and Undo marks a finished task undone", async () => {
  const { app, win } = await launch()
  await win.getByTestId('tab-tasks').click()
  await expect(win.getByTestId('task-k9')).toBeVisible()
  await expect(win.getByTestId('task-k4')).toBeVisible()
  await win.getByTestId('rail-art').click()
  await win.getByTestId('tab-tasks').click()
  await win.getByTestId('undo-k8').click()
  await expect(win.getByTestId('task-k8')).toContainText(t('task.status.undone'))
  await app.close()
})

test('the whole film shows the script and every shot, and a shot jumps to its moment', async () => {
  const { app, win } = await launch()
  await win.getByTestId('scene-film').click()
  await expect(win.getByTestId('film')).toBeVisible()
  await expect(win.locator('[data-testid^="shot-"]').first()).toBeVisible()
  // Scene 1 plays its ready version 1; its newer version 2 is the stale one.
  const firstShot = win.locator('[data-testid^="shot-receiving/"]').first()
  await expect(firstShot).toContainText(t('film.final'))
  await expect(firstShot).not.toContainText(t('film.finalOld'))
  await win.getByTestId('film-export').click()
  await expect(win.getByTestId('film-export-mp4')).toBeDisabled()
  await expect(win.getByTestId('film-export-edit')).toBeDisabled()
  // Both disabled buttons look disabled, the primary one included.
  const look = (id: string): Promise<string> => win.getByTestId(id).evaluate((el) => `${getComputedStyle(el).color} ${getComputedStyle(el).borderColor}`)
  expect(await look('film-export-mp4')).toBe(await look('film-export-edit'))
  await win.keyboard.press('Escape')
  await win.locator('[data-testid^="shot-"]').nth(1).click()
  await expect(win.getByTestId('viewer')).toBeVisible()
  await app.close()
})

test('the final look plays a version, switches versions, and a stale version says what changed', async () => {
  const { app, win } = await launch({ scene: 'receiving' })
  await win.getByTestId('look-final').click()
  await expect(win.getByTestId('final-video')).toBeVisible()
  await win.getByTestId('version-2').click()
  await expect(win.getByTestId('genbar')).toContainText(t('generation.stale.previewChanged'))
  await win.getByTestId('look-preview').click()
  await expect(win.getByTestId('viewer')).toBeVisible()
  await app.close()
})

test('the inspector asks before generating reference sheets and the scene, with a cost', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('open-inspector').click()
  await expect(win.getByTestId('inspector-drawer')).toBeVisible()
  // Mei's sheet waits for the user; the music is being checked, so it cannot be ordered again.
  await expect(win.getByTestId('confirm-references')).toContainText(t('inspector.confirmReferences', { count: 1 }))
  await expect(win.getByTestId('confirm-music')).toBeDisabled()
  await win.getByTestId('confirm-references').click()
  await expect(win.getByTestId('inspector-references')).toContainText(t('inspector.generating'))
  await expect(win.getByTestId('inspector-spent')).toBeVisible()
  await app.close()
})

test('the asset library shows each person once, finds by name and opens every version', async () => {
  const { app, win } = await launch()
  await win.getByTestId('open-assets').click()
  const library = win.getByTestId('asset-library')
  const places = library.getByTestId('assets-places').locator('.library-card')
  await expect(places).toHaveCount(1)
  await library.getByTestId('assets-search').fill('no such thing')
  await expect(library).toContainText(t('assets.notFound'))
  await library.getByTestId('assets-search').fill('')
  await places.click()
  const versions = win.getByTestId('file-versions').locator('button')
  await expect(versions).toHaveCount(2)
  await versions.nth(1).click()
  await expect(versions.nth(1)).toHaveClass(/on/)
  await win.keyboard.press('Escape')
  await library.getByTestId('assets-back').click()
  await expect(library).toHaveCount(0)
  await app.close()
})

test('playback runs on into the next scene and ends with the whole film, which can be watched again', async () => {
  test.setTimeout(90_000)
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('play').click()
  await expect(win.getByTestId('film-ended')).toBeVisible({ timeout: 30_000 })
  await win.getByTestId('restart').click()
  await expect(win.getByTestId('scene-receiving')).toHaveClass(/on/)
  await app.close()
})

test('an agent bound to a set shows the place by name', async () => {
  const { app, win } = await launch()
  await win.getByTestId('rail-room').click()
  await expect(win.getByTestId('agent-panel')).toContainText(`${t('template.location')} · ${t('sample.set.livingRoom')}`)
  await expect(win.getByTestId('agent-panel')).not.toContainText('living-room')
  await app.close()
})

test('a scene without its references missing can be generated as a trial or for delivery', async () => {
  const { app, win } = await launch({ scene: 'receiving' })
  await win.getByTestId('open-inspector').click()
  await expect(win.getByTestId('inspector-references')).toContainText(t('inspector.allReferences'))
  await expect(win.getByTestId('confirm-trial')).toBeEnabled()
  await expect(win.getByTestId('confirm-delivery')).toContainText(t('inspector.confirmScene', { version: 3 }))
  await app.close()
})

test('a scene with no finished video shows and plays its preview in the final look', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('look-final').click()
  await expect(win.getByTestId('final-video')).toHaveCount(0)
  await expect(win.getByTestId('genbar')).toContainText(t('generation.notYet'))
  await expect(win.getByTestId('viewer')).toContainText(t('viewer.noFinal'))
  await win.getByTestId('play').click()
  await expect.poll(() => seconds(win)).toBeGreaterThan(0.5)
  await app.close()
})

test('starting over from scene 1 restarts even while scene 1 plays from its start', async () => {
  const { app, win } = await launch({ scene: 'receiving' })
  await win.getByTestId('play').click()
  await expect.poll(() => seconds(win)).toBeGreaterThan(1.5)
  await win.getByTestId('restart').click()
  await expect.poll(() => seconds(win), { timeout: 1000 }).toBeLessThan(1)
  await app.close()
})

test('switching the edit version while playing carries on from the frame on screen', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('play').click()
  await expect.poll(() => seconds(win)).toBeGreaterThan(1.5)
  const other = await win.getByTestId('cut-select').locator('option').nth(1).getAttribute('value')
  const before = await seconds(win)
  await win.getByTestId('cut-select').selectOption(other!)
  // Starting over would show about 0.3 s here.
  await win.waitForTimeout(300)
  expect(await seconds(win)).toBeGreaterThanOrEqual(before)
  await app.close()
})

test('comparing two edit versions stops when the final look is shown', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('compare').click()
  await expect(win.getByTestId('viewer-compare')).toBeVisible()
  await win.getByTestId('look-final').click()
  await expect(win.getByTestId('viewer-compare')).toHaveCount(0)
  await app.close()
})

test('the version picked for a scene stays picked after visiting another scene', async () => {
  const { app, win } = await launch({ scene: 'receiving' })
  await win.getByTestId('look-final').click()
  await win.getByTestId('version-2').click()
  await win.getByTestId('scene-reading').click()
  await win.getByTestId('scene-receiving').click()
  await expect(win.getByTestId('version-2')).toHaveClass(/sel/)
  await app.close()
})

test('a trial version is labelled and is not the version the scene uses', async () => {
  const { app, win } = await launch()
  await win.getByTestId('look-final').click()
  await expect(win.getByTestId('version-1')).toContainText(t('asset.trial'))
  await expect(win.getByTestId('version-2')).toContainText(t('viewer.inUse'))
  await expect(win.getByTestId('version-1')).not.toContainText(t('viewer.inUse'))
  await app.close()
})

test('pins stay off the free view, and the window in its corner still goes back to the cut', async () => {
  const { app, win } = await launch()
  await expect(win.getByTestId('pin-p1')).toBeVisible()
  await win.getByTestId('view-free').click()
  await expect(win.getByTestId('pin-p1')).toHaveCount(0)
  await win.getByTestId('pip').click()
  await expect(win.getByTestId('view-cut')).toHaveClass(/on/)
  await app.close()
})

test('the end-of-film notice goes away when another scene is opened', async () => {
  test.setTimeout(90_000)
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('play').click()
  await expect(win.getByTestId('film-ended')).toBeVisible({ timeout: 30_000 })
  await win.getByTestId('scene-reading').click()
  await expect(win.getByTestId('film-ended')).toHaveCount(0)
  await app.close()
})

test('a white-model export keeps its progress and result when the user moves to the whole film and back', async () => {
  test.setTimeout(120_000)
  const { app, win } = await launch({ project: seededProject() })
  await win.getByTestId('export').click()
  await win.getByTestId('export-cut').click()
  await win.getByTestId('scene-film').click()
  await win.getByTestId('scene-reading').click()
  await expect(win.getByTestId('export-result')).toContainText(t('export.done', { file: '' }).trim(), { timeout: 90_000 })
  await app.close()
})

test('settings show the last four characters of the saved gateway key', async () => {
  const { app, win } = await launch({ fresh: true })
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  await win.getByTestId('gateway-key').fill('fl-test-1234')
  await win.getByTestId('settings-save').click()
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  await expect(win.getByTestId('gateway-key-saved')).toHaveText('•••• 1234')
  await expect(win.getByTestId('gateway-key')).toHaveCount(0)
  await app.close()
})

test('a project made on the home page is still there after the sample was opened', async () => {
  const { app, win } = await launch({ ready: false })
  await win.getByTestId('setup-start').click()
  // The first-run settings close and are saved before the home page is typed into, as a person would wait.
  await expect(win.getByTestId('setup-start')).toHaveCount(0)
  await expect(async () => {
    await win.getByTestId('home-idea').fill('Rain on the roof')
    await expect(win.getByTestId('home-create')).toBeEnabled({ timeout: 1000 })
  }).toPass()
  await win.getByTestId('home-create').click()
  await win.getByTestId('composer').fill('more rain')
  await win.getByTestId('send').click()
  await win.getByTestId('page-home').click()
  await win.getByTestId('project-card-sample').click()
  await win.getByTestId('page-home').click()
  await win.getByTestId('project-card').filter({ hasText: 'Rain on th' }).click()
  await expect(win.getByTestId('topbar-name')).toContainText('Rain on th')
  await expect(win.getByTestId('agent-panel')).toContainText('more rain')
  await app.close()
})

test('Take a look clears the notice, and opening a note lights its pin', async () => {
  const { app, win } = await launch()
  await win.getByTestId('notice-look').click()
  await expect(win.getByTestId('notice')).toHaveCount(0)
  await win.getByTestId('page-close').click()
  await win.getByTestId('rail-lin').click()
  await win.getByTestId('tab-tasks').click()
  await win.getByTestId('task-k1').click()
  await expect(win.getByTestId('pin-p1')).toHaveClass(/highlighted/)
  await app.close()
})

test('a scene node of the whole film finds its heading in the script again', async () => {
  const { app, win } = await launch()
  // Short enough that the last scene's heading is out of the script column at its top.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1100, 360))
  await win.getByTestId('scene-film').click()
  const film = win.getByTestId('film').getByTestId('script-document')
  await win.getByTestId('film-scene-visitor').click()
  const heading = film.locator('[data-scene="visitor"] h2')
  await expect(heading).toBeInViewport()
  await film.locator('..').evaluate((el) => el.scrollTo(0, 0))
  await expect(heading).not.toBeInViewport()
  await win.getByTestId('film-scene-visitor').click()
  await expect(heading).toBeInViewport()
  await app.close()
})

test('the whole-film canvas stays put while the shot map scrolls', async () => {
  const { app, win } = await launch()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setSize(1100, 640))
  await win.getByTestId('scene-film').click()
  const canvas = win.getByTestId('film').locator('canvas')
  const before = (await canvas.boundingBox())!.y
  const scrolled = await win.locator('.film-map').evaluate((el) => {
    el.scrollBy(0, 200)
    return el.scrollTop
  })
  expect(scrolled).toBeGreaterThan(0)
  expect((await canvas.boundingBox())!.y).toBe(before)
  await app.close()
})

test('a note goes to the agent picked under it, and its words stay as written', async () => {
  const { app, win } = await launch()
  await win.getByTestId('add-agent').click()
  await win.getByTestId('template-general').click()
  await win.getByTestId('agent-name').fill('Art Lead')
  await win.getByTestId('agent-save').click()
  await win.getByTestId('annotate').click()
  const at = await viewerPoint(win, 0.3, 0.6)
  await win.mouse.click(at.x, at.y)
  await win.getByTestId('annotation-box').getByRole('button', { name: 'Art Lead' }).click()
  await expect(win.getByTestId('annotation-text')).toHaveValue('')
  await win.getByTestId('annotation-text').pressSequentially('softer')
  await win.getByTestId('annotation-send').click()
  await expect(win.getByTestId('agent-panel')).toContainText('Art Lead')
  await expect(win.getByTestId('agent-panel')).toContainText('softer')
  await app.close()
})

test('a note on a picture of the sample opens above the picture, and reaches the director in the project the sample becomes', async () => {
  const { app, win } = await launch()
  await win.getByTestId('open-assets').click()
  await win.getByTestId('assets-places').locator('.library-card').click()
  await win.getByTestId('file-versions').locator('button').nth(1).click()
  await expect(win.getByTestId('file-dialog')).toBeVisible()
  await expect(win.getByTestId('pin-p5')).toHaveClass(/avatar-/)
  const picture = (await win.getByTestId('file-dialog').locator('.picture').boundingBox())!
  await win.mouse.click(picture.x + picture.width * 0.7, picture.y + picture.height * 0.3)
  await win.getByTestId('annotation-text').fill('Darker corner')
  await win.getByTestId('annotation-send').click()
  // The sample's pictures stay behind.
  await expect(win.getByTestId('file-dialog')).toHaveCount(0)
  await expect(win.getByTestId('agent-panel')).toContainText('Darker corner')
  await app.close()
})

test("a pin on an agent's page stays on its content while the page scrolls", async () => {
  const { app, win } = await launch()
  await win.getByTestId('notice-look').click()
  const pin = win.getByTestId('pin-p6')
  const before = (await pin.boundingBox())!.y
  const page = (await (await win.getByTestId('page-frame').elementHandle())!.contentFrame())!
  await page.locator('h1').waitFor()
  await page.evaluate(() => {
    document.body.style.minHeight = '3000px'
    scrollBy(0, 60)
  })
  await expect.poll(async () => before - (await pin.boundingBox())!.y).toBeCloseTo(60, 0)
  await app.close()
})

test('files dropped on the stage go into the asset library, which opens', async () => {
  const { app, win } = await launch()
  await win.getByTestId('viewer').evaluate((el) => {
    const data = new DataTransfer()
    data.items.add(new File(['x'], 'storyboard.png', { type: 'image/png' }))
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }))
  })
  await expect(win.getByTestId('asset-library')).toContainText('storyboard.png')
  await win.getByTestId('open-assets').click()
  await win.getByTestId('open-assets').click()
  await expect(win.getByTestId('asset-library')).toContainText('storyboard.png')
  await app.close()
})

test('the window never leaves the app for a dropped file or link', async () => {
  const { app, win } = await launch({ ready: false })
  await win.getByTestId('setup-start').click()
  const url = win.url()
  await win.evaluate(() => (window.location.href = 'https://example.com/'))
  // The refused navigation never finishes, so the check reads the window from the main process and the page itself.
  const shown = (): Promise<string> => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.getURL())
  await expect.poll(shown, { timeout: 2000 }).toBe(url)
  expect(await win.evaluate(() => document.querySelector('[data-testid="home"]') !== null)).toBe(true)
  await app.close()
})

test('a sound of the asset library opens', async () => {
  const { app, win } = await launch()
  await win.getByTestId('open-assets').click()
  await win.getByTestId('asset-sfx-steps').click()
  await expect(win.getByTestId('file-dialog')).toContainText(t('sample.asset.sfx-steps'))
  await app.close()
})

test('the avatar opens an emoji grid with a random one and the default back, and keeps its colour', async () => {
  const { app, win } = await launch()
  await win.getByTestId('add-agent').click()
  const dialog = win.getByTestId('agent-dialog')
  const avatar = dialog.getByTestId('avatar-change').locator('.avatar')
  await dialog.getByTestId('agent-name').fill('Gaffer')
  await expect(avatar).toHaveText('G')
  await dialog.getByTestId('avatar-change').click()
  await expect(win.getByTestId('avatar-picker')).toBeVisible()
  await expect(win.getByTestId('avatar-emoji')).toHaveCount(32)
  await win.locator('[data-testid="avatar-emoji"][data-emoji="🎬"]').click()
  await expect(win.getByTestId('avatar-picker')).toBeHidden()
  await expect(avatar).toHaveText('🎬')
  await dialog.getByTestId('swatch-pink').click()
  await expect(avatar).toHaveText('🎬')
  await expect(avatar).toHaveClass(/avatar-pink/)
  await dialog.getByTestId('avatar-change').click()
  await win.getByTestId('avatar-random').click()
  const random = await avatar.textContent()
  expect(random).not.toBe('🎬')
  expect(await win.locator(`[data-testid="avatar-emoji"][data-emoji="${random}"]`).count()).toBe(1)
  await dialog.getByTestId('avatar-change').click()
  await win.getByTestId('avatar-reset').click()
  await expect(avatar).toHaveText('G')
  await expect(avatar).toHaveClass(/avatar-pink/)
  // Esc closes the open grid, not the dialog under it.
  await dialog.getByTestId('avatar-change').click()
  await win.keyboard.press('Escape')
  await expect(win.getByTestId('avatar-picker')).toBeHidden()
  await expect(dialog).toBeVisible()
  await app.close()
})

test('the notice leaves every scene chip clickable in a narrow window', async () => {
  const { app, win } = await launch()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1024, 720))
  await expect(win.getByTestId('notice')).toBeVisible()
  const hits = await win.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-testid^="scene-"].scene-chip')].map((chip) => {
      const r = chip.getBoundingClientRect()
      return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === chip
    }),
  )
  expect(hits.length).toBeGreaterThan(1)
  expect(hits.every(Boolean)).toBe(true)
  await app.close()
})

test('the export menu closes on a click outside it and on Esc', async () => {
  const { app, win } = await launch()
  await win.getByTestId('export').click()
  await expect(win.getByTestId('export-menu')).toBeVisible()
  await win.getByTestId('timeline-lanes').click({ position: { x: 4, y: 4 } })
  await expect(win.getByTestId('export-menu')).toBeHidden()
  await win.getByTestId('export').click()
  await expect(win.getByTestId('export-menu')).toBeVisible()
  await win.keyboard.press('Escape')
  await expect(win.getByTestId('export-menu')).toBeHidden()
  await app.close()
})

// Moves the playhead to the last frame with a press at the right end of the ruler.
const toEnd = async (win: Page): Promise<void> => {
  const lanes = (await win.getByTestId('timeline-lanes').boundingBox())!
  await win.mouse.move(lanes.x + lanes.width - 0.5, lanes.y + 8)
  await win.mouse.down()
  await win.mouse.up()
}

test('play at the end of a scene in the final look plays that scene again', async () => {
  const { app, win } = await launch({ scene: 'receiving' })
  await win.getByTestId('look-final').click()
  await toEnd(win)
  await win.getByTestId('play').click()
  await win.waitForTimeout(500)
  await expect(win.getByTestId('scene-receiving')).toHaveClass(/on/)
  expect(await seconds(win)).toBeLessThan(2)
  await app.close()
})

test('switching from the final look to the preview while playing carries on', async () => {
  const { app, win } = await launch({ scene: 'receiving' })
  await win.getByTestId('look-final').click()
  await win.getByTestId('play').click()
  await expect.poll(() => seconds(win)).toBeGreaterThan(1.5)
  const before = await seconds(win)
  await win.getByTestId('look-preview').click()
  await win.waitForTimeout(300)
  expect(await seconds(win)).toBeGreaterThanOrEqual(before)
  await app.close()
})

test('the final look of a scene without a finished video shows the cut, and a note there goes to who keeps the thing', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  const live = (await win.getByTestId('viewer').getAttribute('data-camera'))!
  const other = (await win.locator('[data-testid^="view-cam-"]').evaluateAll((els, onAir) => els.map((e) => e.getAttribute('data-testid')!.slice(5)).find((id) => id !== onAir), live))!
  await win.getByTestId(`view-${other}`).click()
  await expect(win.getByTestId('viewer')).toHaveAttribute('data-camera', other)
  await win.getByTestId('look-final').click()
  await expect(win.getByTestId('viewer')).toHaveAttribute('data-camera', live)
  await win.getByTestId('annotate').click()
  const at = await viewerPoint(win, 0.5, 0.6)
  await win.mouse.click(at.x, at.y)
  await expect(win.getByTestId('annotation-to-director')).not.toHaveClass(/on/)
  await win.getByTestId('annotation-text').fill('Softer here')
  await win.getByTestId('annotation-send').click()
  await expect(win.locator('[data-testid^="pin-"]').last()).toBeVisible()
  await app.close()
})

test('settings Cancel drops a typed gateway key', async () => {
  const { app, win, userData } = await launch({ fresh: true })
  const file = join(userData, 'gateway-key.bin')
  const kept = (): string => (existsSync(file) ? readFileSync(file, 'base64') : '')
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  await win.getByTestId('gateway-key').fill('kept-5678')
  await win.getByTestId('settings-save').click()
  await expect.poll(kept).not.toBe('')
  const saved = kept()
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  // Esc and the Cancel beside the input go back to the saved key; the dialog stays open.
  await win.getByTestId('gateway-key-change').click()
  await win.getByTestId('gateway-key').press('Escape')
  await expect(win.getByTestId('gateway-key-saved')).toHaveText('•••• 5678')
  await win.getByTestId('gateway-key-change').click()
  await win.getByTestId('gateway-key-keep').click()
  await expect(win.getByTestId('gateway-key-saved')).toHaveText('•••• 5678')
  await win.getByTestId('gateway-key-change').click()
  await win.getByTestId('gateway-key').fill('wrong-0000')
  await win.getByTestId('settings-cancel').click()
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  await expect(win.getByTestId('gateway-key-saved')).toHaveText('•••• 5678')
  expect(kept()).toBe(saved)
  await app.close()
})

test("the sample's later note comes once, not again on every return to the sample", async () => {
  const { app, win } = await launch({ ready: false, fresh: true })
  await win.clock.install()
  await win.getByTestId('setup-sample').click()
  await win.clock.runFor(21_000)
  await expect(win.getByTestId('notice')).toContainText(t('notification.more', { count: 1 }))
  await win.getByTestId('notice-dismiss').click()
  await win.getByTestId('page-home').click()
  await win.getByTestId('project-card-sample').click()
  await win.clock.runFor(21_000)
  await expect(win.getByTestId('notice')).not.toContainText(t('notification.more', { count: 1 }))
  await app.close()
})

test('a file dropped on an agent page goes into the asset library', async () => {
  const { app, win } = await launch()
  await win.getByTestId('notice-look').click()
  const box = (await win.getByTestId('page-frame').boundingBox())!
  // A drop as the system makes it, aimed at the page itself.
  const cdp = await win.context().newCDPSession(win)
  const data = { items: [], files: [join(process.cwd(), 'src/renderer/src/sample/media/ref-lin.png')], dragOperationsMask: 1 }
  // The page is a process of its own, so the system hands it the drag first; the layer the window then puts over the
  // page takes it from there.
  const page = (await (await win.getByTestId('page-frame').elementHandle())!.contentFrame())!
  await page.locator('h1').waitFor()
  const inPage = await win.context().newCDPSession(page)
  for (const type of ['dragEnter', 'dragOver'] as const) await inPage.send('Input.dispatchDragEvent', { type, x: box.width / 2, y: box.height / 2, data })
  await expect(win.getByTestId('page-drop')).toBeVisible()
  const drag = (type: 'dragEnter' | 'dragOver' | 'drop') => cdp.send('Input.dispatchDragEvent', { type, x: box.x + box.width / 2, y: box.y + box.height / 2, data })
  await drag('dragEnter')
  await drag('dragOver')
  await drag('drop')
  await expect(win.getByTestId('asset-library')).toContainText('ref-lin.png')
  await app.close()
})

test('a system notification opens its own project and the place it points at', async () => {
  const { app, win } = await launch({ ready: false })
  await win.getByTestId('setup-sample').click()
  await expect(win.getByTestId('notice')).toBeVisible()
  await win.getByTestId('page-home').click()
  await win.getByTestId('home-idea').fill('Another film')
  await win.getByTestId('home-create').click()
  await expect(win.getByTestId('topbar-name')).toContainText('Another fi')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.send('notification:open', JSON.stringify(['sample-letter', 'n1'])))
  await expect(win.getByTestId('page-view')).toContainText(t('sample.page.looks.title'))
  await app.close()
})

test('a system notification still opens its note after an earlier attempt to open a project failed', async () => {
  const { app, win } = await launch({ ready: false })
  await win.getByTestId('setup-sample').click()
  await expect(win.getByTestId('notice')).toBeVisible()
  await win.getByTestId('page-home').click()
  await win.getByTestId('home-idea').fill('Another film')
  await win.getByTestId('home-create').click()
  await win.getByTestId('page-home').click()
  const notProject = mkdtempSync(join(tmpdir(), 'forelens-plain-'))
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [p] })) as typeof dialog.showOpenDialog
  }, notProject)
  await win.getByTestId('home').getByTestId('project-open').click()
  await expect(win.getByTestId('project-error')).toBeVisible()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.send('notification:open', JSON.stringify(['sample-letter', 'n1'])))
  await expect(win.getByTestId('page-view')).toContainText(t('sample.page.looks.title'))
  await app.close()
})

test("a sample made again in another language sends its later note to the system again", async () => {
  const { app, win } = await launch({ ready: false, fresh: true })
  // What the window asks the system to show, recorded in place of the system notification.
  await app.evaluate(({ ipcMain }) => {
    const sent: string[] = []
    ;(globalThis as { sent?: string[] }).sent = sent
    ipcMain.removeHandler('app:notify')
    ipcMain.handle('app:notify', (_event, note: { id: string }) => sent.push(note.id) > 0)
  })
  const laterSent = (): Promise<number> => app.evaluate(() => (globalThis as { sent?: string[] }).sent!.filter((id) => id.includes('n-later')).length)
  await win.clock.install()
  await win.getByTestId('setup-sample').click()
  await win.clock.runFor(21_000)
  await expect.poll(laterSent).toBe(1)
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  await win.getByTestId('language-select').selectOption('ja')
  // The sample is made again, and its note timed again, once the setting is saved and the window speaks Japanese.
  await expect(win.locator('html')).toHaveAttribute('lang', 'ja')
  await win.clock.runFor(21_000)
  await expect.poll(laterSent).toBe(2)
  await app.close()
})
