import { defineConfig } from './playwright.ts'

export default defineConfig({
  testDir: './app', workers: 1, fullyParallel: false,
  timeout: 120_000, expect: { timeout: 20_000 },
  reporter: 'list', outputDir: '../test-results',
  use: { trace: 'off', screenshot: 'off', video: 'off' },
})
