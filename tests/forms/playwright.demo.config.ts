import { resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// The local demo (`next dev`, no backend): any email and password signs in and forms are answered in memory.
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const root = resolve(__dirname, '../..');

export default defineConfig({
  testDir: '.',
  testMatch: 'demo.spec.ts',
  outputDir: resolve(root, 'test-results/forms-demo'),
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:3902', channel: 'chromium', trace: 'retain-on-failure' },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    { command: `${npm} run dev -w frontend -- -p 3902`, cwd: root, url: 'http://localhost:3902/auth/login', reuseExistingServer: false, timeout: 120_000 },
  ],
});
