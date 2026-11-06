import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser', workers: 1, fullyParallel: false,
  timeout: 60_000, expect: { timeout: 15_000 },
  reporter: 'list', outputDir: './test-results',
  use: { baseURL: 'http://127.0.0.1:3106', headless: true, trace: 'off', screenshot: 'off', video: 'off' },
  webServer: [
    { command: 'node ../../scripts/with-env.mjs web vite preview --host 127.0.0.1 --port 3106 --strictPort', url: 'http://127.0.0.1:3106', timeout: 90_000, reuseExistingServer: false,
      env: { API_PROXY_TARGET: 'http://127.0.0.1:3107', WEB_API_URL: '/api' } },
  ],
});
