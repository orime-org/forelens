import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { LANG, t } from './text.js'

test.skip(process.platform === 'win32', 'the stand-ins are shell scripts')

// Agents that say they are signed in while their service turns them down, as with a key that was taken back, until the
// user signs in anew.
const CLAUDE = `#!/bin/sh
case "$1 $2" in
  "auth status") echo '{"loggedIn": true}' ;;
  "auth login") touch "$HOME/signed-in" ;;
  "--help ") ;;
  *) if [ -f "$HOME/signed-in" ]
    then echo '{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"At work now"}}}'
    else echo '{"type":"assistant","error":"authentication_failed","message":{"content":[]}}'; sleep 60
    fi ;;
esac`
const CODEX = `#!/usr/bin/env node
const { existsSync, writeFileSync } = require('node:fs')
const done = process.env.HOME + '/signed-in'
if (process.argv[2] === 'login') return writeFileSync(done, '')
if (process.argv[2] === '--version') return console.log('codex-cli 0.0.0')
const say = (m) => process.stdout.write(JSON.stringify(m) + '\\n')
require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method } = JSON.parse(line)
  if (id === undefined) return
  say({ id, result: method === 'account/read' ? { account: { type: 'apiKey' }, requiresOpenaiAuth: true } : method.startsWith('thread/') ? { thread: { id: 'one' } } : {} })
  if (method !== 'turn/start') return
  const failed = (httpStatusCode) => ({ error: { message: 'Reconnecting... 2/5', codexErrorInfo: { responseStreamDisconnected: { httpStatusCode } } }, willRetry: true })
  if (!existsSync(done)) return say({ method: 'error', params: failed(401) })
  say({ method: 'error', params: failed(null) })
  setTimeout(() => {
    say({ method: 'item/agentMessage/delta', params: { delta: 'At work now' } })
    say({ method: 'turn/completed', params: { turn: { status: 'completed' } } })
  }, 1500)
})`

async function start(programs: Record<string, string>): Promise<{ app: ElectronApplication; win: Page; folder: string }> {
  const userData = mkdtempSync(join(tmpdir(), 'forelens-sign-in-'))
  const [home, bin, folder] = ['home', 'bin', 'film'].map((n) => join(userData, n)) as [string, string, string]
  for (const made of [home, bin, folder]) mkdirSync(made)
  for (const [name, text] of Object.entries(programs)) {
    writeFileSync(join(bin, name), text)
    chmodSync(join(bin, name), 0o755)
  }
  const env = {
    HOME: home,
    USER: 'test',
    TMPDIR: tmpdir(),
    SHELL: '/usr/bin/false',
    FORELENS_AGENT_REGISTRY: 'http://127.0.0.1:9/',
    PATH: [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(':'),
    ...(process.env['DISPLAY'] ? { DISPLAY: process.env['DISPLAY'] } : {}),
  }
  const app = await electron.launch({ args: ['.', `--lang=${LANG}`, `--user-data-dir=${userData}`], env, colorScheme: null })
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] })
  }, folder)
  const win = await app.firstWindow()
  await win.getByTestId('setup-start').click()
  await expect(win.getByTestId('setup-start')).toHaveCount(0)
  await win.getByTestId('home-idea').fill('Rooftop farewell')
  await win.getByTestId('home-create').click()
  return { app, win, folder }
}

test('Create says beneath each field what is missing, and marking the name leaves the dialog open', async () => {
  const { app, win } = await start({ claude: '#!/bin/sh\n[ "$1" = auth ] && echo \'{"loggedIn": false}\'; exit 1' })
  const problem = win.getByTestId('new-project-worker-problem')
  await win.getByTestId('new-project-create').click()
  await expect(win.getByTestId('new-project-dir-hint')).toHaveText(t('newProject.dir.missing'))
  await expect(win.getByTestId('new-project-dir-hint')).toHaveClass(/error/)
  await expect(problem).toHaveText(t('newProject.worker.missing'))
  await win.getByTestId('new-project-dir-pick').click()
  await expect(win.getByTestId('new-project-dir-hint')).toHaveText(t('newProject.dir.hint'))

  // From within the name to beyond the dialog.
  const field = (await win.getByTestId('new-project-name').boundingBox())!
  const panel = (await win.getByTestId('new-project-panel').boundingBox())!
  await win.mouse.move(field.x + field.width / 2, field.y + field.height / 2)
  await win.mouse.down()
  await win.mouse.move(panel.x - 40, field.y + field.height / 2, { steps: 5 })
  await win.mouse.up()
  await expect(win.getByTestId('new-project-panel')).toBeVisible()
  await win.mouse.click(panel.x - 40, field.y)
  await expect(win.getByTestId('new-project-panel')).toHaveCount(0)
  await app.close()
})

for (const [worker, name, account, programs] of [
  ['claude', 'Claude Code', 'Claude', { claude: CLAUDE }],
  ['chatgpt', 'Codex', 'ChatGPT', { codex: CODEX }],
] as const)
  test(`work that ${name} is turned down for asks for a sign-in at once, and goes on after it`, async () => {
    const { app, win } = await start(programs)
    await win.getByTestId('worker-pick').click()
    await win.getByTestId(`worker-${worker}`).click()
    await win.getByTestId('new-project-dir-pick').click()
    await win.getByTestId('new-project-create').click()
    await expect(win.getByTestId('message').filter({ hasText: t('agent.notLoggedInTo', { name, account }) })).toBeVisible({ timeout: 15_000 })
    await expect(win.getByTestId('sign-in')).toHaveText(t('setup.loginTo', { account }))
    await win.getByTestId('sign-in').click()
    if (worker === 'chatgpt') await expect(win.getByTestId('tool-run-line').first()).toHaveText(t('chat.tool.reconnect'))
    await expect(win.getByTestId('message').filter({ hasText: 'At work now' })).toBeVisible()
    await expect(win.getByTestId('sign-in-card')).toHaveCount(0)
    await expect(win.getByTestId('tool-run-line')).toHaveCount(0)
    await app.close()
  })
