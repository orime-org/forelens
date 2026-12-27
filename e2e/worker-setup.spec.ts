import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'
import { LANG, t } from './text.js'

// The makers' installers and sign-in pages are stood in for by scripts, in a home folder of the test's own.
test.skip(process.platform === 'win32', 'the stand-ins are shell scripts')

test('Install and Sign in in the Claude Code row make it usable and choose it', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'forelens-setup-'))
  const home = join(userData, 'home')
  const bin = join(userData, 'bin')
  mkdirSync(home)
  mkdirSync(bin)
  const script = (path: string, text: string): void => {
    writeFileSync(path, `#!/bin/sh\n${text}\n`)
    chmodSync(path, 0o755)
  }
  // The first download breaks off; the second gives an installer that puts `claude` in ~/.local/bin.
  const claude = `case "$*" in "auth status") [ -f "$HOME/signed-in" ] && echo '{"loggedIn": true}' || { echo '{"loggedIn": false}'; exit 1; };; "auth login") sleep 1; touch "$HOME/signed-in";; esac`
  writeFileSync(join(userData, 'claude'), `#!/bin/sh\n${claude}\n`)
  script(
    join(bin, 'curl'),
    `[ -f "$HOME/tried" ] || { touch "$HOME/tried"; echo "curl: (28) timed out" >&2; exit 28; }\necho 'sleep 1; mkdir -p "$HOME/.local/bin"; cp "${join(userData, 'claude')}" "$HOME/.local/bin/claude"; chmod +x "$HOME/.local/bin/claude"'`,
  )
  // SHELL fails, so the app keeps this PATH.
  const env = {
    HOME: home,
    USER: 'test',
    TMPDIR: tmpdir(),
    SHELL: '/usr/bin/false',
    PATH: `${bin}:/usr/bin:/bin`,
    ...(process.env['DISPLAY'] ? { DISPLAY: process.env['DISPLAY'] } : {}),
  }
  const app = await electron.launch({ args: ['.', `--lang=${LANG}`, `--user-data-dir=${userData}`], env, colorScheme: null })
  const win = await app.firstWindow()
  const state = win.getByTestId('worker-state-claude')
  await win.getByTestId('setup-start').click()
  await expect(win.getByTestId('setup-start')).toHaveCount(0)
  await win.getByTestId('home-idea').fill('Rooftop farewell')
  await win.getByTestId('home-create').click()
  await win.getByTestId('worker-pick').click()
  await expect(state).toHaveText(t('setup.state.notInstalled'))
  await expect(win.getByTestId('worker-claude')).toHaveCount(0)
  await win.getByTestId('worker-install-claude').click()
  await expect(win.getByTestId('worker-error-claude')).toContainText('timed out')
  await win.getByTestId('worker-install-claude').click()
  await expect(state).toHaveText(t('setup.state.busy.install'))
  await expect(win.getByTestId('worker-error-claude')).toHaveCount(0)
  await expect(state).toHaveText(t('setup.state.notLoggedIn'))
  await win.getByTestId('worker-login-claude').click()
  await expect(state).toHaveText(t('setup.state.busy.login'))
  await expect(win.getByTestId('worker-claude')).toHaveText(t('setup.using'))
  await expect(state).toHaveCount(0)
  await expect(win.getByTestId('worker-pick')).toContainText('Claude Code')
  expect(existsSync(join(home, 'signed-in'))).toBe(true)
  await app.close()
})

test('an agent of the registry found on this computer signs in, takes the model picked for it and works with our tools', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'forelens-acp-'))
  const home = join(userData, 'home')
  mkdirSync(home)
  const agent = (id: string, name: string): object => ({
    id,
    name,
    version: '1.0.0',
    description: name,
    license: 'MIT',
    distribution: { npx: { package: id } },
  })
  const registry = createServer((_, res) => res.end(JSON.stringify({ agents: [agent('stand-in', 'Stand-in'), agent('elsewhere', 'Elsewhere')] })))
  await new Promise<void>((ready) => registry.listen(0, '127.0.0.1', ready))
  const env = {
    HOME: home,
    USER: 'test',
    TMPDIR: tmpdir(),
    SHELL: '/usr/bin/false',
    FORELENS_AGENT_REGISTRY: `http://127.0.0.1:${(registry.address() as AddressInfo).port}/`,
    PATH: [join(import.meta.dirname, 'fixtures', 'acp-bin'), dirname(process.execPath), '/usr/bin', '/bin'].join(':'),
    ...(process.env['DISPLAY'] ? { DISPLAY: process.env['DISPLAY'] } : {}),
  }
  const app = await electron.launch({ args: ['.', `--lang=${LANG}`, `--user-data-dir=${userData}`], env, colorScheme: null })
  const win = await app.firstWindow()
  const state = win.getByTestId('worker-state-stand-in')
  await win.getByTestId('setup-start').click()
  await expect(win.getByTestId('setup-start')).toHaveCount(0)
  await win.getByTestId('home-idea').fill('Rooftop farewell')
  await win.getByTestId('home-create').click()
  await expect(state).toHaveText(t('setup.state.notLoggedIn'))
  await win.getByTestId('worker-pick').click()
  await expect(win.getByTestId('worker-state-elsewhere')).toHaveText(t('setup.state.notInstalled'))
  await expect(win.getByTestId('worker-install-elsewhere')).toBeVisible()
  await win.getByTestId('worker-search').fill('stand')
  await expect(win.getByTestId('worker-state-elsewhere')).toHaveCount(0)
  await win.getByTestId('worker-login-stand-in').click()
  await expect(win.getByTestId('worker-stand-in')).toHaveText(t('setup.using'))
  await win.getByTestId('worker-stand-in').click()
  await expect(win.getByTestId('worker-list')).toBeHidden()
  await win.getByTestId('worker-model-stand-in').selectOption('large')
  // A gateway key is not needed until something is generated.
  mkdirSync(join(userData, 'film'))
  await app.evaluate(
    ({ dialog }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
    },
    join(userData, 'film'),
  )
  await win.getByTestId('new-project-dir-pick').click()
  // The name is the folder's until the user types another.
  await expect(win.getByTestId('new-project-name')).toHaveValue('film')
  await win.getByTestId('new-project-name').fill('The Letter')
  await win.getByTestId('new-project-create').click()
  // Running a command is the user's to allow.
  await expect(win.getByTestId('ask-detail')).toContainText('make it so')
  await win.getByTestId('ask-card').getByText(t('agent.permission.once')).click()
  await expect(win.getByTestId('message').filter({ hasText: 'leave=yes model=large' })).toContainText('web_search')
  // The project shows its folder, which only opens, and its own agent.
  await app.evaluate(({ shell }) => {
    shell.openPath = async (path) => ((globalThis as { openedPath?: string }).openedPath = path) && ''
  })
  await expect(win.getByTestId('topbar-name')).toHaveText('The Letter')
  await win.getByTestId('topbar-name').click()
  await win.getByTestId('project-name').fill('The Unsigned Letter')
  await win.getByTestId('project-settings-save').click()
  await expect(win.getByTestId('topbar-name')).toHaveText('The Unsigned Letter')
  expect(JSON.parse(readFileSync(join(userData, 'film/.forelens/project.json'), 'utf8'))).toMatchObject({
    name: 'The Unsigned Letter',
    worker: expect.any(String),
  })
  await win.getByTestId('topbar-name').click()
  await expect(win.getByTestId('project-dir')).toHaveText(join(userData, 'film'))
  await expect(win.getByTestId('worker-pick')).toContainText('Stand-in')
  // What the call used is on record: the totals here, each record in a dialog of its own, which closes alone.
  await expect(win.getByTestId('spending-call-totals')).toContainText('18,000')
  await win.getByTestId('spending-open').click()
  await expect(win.getByTestId('spending-calls').locator('tbody tr')).toHaveCount(1)
  await expect(win.getByTestId('spending-calls').locator('tbody tr')).toContainText('18,000')
  await expect(win.getByTestId('spending-calls').locator('tbody tr')).toContainText('12,000')
  await win.keyboard.press('Escape')
  await expect(win.getByTestId('spending-details')).toHaveCount(0)
  await expect(win.getByTestId('project-settings')).toBeVisible()
  await win.getByTestId('project-dir-open').click()
  await expect.poll(() => app.evaluate(() => (globalThis as { openedPath?: string }).openedPath)).toBe(join(userData, 'film'))
  await app.close()
  registry.close()
})
