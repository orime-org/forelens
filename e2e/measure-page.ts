import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Page } from '@playwright/test'

// The measurement page and the audio tap exist only in the test build.
export function requireTestBuild(file: string): string {
  const path = join(process.cwd(), 'out/renderer', file)
  if (!existsSync(path)) throw new Error(`out/renderer/${file} is missing: build with \`pnpm build:test\` before the end-to-end tests`)
  return path
}

// Switches the window to the measurement page, which drives the same engine code as the app.
export async function openMeasurePage(win: Page): Promise<void> {
  await win.goto(pathToFileURL(requireTestBuild('measure.html')).href)
  await win.waitForFunction(() => 'forelensMeasure' in window)
}
