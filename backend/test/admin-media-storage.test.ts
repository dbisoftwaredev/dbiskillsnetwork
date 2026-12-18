import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StorageService, validatePublicMediaPath } from '../src/storage/storage.service';

test('validatePublicMediaPath accepts valid folders/extensions and blocks traversal', () => {
  assert.equal(validatePublicMediaPath('courses', 'abc-123.webp'), 'public/courses/abc-123.webp');
  assert.equal(validatePublicMediaPath('sponsorships', 'banner-1.jpg'), 'public/sponsorships/banner-1.jpg');

  assert.throws(() => validatePublicMediaPath('invalid', 'abc-123.webp'), /Invalid media folder/);
  assert.throws(() => validatePublicMediaPath('courses', '../secret.webp'), /Invalid media filename/);
  assert.throws(() => validatePublicMediaPath('courses', 'script.svg'), /Invalid media filename/);
});

test('presignAdminMedia enforces 300 KB cap and supported MIME types', async () => {
  const service = new StorageService();
  await assert.rejects(
    service.presignAdminMedia({ folder: 'courses', contentType: 'image/webp', sizeBytes: 300_001 }),
    /300000 bytes/,
  );
  await assert.rejects(
    service.presignAdminMedia({ folder: 'courses', contentType: 'image/webp', sizeBytes: 0 }),
    /300000 bytes/,
  );
  await assert.rejects(
    service.presignAdminMedia({
      folder: 'courses',
      contentType: 'image/svg+xml' as 'image/webp',
      sizeBytes: 12_000,
    }),
    /Unsupported image MIME type/,
  );
});
