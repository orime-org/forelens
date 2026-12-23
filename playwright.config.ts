import { defineConfig } from '@playwright/test'

// Playwright empties its output folder at the start of every run; the spike reports live beside it in test-results/spikes.
export default defineConfig({ testDir: 'e2e', timeout: 60_000, workers: 1, retries: process.env['CI'] ? 1 : 0, outputDir: 'test-results/playwright' })
