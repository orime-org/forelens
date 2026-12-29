import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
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
    generations: [
      {
        id: 'g1',
        target: { kind: 'scene', sceneId: scene },
        version: 1,
        status: 'ready',
        mode: 'delivery',
        costUsd: 0,
        videoUrl: `forelens-file://project/renders/${scene}/real-1.mp4`,
      },
    ],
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
  // The row of notes is there before the first note, and a click in it starts one on that moment.
  await expect(win.getByTestId('marks-add')).toHaveText(t('timeline.addNote'))
  await win.screenshot({ path: test.info().outputPath('empty-row.png') })
  await win.getByTestId('marks-add').click()
  await expect(win.getByTestId('annotation-text')).toBeVisible()
  await win.keyboard.press('Escape')
  await expect(win.getByTestId('annotation-text')).toHaveCount(0)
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

  await box.locator('input[type=file]').setInputFiles({
    name: '1111.png',
    mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'),
  })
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

test('a character in the library shows look, voice and what they do and feel in each shot, as the shots paper does', async () => {
  const root = seededProject()
  const scene = readdirSync(join(root, 'scenes'))[0]!.replace(/\.json$/, '')
  mkdirSync(join(root, 'generated'), { recursive: true })
  copyFileSync('src/renderer/src/sample/media/ref-lin.png', join(root, 'generated', 'mei.png'))
  copyFileSync('src/renderer/src/sample/media/steps.wav', join(root, 'generated', 'mei.wav'))
  const file = { kind: 'reference', owner: null, name: 'Mei', source: 'generated', step: 'ready', trial: false }
  saveRecords(root, {
    scenes: [
      {
        id: scene,
        title: 'Letter',
        summary: 'She waits.\n1. Wide: the room\n2. Hand: the cloth',
        acting: [{ shot: 2, name: 'Mei', does: 'folds the cloth, slower', feels: 'has understood, does not look up' }],
        music: '',
        light: '',
        set: null,
        lightCues: [],
      },
    ],
    script: { sections: [] },
    assets: [
      { ...file, id: 'look', label: 'Mei', media: 'image', url: 'forelens-file://project/generated/mei.png' },
      { ...file, id: 'voice', label: 'voice of Mei', media: 'audio', url: 'forelens-file://project/generated/mei.wav' },
    ],
    agents: [
      {
        id: 'a1',
        name: 'Mei',
        avatar: { kind: 'color', value: 'blue' },
        template: 'actor',
        description: 'Mei',
        boundEntityId: 'Mei',
        addedBy: 'director',
        skills: [],
      },
    ],
    tasks: [],
    generations: [],
  })
  const { win } = await launch({ project: root })
  await win.getByTestId('open-assets').click()
  await win.getByTestId('assets-characters').locator('.library-card').click()
  await win.getByTestId('file-acting-open').click()
  const acting = win.getByTestId('file-acting').getByTestId('acting')
  await expect(acting).toBeVisible()
  await expect(acting).toContainText('folds the cloth, slower')
  await expect(acting).toContainText('has understood, does not look up')
  await win.keyboard.press('Escape')
  await win.getByTestId('character-open').click()
  const character = win.getByTestId('character')
  await expect(character.locator('audio')).toBeVisible()
  await expect(character.locator('audio')).toHaveAttribute('src', /mei\.wav/)
  await expect.poll(() => character.locator('audio').evaluate((el) => (el as HTMLAudioElement).duration)).toBeGreaterThan(0)
  await win.screenshot({ path: test.info().outputPath('character.png') })
  await win.keyboard.press('Escape')
  await win.getByTestId('dialog-x').click()
  await win.getByTestId('tab-output').click()
  await win.getByTestId('paper-shots').click()
  await expect(win.locator('.paper-page li').nth(1).getByTestId('acting')).toContainText('Mei folds the cloth, slower')
  await expect(win.locator('.paper-page li').nth(0).getByTestId('acting')).toHaveCount(0)
  await win.screenshot({ path: test.info().outputPath('shots.png') })
})

test('a scene shorter than the one before it opens from the end of that one', async () => {
  const root = seededProject()
  const long = JSON.parse(readFileSync(join(root, 'scenes/reading/scene.json'), 'utf8')) as { editVersions: { shots: unknown[] }[] }
  mkdirSync(join(root, 'scenes/short'))
  writeFileSync(
    join(root, 'scenes/short/scene.json'),
    JSON.stringify({
      ...long,
      id: 'short',
      lengthFrames: 48,
      tracks: {},
      sounds: [],
      editVersions: [{ ...long.editVersions[0]!, shots: long.editVersions[0]!.shots.slice(0, 1) }],
    }),
  )
  const listed = (id: string): object => ({ id, title: id, summary: '', music: '', light: '', set: null, lightCues: [] })
  saveRecords(root, { scenes: [listed('reading'), listed('short')], script: { sections: [] }, assets: [], agents: [], tasks: [] })
  const { win, errors } = await launch({ project: root })
  await win.getByTestId('scene-reading').click()
  const lanes = (await win.getByTestId('timeline-lanes').boundingBox())!
  await win.mouse.click(lanes.x + lanes.width - 4, lanes.y + 6)
  await expect.poll(async () => (await win.locator('.playhead').boundingBox())!.x).toBeGreaterThan(lanes.x + lanes.width / 2)
  await win.getByTestId('scene-short').click()
  await expect(win.getByTestId('viewer')).toBeVisible()
  await expect.poll(async () => (await win.locator('.playhead').boundingBox())!.x).toBeLessThan(lanes.x + 8)
  expect(errors.filter((e) => e.includes('outside the scene'))).toEqual([])
})

test('the whole film is exported as one file: the finished video of a scene, and the preview of one that has none', async () => {
  const root = seededProject()
  const first = readdirSync(join(root, 'scenes'))[0]!
  cpSync(join(root, 'scenes', first), join(root, 'scenes', 'second'), { recursive: true })
  const file = join(root, 'scenes', 'second', 'scene.json')
  writeFileSync(file, readFileSync(file, 'utf8').replace(`"id": "${first}"`, '"id": "second"'))
  mkdirSync(join(root, 'renders', first), { recursive: true })
  copyFileSync('src/renderer/src/sample/media/reading-v2.mp4', join(root, 'renders', first, 'real-1.mp4'))
  const scene = { summary: '', music: '', light: '', set: null, lightCues: [] }
  saveRecords(root, {
    scenes: [
      { ...scene, id: first, title: 'One' },
      { ...scene, id: 'second', title: 'Two' },
    ],
    script: { sections: [] },
    assets: [],
    agents: [],
    tasks: [],
    generations: [
      {
        id: 'g1',
        target: { kind: 'scene', sceneId: first },
        version: 1,
        status: 'ready',
        mode: 'delivery',
        costUsd: 0,
        videoUrl: `forelens-file://project/renders/${first}/real-1.mp4`,
      },
    ],
  })
  const { win } = await launch({ project: root })
  await win.getByTestId('scene-film').click()
  await win.locator('button[data-testid=film-export]').click()
  await expect(win.locator('.export-table')).toContainText(t('filmExport.previewStandIn'))
  await win.getByTestId('film-export-mp4').click()
  await expect(win.getByTestId('film-export-result')).toContainText(t('export.done', { file: '' }).trim(), { timeout: 60_000 })
  await win.screenshot({ path: test.info().outputPath('export.png') })
  const [film] = readdirSync(join(root, 'exports'))
  const seconds = (path: string): number =>
    Number(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=duration', '-of', 'csv=p=0', path], { encoding: 'utf8' }))
  const { lengthFrames } = readingSample().scene
  expect(seconds(join(root, 'exports', film!))).toBeCloseTo(seconds(join(root, 'renders', first, 'real-1.mp4')) + lengthFrames / 24, 1)
})
