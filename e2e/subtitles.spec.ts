import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { saveProjectWorker } from '../src/main/chat-log.js'
import { launch, seededProject } from './launch.js'

// The sample scene with words for its one line.
function spokenProject(name: string): string {
  const root = seededProject(name)
  const file = join(root, 'scenes', 'reading', 'scene.json')
  const scene = JSON.parse(readFileSync(file, 'utf8')) as { sounds: { id: string; text?: string; speaker?: string }[] }
  Object.assign(
    scene.sounds.find((s) => s.id === 'lin-line')!,
    { text: '再来一次。', speaker: '林' },
  )
  writeFileSync(file, JSON.stringify(scene))
  return root
}

test('subtitles are there by themselves, can be moved and translated, and come with an export as asked', async () => {
  test.setTimeout(180_000)
  const root = spokenProject('subtitles')
  const { win } = await launch({ project: root })
  const first = win.locator('.subtitle-block').first()
  await expect(first).toBeVisible()
  const from = (await first.boundingBox())!

  // Dragged to a later place, it stays there, and is put back to the voice in its box.
  await win.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await win.mouse.down()
  await win.mouse.move(from.x + from.width / 2 + 40, from.y + from.height / 2, { steps: 4 })
  await win.mouse.up()
  await expect.poll(async () => Math.round((await first.boundingBox())!.x - from.x)).toBeGreaterThan(35)
  await first.click()
  await win.getByTestId('subtitle-follow').click()
  await expect.poll(async () => Math.round((await first.boundingBox())!.x - from.x)).toBe(0)

  // A second language stands below the first, over the picture as well.
  await first.click()
  await win.getByTestId('subtitle-second').fill('One more time')
  await win.getByTestId('subtitle-save').click()
  await win.getByTestId('timeline-lanes').click({ position: { x: from.x + 6 - (await win.getByTestId('timeline-lanes').boundingBox())!.x, y: 5 } })
  await expect(win.getByTestId('subtitles-over')).toHaveAttribute('data-words', /\nOne more time$/)
  await win.getByTestId('toggle-subtitles').click()
  await expect(win.getByTestId('subtitles-over')).toHaveCount(0)

  await win.getByTestId('scene-film').click()
  await win.getByTestId('film-export').click()
  await win.getByTestId('film-export-place').selectOption('under')
  await win.getByTestId('film-export-subtitles').selectOption('file')
  await expect(win.getByTestId('film-export-languages')).toHaveValue('both')
  await win.getByTestId('film-export-mp4').click()
  await expect(win.getByTestId('film-export-result')).toBeVisible({ timeout: 120_000 })
  const files = readdirSync(join(root, 'exports'))
  const film = files.find((f) => f.endsWith('.mp4'))!
  expect(files).toContain(film.replace('.mp4', '.srt'))
  expect(readFileSync(join(root, 'exports', film.replace('.mp4', '.srt')), 'utf8')).toMatch(/^1\n00:00:\d\d,\d{3} --> 00:00:\d\d,\d{3}\n.+\nOne more time\n/)
  const size = execFileSync('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v',
    '-show_entries',
    'stream=width,height',
    '-of',
    'csv=p=0',
    join(root, 'exports', film),
  ])
  const [width, height] = size.toString().trim().split(',').map(Number) as [number, number]
  expect(height / width).toBeCloseTo((9 / 16) * 2, 2)

  // The same film for an editing program: a folder with every file its project names.
  await win.getByTestId('film-export-editor').selectOption('premiere')
  await win.getByTestId('film-export-edit').click()
  await expect(win.getByTestId('film-export-result')).toContainText('.xml', { timeout: 120_000 })
  const edit = join(
    root,
    'exports',
    readdirSync(join(root, 'exports')).find((f) => f.includes('-premiere-'))!,
  )
  const xml = readFileSync(
    join(
      edit,
      readdirSync(edit).find((f) => f.endsWith('.xml'))!,
    ),
    'utf8',
  )
  const named = [...xml.matchAll(/<pathurl>([^<]+)</g)].map((m) => decodeURIComponent(m[1]!).split('/').at(-1)!)
  expect(named.length).toBeGreaterThan(1)
  for (const name of named) expect(readdirSync(edit)).toContain(name)
  expect(readdirSync(edit).some((f) => f.endsWith('.srt'))).toBe(true)
  // The pictures carry no sound: every file on the audio tracks is a sound file.
  const sounds = xml.slice(xml.lastIndexOf('</video>'))
  expect(sounds).toContain('<clipitem')
  expect(sounds).not.toMatch(/\.mp4/)
})

test('the crew reads what the user wrote and writes a second language, which is seen at once and kept', async () => {
  const root = spokenProject('translated')
  saveProjectWorker(root, 'claude')
  const calls = [
    ['subtitles', {}],
    ['subtitles', { lines: [{ scene: 'reading', line: 'nobody', parts: [{ text: 'x' }] }] }],
    ['subtitles', { lines: [{ scene: 'reading', line: 'lin-line', parts: [{ text: '再来一次。', second: 'One more time.' }] }] }],
  ]
  writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify(calls))
  const { win } = await launch({ project: root })
  const records = (): string => readFileSync(join(root, '.forelens', 'records.json'), 'utf8')
  await win.locator('.subtitle-block').click()
  await win.getByTestId('subtitle-second').fill('Again')
  await win.getByTestId('subtitle-save').click()
  await expect.poll(() => existsSync(join(root, '.forelens', 'records.json')) && records()).toContain('Again')
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  await expect(win.locator('.subtitle-block')).toHaveText('再来一次。 / One more time.', { timeout: 30_000 })
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json'))).toBe(true)
  const answers = readFileSync(join(root, 'e2e-answers.json'), 'utf8')
  expect(answers).toContain('lin-line, 林')
  expect(answers).toContain('Again')
  expect(answers).toContain('has no line nobody. Its lines: lin-line')
  await expect.poll(records).toContain('One more time.')
})
