import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import { saveProjectWorker } from '../src/main/chat-log.js'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

const TOY = JSON.stringify({
  mcpServers: { Toy: { command: process.execPath, args: [resolve(import.meta.dirname, 'fixtures/outside-tool.mjs')], env: { TOY_KEY: 'abc' } } },
})
const DRAW = ['use_outside_tool', { name: 'Toy', function: 'draw_cube', arguments: { size: 2 } }]

test('an outside tool is added once, asked about at its first use and used by the crew', async () => {
  const root = seededProject('outside')
  saveProjectWorker(root, 'claude')
  const { app, win, userData } = await launch({ project: root, fresh: true })
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  const tools = win.getByTestId('outside-tools')
  await tools.getByTestId('outside-paste').fill('{"mcpServers": {')
  await tools.getByTestId('outside-add').click()
  await expect(tools).toContainText(t('outside.unreadable'))
  await tools.getByTestId('outside-paste').fill(TOY)
  await tools.getByTestId('outside-add').click()
  await expect(tools.getByTestId('outside-state')).toHaveText(t('outside.works', { n: 2 }))
  await win.getByTestId('settings-cancel').click()

  // What nobody but the user made with an outside tool is no clip of the film.
  const place = ['place_real_video', { scene: 'reading', clips: ['outside/a.mp4'] }]
  writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([['outside_tools', {}], DRAW, DRAW, place]))
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  const card = win.getByTestId('ask-card')
  await expect(card).toContainText(t('outside.ask', { name: 'Toy', does: 'draw_cube' }))
  await expect(card).toContainText('"size": 2')
  await card.getByRole('button', { name: t('outside.always') }).click()
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 30_000 }).toBe(true)
  const answers = readFileSync(join(root, 'e2e-answers.json'), 'utf8')
  expect(answers).toContain('size 2, key abc')
  expect(answers).toContain('was made by an outside tool')
  expect(readdirSync(join(root, 'outside'))).toHaveLength(2)

  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  await tools.getByTestId('outside-ask-again').click()
  await expect(tools.getByTestId('outside-ask-again')).toBeHidden()
  await tools.getByTestId('outside-remove').click()
  await expect(tools.getByTestId('outside-tool')).toHaveCount(0)
  await win.getByTestId('settings-cancel').click()

  // Other software allowed for good is listed, and asked about again once the user says so.
  await expect(win.getByTestId('software')).toHaveCount(0)
  const settings = join(userData, 'settings.json')
  const allowed = { software: [{ id: 'org.example.editor', name: 'Editor' }] }
  writeFileSync(settings, JSON.stringify({ ...JSON.parse(readFileSync(settings, 'utf8')), ...allowed }))
  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  await expect(win.getByTestId('software')).toContainText('Editor')
  await win.getByTestId('software-ask-again').click()
  await expect(win.getByTestId('software')).toHaveCount(0)
  expect(JSON.parse(readFileSync(settings, 'utf8')).software).toEqual([])
  await app.close()
})

test('files outside the project are used once the user allows it', async () => {
  const root = seededProject('files')
  saveProjectWorker(root, 'claude')
  const desk = realpathSync.native(mkdtempSync(join(tmpdir(), 'forelens-desk-_*a*_`b`-')))
  writeFileSync(join(desk, 'face.txt'), 'a face')
  const { app, win } = await launch({ project: root, fresh: true })
  const why = 'For the titles'
  const calls = [
    ['take_outside_files', { paths: [desk], why }],
    ['take_outside_files', { paths: [join(desk, 'face.txt')], why }],
    ['put_outside_files', { files: ['project.json'], folder: desk, why }],
  ]
  writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify(calls))
  await win.getByTestId('rail-filming').click()
  await win.getByTestId('composer').fill('go')
  await win.getByTestId('send').click()
  const card = win.getByTestId('ask-card')
  await expect(card).toContainText(desk)
  await expect(card).toContainText(why)
  await card.screenshot({ path: 'test-results/files-card.png' })
  await card.getByRole('button', { name: t('outside.always') }).click()
  await expect(card).toContainText('project.json')
  await expect(card.getByRole('button', { name: t('outside.always') })).toHaveCount(0)
  await card.getByRole('button', { name: t('agent.permission.no') }).click()
  await expect.poll(() => existsSync(join(root, 'e2e-answers.json')), { timeout: 30_000 }).toBe(true)
  const answers = readFileSync(join(root, 'e2e-answers.json'), 'utf8')
  expect(answers).toContain('face.txt is now assets/originals/face-')
  expect(answers).toContain('The user does not allow it.')
  expect(readdirSync(desk)).toEqual(['face.txt'])

  await win.getByTestId('app-menu').click()
  await win.getByTestId('menu-settings').click()
  await expect(win.getByTestId('files')).toContainText(desk)
  await win.getByTestId('files').screenshot({ path: 'test-results/files-settings.png' })
  await win.getByTestId('files-ask-again').click()
  await expect(win.getByTestId('files')).toHaveCount(0)
  await app.close()
})
