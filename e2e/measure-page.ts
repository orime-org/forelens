import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Page } from '@playwright/test'

// Switches the window to the measurement page, which drives the same engine code as the app.
export async function openMeasurePage(win: Page): Promise<void> {
  await win.goto(pathToFileURL(join(process.cwd(), 'out/renderer/measure.html')).href)
  await win.waitForFunction(() => 'forelensMeasure' in window)
}
