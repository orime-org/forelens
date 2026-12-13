import { expect, test, type Page } from '@playwright/test'
import { launch } from './launch.js'

// The user paths of the UI demo, walked on the sample film.

const viewerPoint = async (win: Page, fx: number, fy: number): Promise<{ x: number; y: number }> => {
  const b = (await win.getByTestId('viewer').boundingBox())!
  return { x: b.x + b.width * fx, y: b.y + b.height * fy }
}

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

test('the writer opens the whole script, which can be edited', async () => {
  const { app, win } = await launch()
  await win.getByTestId('rail-writer').click()
  await expect(win.getByTestId('script-document')).toBeVisible()
  await expect(win.getByTestId('script-document')).toContainText('So that is how it was.')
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

test('Take a look opens the agent page on the stage, and closing it returns to the scene', async () => {
  const { app, win } = await launch()
  await win.getByTestId('notice-look').click()
  await expect(win.getByTestId('page-view')).toBeVisible()
  // The notice is about the looks page, so that page opens, not another page by the same agent.
  await expect(win.getByTestId('page-view')).toContainText("Lin's look · pick one")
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
  await win.getByTestId('queue-withdraw').first().click()
  await expect(composer).toHaveValue('first')
  await win.getByTestId('queue-remove').first().click()
  await expect(win.getByTestId('queue-tray')).not.toContainText('second')
  await win.getByTestId('queue-send-now').first().click()
  await expect(win.getByTestId('queue-tray')).toBeHidden()
  await expect(win.getByTestId('agent-panel')).toContainText('third')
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
  await expect(win.getByTestId('task-k8')).toContainText('Undone')
  await app.close()
})

test('the whole film shows the script and every shot, and a shot jumps to its moment', async () => {
  const { app, win } = await launch()
  await win.getByTestId('scene-film').click()
  await expect(win.getByTestId('film')).toBeVisible()
  await expect(win.locator('[data-testid^="shot-"]').first()).toBeVisible()
  // Scene 1 plays its ready version 1; its newer version 2 is the stale one.
  const firstShot = win.locator('[data-testid^="shot-receiving/"]').first()
  await expect(firstShot).toContainText('Final')
  await expect(firstShot).not.toContainText('Final · old')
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
  await expect(win.getByTestId('genbar')).toContainText('The preview changed')
  await win.getByTestId('look-preview').click()
  await expect(win.getByTestId('viewer')).toBeVisible()
  await app.close()
})

test('the inspector asks before generating reference sheets and the scene, with a cost', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('open-inspector').click()
  await expect(win.getByTestId('inspector-drawer')).toBeVisible()
  // Mei's sheet is already being generated; Tao's waits for the user.
  await expect(win.getByTestId('confirm-references')).toContainText('Generate 1 sheet')
  await win.getByTestId('confirm-references').click()
  await expect(win.getByTestId('inspector-references')).toContainText('Generating')
  await expect(win.getByTestId('inspector-spent')).toBeVisible()
  await app.close()
})

test('the asset library lists assets and keeps a trial picture as final', async () => {
  const { app, win } = await launch()
  await win.getByTestId('open-assets').click()
  await expect(win.getByTestId('asset-drawer')).toBeVisible()
  const keep = win.locator('[data-testid^="keep-"]').first()
  await keep.click()
  await expect(win.locator('[data-testid^="keep-"]')).toHaveCount(0)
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
  await expect(win.getByTestId('agent-panel')).toContainText('Location · Living room')
  await expect(win.getByTestId('agent-panel')).not.toContainText('living-room')
  await app.close()
})
