import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import * as THREE from 'three'
import { fitAspect } from '../src/shared/camera.js'
import { readingSample } from '../src/shared/samples/reading.js'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

// Item 12: actions written as who goes where at what pace; their lengths, what follows them and the scene's length
// are worked out (design 6.10).

const left = async (block: Locator): Promise<number> => (await block.boundingBox())!.x
const total = async (win: Page): Promise<string> => (await win.getByTestId('time').textContent())!.split('/')[1]!.trim()
const inspect = async (win: Page, id: string): Promise<void> => {
  await win.getByTestId(`row-${id}`).click()
  await expect(win.getByTestId('inspector-actions')).toBeVisible()
}

test('changing a pace moves the actions and cut points that follow, and the scene gets longer', async () => {
  const { win, errors } = await launch()
  await expect(win.locator('[data-op="linWalk"] .block-pace')).toHaveText(t('pace.normal'))
  await expect(win.locator('[data-op="linSit"] .block-follows')).toHaveText('↳')
  const sitBefore = await left(win.locator('[data-op="linSit"]'))
  const lengthBefore = await total(win)
  await inspect(win, 'lin')
  await win.getByTestId('action-pace-linWalk').selectOption('slow')
  await expect(win.locator('[data-op="linWalk"] .block-pace')).toHaveText(t('pace.slow'))
  await expect.poll(() => left(win.locator('[data-op="linSit"]'))).toBeGreaterThan(sitBefore + 5)
  await expect.poll(() => total(win)).not.toBe(lengthBefore)
  expect(Number.parseFloat(await total(win))).toBeGreaterThan(Number.parseFloat(lengthBefore))
  await expect(win.getByTestId('problems-reading')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a length written by dragging a block is kept as written, and a walk made too quick is reported', async () => {
  const { win } = await launch()
  const walk = win.locator('[data-op="linWalk"]')
  const box = (await walk.boundingBox())!
  const grip = win.getByTestId('grip-linWalk')
  const g = (await grip.boundingBox())!
  await win.mouse.move(g.x + g.width / 2, g.y + g.height / 2)
  await win.mouse.down()
  await win.mouse.move(box.x + box.width * 0.4, g.y + g.height / 2, { steps: 5 })
  await win.mouse.up()
  await expect(walk.locator('.block-pace')).toHaveCount(0)
  await expect.poll(async () => (await walk.boundingBox())!.width).toBeLessThan(box.width * 0.6)
  await inspect(win, 'lin')
  await expect(win.getByTestId('action-mode-linWalk')).toHaveValue('fixed')
  await expect(win.getByTestId('physics-lin').first()).toBeVisible()
  // Back to its pace: the length is worked out again and the problem goes.
  await win.getByTestId('action-mode-linWalk').selectOption('worked')
  await expect(walk.locator('.block-pace')).toHaveText(t('pace.normal'))
  await expect(win.getByTestId('physics-lin')).toHaveCount(0)
})

// Where a point of the ground is on the free view, from its camera as it starts.
async function screenOf(win: Page): Promise<(p: readonly number[]) => { x: number; y: number }> {
  const viewer = (await win.getByTestId('viewer').boundingBox())!
  const sample = readingSample()
  const fit = fitAspect({ x: 0, y: 0, width: viewer.width, height: viewer.height }, sample.width / sample.height)
  const camera = new THREE.PerspectiveCamera(50, sample.width / sample.height, 0.05, 200)
  camera.position.set(0.8, 6, 6)
  camera.lookAt(0.8, 0, 0.8)
  camera.updateMatrixWorld()
  return (p) => {
    const v = new THREE.Vector3(p[0], p[1]! + 0.02, p[2]).project(camera)
    return { x: viewer.x + fit.x + ((v.x + 1) / 2) * fit.width, y: viewer.y + fit.y + ((1 - v.y) / 2) * fit.height }
  }
}
const lanesX = async (win: Page, frame: number): Promise<number> => {
  const box = (await win.getByTestId('timeline-lanes').boundingBox())!
  const length = Number.parseFloat(await total(win)) * 24
  return box.x + (frame / length) * box.width
}

test('a press on a block edge that does not drag keeps its pace', async () => {
  const { win } = await launch()
  const grip = (await win.getByTestId('grip-linWalk').boundingBox())!
  await win.mouse.click(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await expect(win.locator('[data-op="linWalk"] .block-pace')).toHaveText(t('pace.normal'))
})

test('a length typed in seconds is kept as written', async () => {
  const { win } = await launch()
  await inspect(win, 'lin')
  await win.getByTestId('action-mode-linSit').selectOption('fixed')
  await win.getByTestId('action-seconds-linSit').fill('3')
  await win.getByTestId('action-seconds-linSit').press('Enter')
  await expect(win.getByTestId('action-linSit')).toContainText(t('action.span', { from: '', to: '', length: '3.0' }).split('–')[1]!.trim())
  await expect(win.getByTestId('action-mode-linSit')).toHaveValue('fixed')
})

test('a change that would put two cut points on one frame is refused, and says which shots, with the inspector closed', async () => {
  const { win } = await launch()
  const grip = (await win.getByTestId('grip-doorSwing').boundingBox())!
  await win.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await win.mouse.down()
  await win.mouse.move(await lanesX(win, 144), grip.y + grip.height / 2, { steps: 6 })
  await win.mouse.up()
  const refused = win.getByTestId('action-refused')
  await expect(refused).toContainText(t('refusal.shot', { n: 4, camera: 'cam-b' }))
  await expect(refused).toContainText(t('refusal.shot', { n: 5, camera: 'cam-f' }))
  await refused.getByRole('button').click()
  await expect(refused).toHaveCount(0)
})

test('points added and taken out of a path in a project folder are saved, and the start point stays', async () => {
  const root = seededProject()
  const { win } = await launch({ project: root })
  await inspect(win, 'lin')
  await win.getByTestId('action-path-linWalk').click()
  await expect(win.getByTestId('path-bar')).toBeVisible()
  const at = await screenOf(win)
  const stored = (): number[][] =>
    (
      JSON.parse(readFileSync(join(root, 'scenes/reading/scene.json'), 'utf8')) as { tracks: Record<string, { id?: string; path?: number[][] }[]> }
    ).tracks.lin!.find((o) => o.id === 'linWalk')!.path!
  const middle = at([-0.475, 0, 1.125])
  await win.keyboard.down('Alt')
  await win.mouse.click(middle.x, middle.y)
  await win.keyboard.up('Alt')
  await expect.poll(() => stored().length).toBe(3)
  // The new point is picked; Delete takes it out again.
  await win.keyboard.press('Delete')
  await expect.poll(() => stored().length).toBe(2)
  // The start point is where Lin is: it does not move, and Delete leaves it.
  const start = at([-1.5, 0, 1.5])
  await win.mouse.move(start.x, start.y)
  await win.mouse.down()
  await win.mouse.move(start.x + 60, start.y + 40, { steps: 5 })
  await win.mouse.up()
  await win.keyboard.press('Delete')
  // A point added after that is written once the drag and the Delete before it would have been.
  await win.keyboard.down('Alt')
  await win.mouse.click(middle.x, middle.y)
  await win.keyboard.up('Alt')
  await expect.poll(() => stored().length).toBe(3)
  expect(stored()[0]).toEqual([-1.5, 0, 1.5])
})

test('a walk path dragged on the free view changes how long the walk takes', async () => {
  const { win } = await launch()
  await inspect(win, 'lin')
  const span = async (): Promise<string> => (await win.getByTestId('action-linWalk').locator('.hint').first().textContent())!
  const before = await span()
  await win.getByTestId('action-path-linWalk').click()
  await expect(win.getByTestId('path-bar')).toBeVisible()
  await expect(win.getByTestId('viewer')).toHaveAttribute('data-camera', 'free')
  // Where the walk's end point is on screen, from the free view's camera as it starts.
  const viewer = (await win.getByTestId('viewer').boundingBox())!
  const sample = readingSample()
  const fit = fitAspect({ x: 0, y: 0, width: viewer.width, height: viewer.height }, sample.width / sample.height)
  const camera = new THREE.PerspectiveCamera(50, sample.width / sample.height, 0.05, 200)
  camera.position.set(0.8, 6, 6)
  camera.lookAt(0.8, 0, 0.8)
  camera.updateMatrixWorld()
  const onScreen = (p: readonly number[]): { x: number; y: number } => {
    const v = new THREE.Vector3(p[0], p[1]! + 0.02, p[2]).project(camera)
    return { x: viewer.x + fit.x + ((v.x + 1) / 2) * fit.width, y: viewer.y + fit.y + ((1 - v.y) / 2) * fit.height }
  }
  const end = onScreen([0.55, 0, 0.75])
  const further = onScreen([0.55, 0, 2.2])
  await win.mouse.move(end.x, end.y)
  await win.mouse.down()
  await win.mouse.move(further.x, further.y, { steps: 6 })
  await win.mouse.up()
  await expect.poll(span).not.toBe(before)
  await win.getByTestId('path-done').click()
  await expect(win.getByTestId('path-bar')).toHaveCount(0)
})

test('a pace changed in a project folder is saved there and read back', async () => {
  const root = seededProject()
  const { win } = await launch({ project: root })
  await inspect(win, 'mei')
  await win.getByTestId('action-pace-meiEnter').selectOption('brisk')
  await expect(win.locator('[data-op="meiEnter"] .block-pace')).toHaveText(t('pace.brisk'))
  const file = JSON.parse(readFileSync(join(root, 'scenes/reading/scene.json'), 'utf8')) as { tracks: Record<string, { id?: string; pace?: string }[]> }
  expect(file.tracks.mei!.find((o) => o.id === 'meiEnter')!.pace).toBe('brisk')
  const again = await launch({ project: root })
  await expect(again.win.locator('[data-op="meiEnter"] .block-pace')).toHaveText(t('pace.brisk'))
})

test("the project's default speeds set how long a walk takes, in a project folder and the sample alike", async () => {
  for (const project of [seededProject(), undefined]) {
    const { win } = await launch(project ? { project } : {})
    const before = Number.parseFloat(await total(win))
    await win.getByTestId('topbar-name').click()
    await win.getByTestId('world-speeds').locator('summary').click()
    await expect(win.getByTestId('speed-paces.person.normal')).toHaveValue('1.35')
    await win.getByTestId('speed-paces.person.normal').fill('0')
    await expect(win.getByTestId('project-settings-save')).toBeDisabled()
    await win.getByTestId('speed-paces.person.normal').fill('2.7')
    await win.getByTestId('project-settings-save').click()
    await expect(win.getByTestId('project-settings')).toBeHidden()
    await expect.poll(async () => Number.parseFloat(await total(win))).toBeLessThan(before)
    if (project)
      expect(
        (JSON.parse(readFileSync(join(project, 'project.json'), 'utf8')) as { world: { speeds: { paces: { person: { normal: number } } } } }).world.speeds.paces
          .person.normal,
      ).toBe(2.7)
  }
})

test('a refused change while a path is adjusted leaves the path bar and an open inspector clear', async () => {
  const { win } = await launch()
  await inspect(win, 'lin')
  await win.getByTestId('action-path-linWalk').click()
  await expect(win.getByTestId('path-bar')).toBeVisible()
  const grip = (await win.getByTestId('grip-doorSwing').boundingBox())!
  await win.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await win.mouse.down()
  await win.mouse.move(await lanesX(win, 144), grip.y + grip.height / 2, { steps: 6 })
  await win.mouse.up()
  const refused = win.getByTestId('action-refused')
  await expect(refused).toBeVisible()
  await expect(win.getByTestId('inspector-drawer')).toBeVisible()
  // What is on top at the middle of each button is the button.
  for (const button of [win.getByTestId('path-bar').getByRole('button'), refused.getByRole('button')]) {
    const box = (await button.boundingBox())!
    expect(
      await win.evaluate(
        ([x, y]) => document.elementFromPoint(x!, y!)?.closest('button')?.textContent ?? null,
        [box.x + box.width / 2, box.y + box.height / 2],
      ),
    ).toBe(await button.textContent())
  }
  await refused.getByRole('button').click()
  await expect(refused).toHaveCount(0)
  await win.getByTestId('path-bar').getByRole('button').click()
  await expect(win.getByTestId('path-bar')).toHaveCount(0)
})

test('a door swing is named the same on the timeline as in the inspector, and an emptied turning speed follows the default again', async () => {
  const { win } = await launch()
  await expect(win.locator('[data-op="doorSwing"]').first()).toContainText(t('action.swing'))
  await inspect(win, 'lin')
  const span = async (): Promise<string> => (await win.getByTestId('action-linTurn').locator('.hint').first().textContent())!
  const before = await span()
  await win.getByTestId('action-speed-linTurn').fill('20')
  await win.getByTestId('action-speed-linTurn').press('Enter')
  await expect.poll(span).not.toBe(before)
  await win.getByTestId('action-speed-linTurn').fill('')
  await win.getByTestId('action-speed-linTurn').press('Enter')
  await expect.poll(span).toBe(before)
  await expect(win.getByTestId('action-speed-linTurn')).toHaveValue('')
})

test('default speeds a scene cannot be worked out with are not saved, and the dialog says which scene and why', async () => {
  const project = seededProject()
  const { win } = await launch({ project })
  const stored = (): number =>
    (JSON.parse(readFileSync(join(project, 'project.json'), 'utf8')) as { world: { speeds: { swingSpeed: number } } }).world.speeds.swingSpeed
  const before = stored()
  await win.getByTestId('topbar-name').click()
  await win.getByTestId('world-speeds').locator('summary').click()
  await win.getByTestId('speed-swingSpeed').fill('0.02')
  await win.getByTestId('project-settings-save').click()
  const failed = win.getByTestId('project-settings').locator('.status-error')
  await expect(failed).toContainText(t('projectSettings.sceneDoesntFit', { scene: '', reason: '' }).trim())
  await expect(failed).toContainText(t('refusal.tooLong', { action: `${readingSample().names.door} · ${t('action.swing')}` }))
  await expect(win.getByTestId('project-settings')).toBeVisible()
  expect(stored()).toBe(before)
  await win.keyboard.press('Escape')
  await expect(win.getByTestId('project-settings')).toBeHidden()
})

test('a path point dragged while the scene plays stays where it is held', async () => {
  const { win } = await launch()
  await inspect(win, 'lin')
  await win.getByTestId('action-path-linWalk').click()
  await expect(win.getByTestId('path-bar')).toBeVisible()
  const at = await screenOf(win)
  const drawn = async (): Promise<number[][]> => JSON.parse((await win.getByTestId('viewer').getAttribute('data-path'))!) as number[][]
  const stored = await drawn()
  await win.getByTestId('play').click()
  const end = at(stored.at(-1) as [number, number, number])
  await win.mouse.move(end.x, end.y)
  await win.mouse.down()
  await win.mouse.move(end.x - 40, end.y - 30, { steps: 5 })
  // Held still while frames go by: the point drawn stays where it was dragged.
  await win.waitForTimeout(400)
  const held = (await drawn()).at(-1)!
  expect(held).not.toEqual(stored.at(-1))
  await win.waitForTimeout(400)
  expect((await drawn()).at(-1)).toEqual(held)
  await win.mouse.up()
  await win.getByTestId('play').click()
})

test('a path drag the scene cannot take is drawn back where the path is kept', async () => {
  const root = seededProject()
  const file = join(root, 'scenes/reading/scene.json')
  writeFileSync(file, JSON.stringify({ ...(JSON.parse(readFileSync(file, 'utf8')) as object), lengthFrames: readingSample().scene.lengthFrames }))
  const { win } = await launch({ project: root })
  await inspect(win, 'lin')
  await win.getByTestId('action-path-linWalk').click()
  await expect(win.getByTestId('path-bar')).toBeVisible()
  const at = await screenOf(win)
  const drawn = async (): Promise<number[][]> => JSON.parse((await win.getByTestId('viewer').getAttribute('data-path'))!) as number[][]
  const kept = await drawn()
  const end = at(kept.at(-1)!)
  // Further from where Lin starts, so the walk would take longer than the scene has.
  const further = at([2.5, 0, 0.75])
  await win.mouse.move(end.x, end.y)
  await win.mouse.down()
  await win.mouse.move(further.x, further.y, { steps: 6 })
  await win.mouse.up()
  await expect(win.getByTestId('action-refused')).toBeVisible()
  await expect.poll(drawn).toEqual(kept)
  await win.getByTestId('action-refused').getByRole('button').click()
  await win.getByTestId('path-bar').getByRole('button').click()
})

test('with a drawer open, the bar over the final look keeps its text and button inside it', async () => {
  const { win } = await launch({ scene: 'visitor' })
  await win.getByTestId('look-final').click()
  const bar = win.getByTestId('genbar')
  await win.getByTestId('look-preview').click()
  await win.getByTestId('open-results').click()
  await win.getByTestId('look-final').click()
  await expect(win.getByTestId('results-drawer')).toBeVisible()
  const box = (await bar.boundingBox())!
  const button = (await bar.getByRole('button').boundingBox())!
  expect(button.x + button.width).toBeLessThanOrEqual(box.x + box.width + 0.5)
  // The button's words stay on one line however narrow the bar gets.
  expect(
    await bar.getByRole('button').evaluate((b) => {
      const r = document.createRange()
      r.selectNodeContents(b)
      return new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size
    }),
  ).toBe(1)
  const drawer = (await win.getByTestId('results-drawer').boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(drawer.x)
  await win.getByTestId('look-preview').click()
})

// What the visual review of #26 settled: every bar over the picture stays clear of an open drawer, marks and names on
// the timeline are big enough to hit, blocks keep their colour under the pointer, and the inspector says what a pace
// moves at.
test('in a narrow window with a drawer open, the bar over the picture and its button stay left of the drawer', async () => {
  const { app, win } = await launch({ scene: 'visitor' })
  await win.getByTestId('look-final').click()
  const bar = win.getByTestId('genbar')
  await win.getByTestId('look-preview').click()
  await win.getByTestId('open-results').click()
  await win.getByTestId('look-final').click()
  await expect(win.getByTestId('results-drawer')).toBeVisible()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1130, 900))
  try {
    await expect.poll(async () => (await win.getByTestId('results-drawer').boundingBox())!.x).toBeLessThan(800)
    const drawer = (await win.getByTestId('results-drawer').boundingBox())!
    const box = (await bar.boundingBox())!
    const button = (await bar.getByRole('button').boundingBox())!
    expect(box.x + box.width).toBeLessThanOrEqual(drawer.x)
    expect(button.x + button.width).toBeLessThanOrEqual(drawer.x)
  } finally {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.setContentSize(1440, 900))
    await win.getByTestId('look-preview').click()
  }
})

test('a block keeps its colour under the pointer, and a row name is hit across its whole cell', async () => {
  const { win } = await launch()
  const block = win.locator('[data-op="linWalk"]')
  const colour = (): Promise<string> => block.evaluate((b) => getComputedStyle(b).backgroundColor)
  await win.mouse.move(0, 0)
  const resting = await colour()
  await block.hover()
  // Past the background's transition.
  await win.waitForTimeout(400)
  expect(await colour()).toBe(resting)
  const name = (await win.getByTestId('row-lin').boundingBox())!
  expect(name.height).toBeGreaterThanOrEqual(24)
  expect(name.width).toBeGreaterThanOrEqual(100)
})

test('a block shows its name before its pace', async () => {
  const { win } = await launch()
  const order = await win
    .locator('[data-op="meiApproach"]')
    .evaluate((b) => [...b.childNodes].map((n) => (n.nodeType === 3 ? 'name' : (n as Element).className)).filter((c) => c === 'name' || c === 'block-pace'))
  expect(order).toEqual(['name', 'block-pace'])
})

test('a problem mark and a length grip are big enough to hit, and the problem box leaves its mark in sight', async () => {
  const { win } = await launch()
  const walk = win.locator('[data-op="linWalk"]')
  const box = (await walk.boundingBox())!
  const grip = (await win.getByTestId('grip-linWalk').boundingBox())!
  expect(grip.width).toBeGreaterThanOrEqual(12)
  await win.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await win.mouse.down()
  await win.mouse.move(box.x + box.width * 0.4, grip.y + grip.height / 2, { steps: 5 })
  await win.mouse.up()
  const mark = win.getByTestId('physics-lin').first()
  await expect(mark).toBeVisible()
  const m = (await mark.boundingBox())!
  expect(m.width).toBeGreaterThanOrEqual(24)
  expect(m.height).toBeGreaterThanOrEqual(24)
  await mark.click()
  const problem = (await win.getByTestId('problem-box').boundingBox())!
  const overlaps = problem.x < m.x + m.width && m.x < problem.x + problem.width && problem.y < m.y + m.height && m.y < problem.y + problem.height
  expect(overlaps).toBe(false)
  await win.keyboard.press('Escape')
  await inspect(win, 'lin')
  await win.getByTestId('action-mode-linWalk').selectOption('worked')
  await expect(win.getByTestId('physics-lin')).toHaveCount(0)
})

test('the inspector shows the speed a pace or a turn moves at, in fields as tall as the selects beside them', async () => {
  const { win } = await launch()
  await inspect(win, 'lin')
  await expect(win.getByTestId('action-speed-linTurn')).toHaveAttribute('placeholder', '67')
  await expect(win.getByTestId('action-speed-linSlide')).toHaveAttribute('placeholder', '1')
  await expect(win.getByTestId('action-speed-linWalk')).toHaveAttribute('placeholder', '1.35')
  const field = (await win.getByTestId('action-speed-linTurn').boundingBox())!
  const select = (await win.getByTestId('action-mode-linTurn').boundingBox())!
  expect(field.height).toBeGreaterThanOrEqual(24)
  expect(Math.abs(field.y + field.height / 2 - (select.y + select.height / 2))).toBeLessThanOrEqual(2)
})

test('a path point is picked from a few pixels off its centre', async () => {
  const { win } = await launch()
  await inspect(win, 'lin')
  await win.getByTestId('action-path-linWalk').click()
  await expect(win.getByTestId('path-bar')).toBeVisible()
  const at = await screenOf(win)
  const drawn = async (): Promise<number[][]> => JSON.parse((await win.getByTestId('viewer').getAttribute('data-path'))!) as number[][]
  const before = await drawn()
  const end = at(before.at(-1)!)
  await win.mouse.move(end.x + 9, end.y)
  await win.mouse.down()
  await win.mouse.move(end.x + 9 - 40, end.y - 30, { steps: 5 })
  await win.mouse.up()
  await expect.poll(async () => (await drawn()).at(-1)).not.toEqual(before.at(-1))
  await win.getByTestId('path-bar').getByRole('button').click()
})

test('default speeds are listed slowest first', async () => {
  const { win } = await launch()
  await win.getByTestId('topbar-name').click()
  await win.getByTestId('world-speeds').locator('summary').click()
  const ids = await win
    .getByTestId('world-speeds')
    .locator('input')
    .evaluateAll((inputs) => inputs.map((i) => i.getAttribute('data-testid')))
  expect(ids.indexOf('speed-paces.person.slow')).toBeLessThan(ids.indexOf('speed-paces.person.normal'))
  expect(ids.indexOf('speed-paces.bird.hop')).toBeLessThan(ids.indexOf('speed-paces.bird.cruise'))
  await win.keyboard.press('Escape')
})
