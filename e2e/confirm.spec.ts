import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication } from '@playwright/test'
import { saveProjectWorker } from '../src/main/chat-log.js'
import { launch, seededProject } from './launch.js'
import { t } from './text.js'

// Stands in for the gateway: one model, and a task that is done at once. Nothing leaves this computer.
const standInGateway = (app: ElectronApplication): Promise<void> =>
  app.evaluate(() => {
    const seen: string[] = []
    ;(globalThis as unknown as { submitted: string[] }).submitted = seen
    globalThis.fetch = async (url, init) => {
      const { pathname } = new URL(String(url))
      if (pathname === '/v1/models') return Response.json([{ id: 'picture-1', name: 'Picture', modality: 'image', pricing: { unit: 'per_image', price: 0.04 } }])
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
