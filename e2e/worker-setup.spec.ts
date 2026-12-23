import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'
import { LANG, t } from './text.js'

// The makers' installers and sign-in pages are stood in for by scripts, in a home folder of the test's own.
test.skip(process.platform === 'win32', 'the stand-ins are shell scripts')

test('Install and Sign in on a membership card make it usable, and the included agent offers its models', async () => {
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
  script(join(bin, 'curl'), `[ -f "$HOME/tried" ] || { touch "$HOME/tried"; echo "curl: (28) timed out" >&2; exit 28; }\necho 'sleep 1; mkdir -p "$HOME/.local/bin"; cp "${join(userData, 'claude')}" "$HOME/.local/bin/claude"; chmod +x "$HOME/.local/bin/claude"'`)
  // SHELL fails, so the app keeps this PATH.
  const env = { HOME: home, USER: 'test', TMPDIR: tmpdir(), SHELL: '/usr/bin/false', PATH: `${bin}:/usr/bin:/bin`, ...(process.env['DISPLAY'] ? { DISPLAY: process.env['DISPLAY'] } : {}) }
  const app = await electron.launch({ args: ['.', `--lang=${LANG}`, `--user-data-dir=${userData}`], env, colorScheme: null })
  const win = await app.firstWindow()
  const state = win.getByTestId('worker-state-claude')
  await expect(state).toHaveText(t('setup.state.notInstalled.claude'))
  await expect(win.getByTestId('worker-claude')).toBeDisabled()
  await win.getByTestId('worker-install-claude').click()
  await expect(win.getByTestId('worker-error-claude')).toContainText('timed out')
  await win.getByTestId('worker-install-claude').click()
  await expect(state).toHaveText(t('setup.state.busy.install'))
  await expect(win.getByTestId('worker-error-claude')).toHaveCount(0)
  await expect(state).toHaveText(t('setup.state.notLoggedIn.claude'))
  await win.getByTestId('worker-login-claude').click()
  await expect(state).toHaveText(t('setup.state.busy.login'))
  await expect(state).toHaveText(t('setup.state.ready'))
  await win.getByTestId('worker-claude').click()
  await expect(win.getByTestId('agent-model')).toHaveCount(0)
  await win.getByTestId('worker-apiKey').click()
  await expect(win.getByTestId('agent-model')).toBeVisible()
  expect(existsSync(join(home, 'signed-in'))).toBe(true)
  await app.close()
})
