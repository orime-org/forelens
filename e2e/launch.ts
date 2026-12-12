import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test'

export const REPORT_DIR = 'test-results/spikes'

// Starts the built app with its own user data folder. Pass `ready: false` when the main screen is not expected.
export async function launch(options: { userData?: string; lang?: string; ready?: boolean } = {}): Promise<{ app: ElectronApplication; win: Page; userData: string }> {
  const userData = options.userData ?? mkdtempSync(join(tmpdir(), 'forelens-'))
  const app = await electron.launch({ args: ['.', `--lang=${options.lang ?? 'en-US'}`, `--user-data-dir=${userData}`], colorScheme: null })
  const win = await app.firstWindow()
  if (options.ready !== false) await expect(win.getByTestId('viewer')).toBeVisible()
  return { app, win, userData }
}

export function report(name: string, data: unknown): void {
  mkdirSync(REPORT_DIR, { recursive: true })
  writeFileSync(join(REPORT_DIR, name), JSON.stringify(data, null, 2))
  console.log(`${name}: ${JSON.stringify(data)}`)
}
