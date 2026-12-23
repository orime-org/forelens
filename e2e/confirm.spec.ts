import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication } from '@playwright/test'
import { saveProjectWorker, saveRecords } from '../src/main/chat-log.js'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

// Stands in for the gateway: one model, and a task that is done at once. Nothing leaves this computer.
const standInGateway = (app: ElectronApplication): Promise<void> =>
  app.evaluate(() => {
    const seen: string[] = []
    ;(globalThis as unknown as { submitted: string[] }).submitted = seen
    globalThis.fetch = async (url, init) => {
      const { pathname } = new URL(String(url))
      if (pathname === '/v1/models') return Response.json([{ id: 'picture-1', name: 'Picture', modality: 'image', pricing: { unit: 'per_image', price: 0.04 } }, { id: 'video-1', name: 'Video', modality: 'video', pricing: { unit: 'per_second', price: 0.01 } }])
      if (pathname === '/v1/tasks' && init?.method === 'POST') return Response.json({ id: `task-${seen.push(String(init.body))}` })
      if (pathname.startsWith('/v1/tasks/')) return Response.json({ status: 'succeeded', cost: 0.04, outputs: [{ type: 'file', url: 'https://files.test/a.png', content_type: 'image/png' }] })
      if (pathname === '/a.png') return new Response(new Uint8Array([1, 2, 3]))
      throw new Error(`no network in this case: ${String(url)}`)
    }
  })
const submitted = (app: ElectronApplication): Promise<string[]> => app.evaluate(() => (globalThis as unknown as { submitted: string[] }).submitted)

test('a generation confirmed after the agent finished and ForeLens was closed is submitted once, and a refusal reaches the agent', async () => {
  test.setTimeout(90_000)
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const ask = (title: string): unknown => ['generate', { title, model: 'picture-1', input: { prompt: title } }]
  writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([ask('Harbour'), ask('Street')]))

  const first = await launch({ project: root, userData })
  await standInGateway(first.app)
  await first.app.evaluate(({ safeStorage }, file) => process.getBuiltinModule('node:fs').writeFileSync(file, safeStorage.encryptString('test-key')), join(userData, 'gateway-key.bin'))
  await first.win.getByTestId('rail-filming').click()
  await first.win.getByTestId('composer').fill('go')
  await first.win.getByTestId('send').click()
  // The turns the agent has finished.
  const spending = join(root, '.forelens/spending.jsonl')
  const turns = (): number => (existsSync(spending) ? readFileSync(spending, 'utf8').split('\n').filter((line) => line.includes('"kind":"agent"')).length : 0)
  await expect.poll(turns, { timeout: 20_000 }).toBe(1)
  await expect(first.win.getByTestId('ask-card')).toHaveCount(2)
  expect(await submitted(first.app)).toEqual([])
  const log = (): string => readFileSync(join(root, '.forelens/agents', readdirSync(join(root, '.forelens/agents')).find((f) => f.startsWith('filming') && f.endsWith('.jsonl'))!), 'utf8')
  await expect.poll(() => existsSync(join(root, '.forelens/agents')) && log()).toContain('Street')
  await first.app.close()
  rmSync(join(root, 'e2e-calls.json'))

  const { app, win } = await launch({ project: root, userData })
  await standInGateway(app)
  await win.getByTestId('rail-filming').click()
  // The mark stays whatever else is said, until every question is answered, and a click on it leads to the question.
  const mark = win.getByTestId('rail-filming').locator('.rail-asking')
  await expect(mark).toHaveText('?')
  await win.getByTestId('composer').fill(`${'line\n'.repeat(60)}Is it being made?`)
  await win.getByTestId('send').click()
  await expect.poll(turns, { timeout: 20_000 }).toBe(2)
  await expect(mark).toHaveText('?')
  await expect(win.getByTestId('ask-card').first()).not.toBeInViewport()
  await win.getByTestId('rail-filming').click()
  await expect(win.getByTestId('ask-card').first()).toBeInViewport()

  const answer = async (card: number, option: string): Promise<void> => {
    const at = win.getByTestId('ask-card').nth(card)
    await at.getByRole('button', { name: t(option), exact: true }).click()
    await at.getByTestId('ask-send').click()
    await expect(at).toContainText(t('ask.answered'))
  }
  await answer(0, 'gen.confirm.yes')
  await expect(win.getByText(t('agent.backgroundDone', { title: 'Harbour' }))).toBeVisible()
  expect((await submitted(app)).map((body) => JSON.parse(body) as unknown)).toEqual([{ model: 'picture-1', input: { prompt: 'Harbour' } }])
  expect(readdirSync(join(root, 'generated'))).toHaveLength(1)

  await answer(1, 'gen.confirm.no')
  await expect(win.getByText(`→ ${t('gen.confirm.no')}`)).toBeVisible()
  // The agent answered the report of the picture, and then the refusal.
  await expect.poll(turns, { timeout: 20_000 }).toBe(4)
  await expect(mark.filter({ hasText: '?' })).toHaveCount(0)
  expect(await submitted(app)).toHaveLength(1)
  // Both answers are kept with their cards.
  expect(log().split('\n').filter((line) => line.includes('"answers"'))).toHaveLength(2)
  await app.close()
})

test('a video waits for the pictures of its people and places, which the user finds in the asset library and the agent notes as agreed', async () => {
  test.setTimeout(90_000)
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  // A film as its breakdown leaves it: one character with an actor, one place, no pictures.
  const scene = readdirSync(join(root, 'scenes'))[0]!.replace(/\.json$/, '')
  const file = join(root, '.forelens/records.json')
  const missing = (name: string, kind: string): unknown => ({ id: `need-${name}`, kind, owner: null, name, label: `${name}: as written`, url: null, media: 'image', source: 'needed', step: 'awaiting_confirm', trial: false })
  saveRecords(root, {
    scenes: [{ id: scene, title: 'One', summary: '', music: '', light: '', set: { id: 'attic', name: 'Attic' }, lightCues: [] }],
    script: { sections: [{ sceneId: scene, blocks: [{ type: 'character', text: 'Mei' }] }] },
    assets: [missing('Mei', 'reference'), missing('Attic', 'location')],
    agents: [{ id: 'actor-mei', name: 'Mei', avatar: { kind: 'color', value: 'blue' }, template: 'actor', description: '', boundEntityId: 'Mei', addedBy: 'director', skills: [] }],
    tasks: [],
  })
  const { app, win } = await launch({ project: root, userData })
  await standInGateway(app)
  await app.evaluate(({ safeStorage }, file) => process.getBuiltinModule('node:fs').writeFileSync(file, safeStorage.encryptString('test-key')), join(userData, 'gateway-key.bin'))
  const spending = join(root, '.forelens/spending.jsonl')
  const turns = (): number => (existsSync(spending) ? readFileSync(spending, 'utf8').split('\n').filter((line) => line.includes('"kind":"agent"')).length : 0)
  // Has the filming agent make these calls and gives back what each answered.
  const call = async (...calls: [string, unknown][]): Promise<string[]> => {
    writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify(calls))
    const before = turns()
    await win.getByTestId('rail-filming').click()
    await win.getByTestId('composer').fill('go')
    await win.getByTestId('send').click()
    await expect.poll(turns, { timeout: 30_000 }).toBeGreaterThan(before)
    rmSync(join(root, 'e2e-calls.json'))
    return (JSON.parse(readFileSync(join(root, 'e2e-answers.json'), 'utf8')) as { content: { text: string }[] }[]).map((r) => r.content[0]!.text)
  }
  const assets = (): { name?: string; step: string }[] => (existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { assets: { name?: string; step: string }[] }).assets : [])
  const stepOf = (name: string): string[] => assets().flatMap((a) => (a.name === name ? [a.step] : []))
  const video = (input: unknown): [string, unknown] => ['generate', { title: 'Clip', model: 'video-1', input, scenes: [scene], seconds: 4 }]

  const [stills, noPictures, noScenes] = await call(['photograph_set', { scene }], video({ prompt: 'x' }), ['generate', { title: 'Clip', model: 'video-1', input: { prompt: 'x' }, seconds: 4 }])
  expect(stills).toContain('set-1.jpg')
  expect(noPictures).toContain('There is no picture of: Mei, Attic')
  expect(noScenes).toContain('which scenes')
  for (const n of [1, 2]) expect(readFileSync(join(root, `renders/${scene}/set-${n}.jpg`)).length).toBeGreaterThan(5000)

  await call(['generate', { title: 'Mei', model: 'picture-1', input: { prompt: 'Mei' }, shows: 'Mei' }])
  await win.getByTestId('ask-card').getByRole('button', { name: t('gen.confirm.yes'), exact: true }).click()
  await win.getByTestId('ask-card').getByTestId('ask-send').click()
  await expect(win.getByText(t('agent.backgroundDone', { title: 'Mei' }))).toBeVisible()
  await expect.poll(() => stepOf('Mei')).toEqual(['verifying'])
  const [library, unseen] = await call(['library', {}], ['generate', { title: 'Clip', model: 'video-1', input: { prompt: 'x' }, scenes: [scene], not_seen: ['Attic'], seconds: 4 }])
  expect(library).toMatch(/Mei \(character\): as written\n {2}- generated\/.*not agreed/)
  expect(library).toMatch(/Attic \(place\).*\n {2}- no picture yet/)
  expect(unseen).toContain('The user has not agreed yet to the picture of: Mei')

  await win.getByRole('button', { name: t('assets.title'), exact: true }).click()
  const tile = win.getByTestId('asset-drawer').locator('.tile', { hasText: 'Mei' })
  await tile.click()
  await expect(win.getByTestId('image-dialog').locator('img')).toBeVisible()
  await win.keyboard.press('Escape')

  // With its picture agreed and given, the clip is offered to the user.
  const mei = `generated/${readdirSync(join(root, 'generated'))[0]!}`
  await call(['add_to_library', { file: mei, title: 'Mei', agreed: true }])
  await expect.poll(() => stepOf('Mei')).toEqual(['ready'])
  const [without, offered] = await call(['generate', { title: 'Clip', model: 'video-1', input: { prompt: 'x' }, scenes: [scene], not_seen: ['Attic'], seconds: 4 }], ['generate', { title: 'Clip', model: 'video-1', input: { prompt: 'Mei is {{ref:images:1}}', images: [mei] }, scenes: [scene], not_seen: ['Attic'], seconds: 4 }])
  expect(without).toContain(`missing: Mei (${mei})`)
  expect(offered).not.toContain('missing')
  await expect(win.getByTestId('ask-card').last()).toContainText(t('gen.notSeen', { names: 'Attic' }))
  await app.close()
})

test('what the user says to an agent at work reaches it in the same turn, and stopping it leaves nothing unsaid', async () => {
  const root = seededProject()
  const userData = mkdtempSync(join(tmpdir(), 'forelens-'))
  saveProjectWorker(root, 'claude')
  const { app, win } = await launch({ project: root, userData })
  const panel = win.getByTestId('agent-panel')
  const say = async (text: string): Promise<void> => {
    await win.getByTestId('composer').fill(text)
    await win.getByTestId('send').click()
  }
  const replies = panel.getByText('E2E_DIRECTOR_REPLY')
  await win.getByTestId('rail-filming').click()
  await expect(win.getByTestId('stop')).toHaveCount(0)
  // The agent waits for an answer, so its turn goes on until the user gives one or stops it.
  writeFileSync(join(root, 'e2e-calls.json'), JSON.stringify([['ask_user', { questions: [{ header: 'Q', question: 'Which?', multiSelect: false, options: [{ label: 'A' }, { label: 'B' }] }] }]]))
  await say('go')
  const card = win.getByTestId('ask-card')
  await expect(card).toBeVisible({ timeout: 30_000 })
  await say('and make it night')
  await expect(panel.getByTestId('message').last()).toContainText('and make it night')
  await expect(win.getByTestId('queue-tray')).toHaveCount(0)
  await card.getByRole('button', { name: 'A', exact: true }).click()
  await card.getByTestId('ask-send').click()
  await expect(panel.getByTestId('message').last()).toContainText('E2E_DIRECTOR_REPLY')
  await expect(win.getByTestId('stop')).toHaveCount(0)
  await expect(replies).toHaveCount(1)

  await say('again')
  await expect(card).toHaveCount(2)
  await say('rather this')
  rmSync(join(root, 'e2e-calls.json'))
  await win.getByTestId('stop').click()
  await expect(panel).toContainText(t('agent.stopped'))
  // The turn ended before the agent read it, so it gets a turn of its own.
  await expect(replies).toHaveCount(2)
  await expect(win.getByTestId('stop')).toHaveCount(0)
  await app.close()
})
