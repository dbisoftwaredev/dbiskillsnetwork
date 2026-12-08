import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AdminPageQuery } from '../src/platform-admin/admin-page.dto';

test('admin pagination validates URL parameters and supplies bounded defaults', async () => {
  assert.deepEqual({ ...plainToInstance(AdminPageQuery, {}) }, { offset: 0, limit: 100 });
  const page = plainToInstance(AdminPageQuery, { offset: '25', limit: '26' });
  assert.deepEqual(await validate(page), []);
  assert.deepEqual({ ...page }, { offset: 25, limit: 26 });
  for (const params of [{ offset: '-1' }, { offset: '25.5' }, { limit: '0' }, { limit: '101' }]) {
    assert.equal((await validate(plainToInstance(AdminPageQuery, params))).length, 1);
  }
});
