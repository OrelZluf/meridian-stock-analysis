import { defineConfig } from '@playwright/test';

const useSystemChrome =
  process.env.PLAYWRIGHT_USE_CHROME !== '0' && process.platform === 'linux';

export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:3000',
    ...(useSystemChrome ? { channel: 'chrome' } : {}),
    headless: true,
    trace: 'retain-on-failure',
  },
});
