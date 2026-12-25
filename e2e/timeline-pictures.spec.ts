import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { saveRecords } from '../src/main/chat-log.js'
import { readingSample } from '../src/shared/samples/reading.js'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

test('every shot on the timeline shows the pictures it begins and ends on', async () => {
  const { win } = await launch({ project: seededProject() })
  const { shots } = readingSample().cut
  const ends = win.getByTestId('shot-ends')
  await expect(ends).toHaveCount(shots.length)
  for (let i = 0; i < shots.length; i++) await expect(ends.nth(i).locator('img')).toHaveCount(2)
  const pictures = await ends.locator('img').evaluateAll((all) => all.map((img) => (img as HTMLImageElement).src))
  // One shot ends on another picture than the next begins on.
  expect(new Set(pictures.slice(1, 3)).size).toBe(2)
  await win.screenshot({ path: test.info().outputPath('timeline.png') })
})

test('on the finished film every shot shows pictures of the film, and those of the preview on the preview', async () => {
  const root = seededProject()
  const scene = readdirSync(join(root, 'scenes'))[0]!.replace(/\.json$/, '')
  mkdirSync(join(root, 'renders', scene), { recursive: true })
  copyFileSync('src/renderer/src/sample/media/reading-v2.mp4', join(root, 'renders', scene, 'real-1.mp4'))
  saveRecords(root, {
    scenes: [{ id: scene, title: 'One', summary: '', music: '', light: '', set: null, lightCues: [] }],
    script: { sections: [] },
    assets: [],
    agents: [],
    tasks: [],
    generations: [{ id: 'g1', target: { kind: 'scene', sceneId: scene }, version: 1, status: 'ready', mode: 'delivery', costUsd: 0, videoUrl: `forelens-file://project/renders/${scene}/real-1.mp4` }],
  })
  const { win } = await launch({ project: root })
  const first = win.getByTestId('shot-ends').first().locator('img').first()
  await expect(first).toBeVisible()
  const preview = await first.getAttribute('src')
  await win.getByTestId('look-final').click()
  // Until the film is read there is nothing, never the preview's.
  await expect(first).toHaveAttribute('src', /^data:/)
  expect(await first.getAttribute('src')).not.toBe(preview)
  await win.screenshot({ path: test.info().outputPath('final.png') })
  await win.getByTestId('look-preview').click()
  await expect(first).toHaveAttribute('src', preview!)
})

test('a note on a block is about the moment that was clicked, and who it goes to is apart from the files it names', async () => {
  const { win } = await launch({ project: seededProject() })
  const lanes = (await win.getByTestId('timeline-lanes').boundingBox())!
  const shot = win.locator('.timeline-block.track-camera').nth(1)
  const b = (await shot.boundingBox())!
  const x = b.x + b.width * 0.6
  await win.mouse.click(x, b.y + 10)
  const head = async (): Promise<number> => (await win.locator('.playhead').boundingBox())!.x
  // Within a frame of the click.
  const frame = lanes.width / readingSample().scene.lengthFrames
  expect(Math.abs((await head()) - x)).toBeLessThan(frame + 2)
  const seconds = (Math.round((x - lanes.x) / frame) / readingSample().fps).toFixed(1)
  const box = win.getByTestId('annotation-box')
  await expect(box.locator('.task-quote')).toContainText(t('annotation.moment', { seconds }))

  await box.locator('input[type=file]').setInputFiles({ name: '1111.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') })
  await win.getByTestId('annotation-text').pressSequentially('Like @11')
  await win.keyboard.press('Enter')
  await win.getByTestId('annotation-to-filming').click()
  await expect(win.getByTestId('annotation-text')).toHaveValue('Like @1111.png ')
  await expect(win.getByTestId('annotation-to-filming')).toHaveClass(/on/)
  await win.screenshot({ path: test.info().outputPath('note.png') })
  await win.getByTestId('annotation-send').click()

  await expect(win.locator('.agent-name')).toHaveText(t('template.filming'))
  const mark = win.locator('[data-testid^="mark-"]')
  await expect(mark).toBeInViewport({ ratio: 1 })
  const m = (await mark.boundingBox())!
  expect(Math.abs(m.x + m.width / 2 - x)).toBeLessThan(frame + 2)
  await win.screenshot({ path: test.info().outputPath('mark.png') })
})
