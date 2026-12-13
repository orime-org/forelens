import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Page } from '@playwright/test'

// Switches the window to the measurement page, which drives the same engine code as the app.
export async function openMeasurePage(win: Page): Promise<void> {
  const page = join(process.cwd(), 'out/renderer/measure.html')
  if (!existsSync(page)) throw new Error('out/renderer/measure.html is missing: build with `pnpm build:test` before the end-to-end tests')
  await win.goto(pathToFileURL(page).href)
  await win.waitForFunction(() => 'forelensMeasure' in window)
}
