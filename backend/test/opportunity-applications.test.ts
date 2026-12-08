import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { AuditService } from '../src/audit/audit.service';
import { CategoriesService } from '../src/categories/categories.service';
import { DatabaseService } from '../src/database';
import { OpportunitiesService } from '../src/opportunities/opportunities.service';

test('my applications are owner-scoped and paginate without exposing notes', async () => {
  const items = [{ opportunityId: 'opp-1', status: 'SUBMITTED', appliedAt: new Date() }];
  const db = {
    select: (fields: object) => {
      assert.deepEqual(Object.keys(fields), ['id', 'opportunityId', 'attempt', 'response', 'applicantReply', 'status', 'appliedAt']);
      return { from: () => ({
        where: (predicate: SQL) => {
          const query = new PgDialect().sqlToQuery(predicate);
          assert.match(query.sql, /"user_id" = /);
          assert.deepEqual(query.params, ['signed-in-user']);
          return { orderBy: () => ({
            limit: (limit: number) => {
              assert.equal(limit, 20);
              return { offset: async (offset: number) => { assert.equal(offset, 10); return items; } };
            },
          }) };
        },
      }) };
    },
  };
  const service = new OpportunitiesService({ db } as unknown as DatabaseService, {} as CategoriesService, {} as AuditService);
  assert.deepEqual(await service.listMyApplications('signed-in-user', 10, 20), items);
});
