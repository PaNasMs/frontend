import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.mjs',
  globalSetup: './tests/e2e/login.mjs',
  globalTeardown: './tests/e2e/logout.mjs',
  workers: 1,
  retries: 0,
  timeout: 30000,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.PANASMS_E2E_URL,
    storageState: 'test-results/.auth/local-user.json',
    launchOptions: { executablePath: process.env.CHROME_PATH || undefined },
    trace: 'off',
    screenshot: 'only-on-failure',
  },
})
