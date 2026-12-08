import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('..', import.meta.url));
function sources(dir) {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });
}
const files = [...sources('app'), ...sources('components'), ...sources('lib'), 'proxy.ts'];
const read = (file) => readFileSync(join(root, file), 'utf8');

// AGENTS.md §5.4: forms use fetch() against /api/v1/*, never Next.js Server Actions.
test('no Server Actions anywhere in the frontend', () => {
  const banned = [/^\s*['"]use server['"]/m, /\buseActionState\b/, /\buseFormState\b/, /\buseFormStatus\b/, /\bformAction=/, /<form[^>]*\saction=\{/];
  for (const file of files) {
    const source = read(file);
    for (const pattern of banned) assert.equal(pattern.test(source), false, `${file} matches ${pattern}`);
  }
});

// method="post" matters before the page's JavaScript has loaded: a form submitted that early is sent
// by the browser itself, and without it the fields (a password included) would land in the address bar.
test('every form submits through an onSubmit handler and never falls back to a GET', () => {
  for (const file of files.filter((f) => f.endsWith('.tsx'))) {
    for (const tag of read(file).match(/<form\b[^>]*>/g) ?? []) {
      assert.match(tag, /onSubmit=\{/, `${file}: ${tag}`);
      assert.match(tag, /method="post"/, `${file}: ${tag}`);
    }
  }
});

test('browser requests are JSON calls to the real /api/v1 endpoint', () => {
  const client = read('lib/client.ts');
  assert.match(client, /fetch\(`\/api\/v1\$\{path\}`/);
  assert.match(client, /'content-type': 'application\/json'/);
  assert.match(read('proxy.ts'), /matcher: '\/api\/v1\/:path\*'/);
});
