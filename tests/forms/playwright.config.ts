import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Every form flow, in a real browser, against the production build and tests/forms/mock-api.mjs.
// The mock listens where the frontend expects the API (127.0.0.1:3001), so stop a local backend first.
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const root = resolve(__dirname, '../..');

export default defineConfig({
  testDir: '.',
  testMatch: 'forms.spec.ts',
  outputDir: resolve(root, 'test-results/forms'),
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:3900', channel: 'chromium', trace: 'retain-on-failure' },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: 'node tests/forms/mock-api.mjs', cwd: root, url: 'http://127.0.0.1:3001/api/v1/health', reuseExistingServer: false },
    { command: `${npm} run build -w frontend && ${npm} run start -w frontend -- -p 3900`, cwd: root, url: 'http://localhost:3900/auth/login', reuseExistingServer: false, timeout: 240_000 },
  ],
});
