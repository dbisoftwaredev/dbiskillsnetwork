import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BRAND_NAME as apiBrand } from '../src/brand';
import { BRAND_NAME as webBrand } from '../../frontend/lib/brand';

test('the frontend and API use the same product name', () => {
  assert.equal(webBrand, apiBrand);
});
