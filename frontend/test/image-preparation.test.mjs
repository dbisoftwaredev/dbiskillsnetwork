import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ASPECT_PRESETS,
  IMAGE_PROFILES,
  IMAGE_QUALITY,
  computeNextScaleDimensions,
} from '../app/platform-admin/image-math.mjs';

test('image optimization profiles enforce CrimFig quality and KB caps', () => {
  assert.equal(IMAGE_QUALITY, 0.97);
  assert.equal(IMAGE_PROFILES.compact.maxBytes, 100_000);
  assert.equal(IMAGE_PROFILES.standard.maxBytes, 250_000);
  assert.equal(IMAGE_PROFILES.larger.maxBytes, 300_000);
  assert.deepEqual(
    ASPECT_PRESETS.map((p) => p.id),
    ['landscape', 'card', 'square', 'original', 'custom'],
  );
});

test('computeNextScaleDimensions scales down gently while preserving aspect ratio', () => {
  const first = computeNextScaleDimensions(1600, 900, 0.95, 160);
  assert.equal(first.canShrink, true);
  assert.equal(first.width, 1520);
  assert.equal(first.height, 855);
  assert.ok(Math.abs(first.width / first.height - 16 / 9) < 0.001);

  const floor = computeNextScaleDimensions(160, 160, 0.95, 160);
  assert.equal(floor.canShrink, false);
});
