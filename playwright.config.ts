import { defineConfig } from '@playwright/test';
import path from 'node:path';
import os from 'node:os';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  expect: { timeout: 6_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:4180',
    browserName: 'chromium',
    channel: process.env.PW_CHANNEL || 'chrome',
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'node scripts/serve.mjs',
    env: {
      ...process.env,
      PORT: '4180',
      ENABLE_TEST_FIXTURES: '1',
      READER_PROFILE_DIR: path.join(os.tmpdir(), 'work-life-app-reader-e2e'),
    },
    url: 'http://127.0.0.1:4180',
    reuseExistingServer: true,
    timeout: 30_000,
  },
});
