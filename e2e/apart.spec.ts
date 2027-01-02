import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { saveProjectWorker } from '../src/main/chat-log.js'
import { readingSample } from '../src/shared/samples/reading.js'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

// The white model of the sample stands in for a film the user gives: its cuts are known.
test('a film is taken apart into its shots, and a page shows them', async () => {
  test.setTimeout(120_000)
  const root = seededProject('apart')
  saveProjectWorker(root, 'claude')
  const { app, win } = await launch({ project: root, fresh: true })
  const run = async (calls: unknown[]): Promise<{ content: { text: string }[] }[]> => {
    const before = existsSync(join(root, 'e2e-answers.json')) ? readFileSync(join(root, 'e2e-answers.json'), 'utf8') : ''
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify(calls))
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
    const now = (): string => (existsSync(join(root, 'e2e-answers.json')) ? readFileSync(join(root, 'e2e-answers.json'), 'utf8') : '')
    await expect.poll(() => now() !== before && now() !== '', { timeout: 90_000 }).toBe(true)
    return JSON.parse(now()) as { content: { text: string }[] }[]
  }
  await win.getByTestId('rail-filming').click()
  const recorded = (await run([['record_video', { scene: 'reading', kind: 'white', from: 1 }]]))[0]!.content[0]!.text
  const film = /renders\/\S+\.mp4/.exec(recorded)![0]
  const told = (await run([['take_apart', { file: film }]]))[0]!.content[0]!.text
  const count = Number(/(\d+) shots,/.exec(told)![1])

  expect(count).toBe(readingSample().cut.shots.length)

  const shots = Array.from({ length: count }, (_, i) => ({
    n: i + 1,
    size: 'medium',
    camera: 'still',
    moves: 'people',
    made: 'drawn',
    over: 'nothing',
    shows: `shot ${i + 1}`,
    why: 'why',
  }))
  const [short, made] = await run([
    ['take_apart', { file: film, shots: shots.slice(1), lesson: 'l' }],
    ['take_apart', { file: film, shots, lesson: 'l' }],
  ])
  expect(short!.content[0]!.text).toContain('look at 1 again')
  expect(made!.content[0]!.text).toContain('The page is pages/')
  expect(readdirSync(join(root, 'pages'))).toHaveLength(1)

  // A question asked right after leaves the chat no word about the page: the card has it.
  const question = { question: 'Which style?', header: 'Style', options: [{ label: 'One' }, { label: 'Two' }], multiSelect: false }
  writeFileSync(
    join(root, 'e2e-calls.json'),
    JSON.stringify([
      ['take_apart', { file: film, shots, lesson: 'l2' }],
      ['ask_user', { questions: [question] }],
    ]),
  )
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  const card = win.getByTestId('ask-card')
  await expect(card).toBeVisible({ timeout: 60_000 })
  await card.locator('.agree-files .file-chip').click()
  await expect(win.getByTestId('file-dialog')).toBeVisible()
  await win.keyboard.press('Escape')
  await card.getByRole('button', { name: 'One' }).click()
  await expect(card).toBeHidden()

  // From a film the user gave, opened.
  mkdirSync(join(root, 'assets/originals'), { recursive: true })
  copyFileSync(join(root, film), join(root, 'assets/originals/chase.mp4'))
  await run([
    ['say', '[chase](assets/originals/chase.mp4)'],
    ['check_scene', { scene: 'reading' }],
  ])
  await win.getByRole('link', { name: 'chase' }).click()
  await win.getByTestId('shoot-like').click()
  await expect(win.getByTestId('file-dialog')).toBeHidden()
  await expect(win.getByText(t('apart.like.ask', { name: 'chase', path: 'assets/originals/chase.mp4' }))).toBeVisible()
  await app.close()
})
