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
  projects: [
    {
      name: 'desktop-chrome',
      testIgnore: /(08-mobile-interactive-workflows|10-mobile-radar-and-risk)\.spec\.ts/,
      use: {
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'mobile-chrome',
      testMatch: /(08-mobile-interactive-workflows|10-mobile-radar-and-risk)\.spec\.ts/,
      use: {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1',
      },
    },
  ],
});
