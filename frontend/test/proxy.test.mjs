import assert from 'node:assert/strict';
import { test } from 'node:test';
import config from '../next.config.mjs';

test('browser API requests stay on the frontend origin', async () => {
  const rule = (await config.rewrites()).find(({ source }) => source === '/api/:path*');
  assert.deepEqual(rule, {
    source: '/api/:path*',
    destination: 'http://127.0.0.1:3001/api/:path*',
  });
});

test('platform admin pages and prefixed assets proxy to the console process', async () => {
  const rules = (await config.rewrites()).filter(({ source }) => source.startsWith('/platform-admin'));
  assert.deepEqual(rules, [
    { source: '/platform-admin', destination: 'http://127.0.0.1:3002/platform-admin' },
    { source: '/platform-admin/:path*', destination: 'http://127.0.0.1:3002/platform-admin/:path*' },
  ]);
  assert.deepEqual(await config.redirects(), [
    { source: '/admin/verifications', destination: '/platform-admin/verifications', permanent: false },
  ]);
});
