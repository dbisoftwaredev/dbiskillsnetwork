import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { AuditService } from '../src/audit/audit.service';
import { DatabaseService } from '../src/database';
import { ProgramsService } from '../src/programs/programs.service';
import { SponsorshipService } from '../src/sponsorships/sponsorships.service';

function sponsorshipService(db: object, audit: Pick<AuditService, 'record'> = { async record() {} }) {
  return new SponsorshipService(
    { db } as DatabaseService,
    { async ensureSeeded() {} } as ProgramsService,
    audit as AuditService,
  );
}

test('an admin-created sponsorship starts as a pledge with atomic admin attribution', async () => {
  const auditEntries: unknown[] = [];
  const programs = [{ id: 'program-1' }];
  const tx = {
    insert() {
      return {
        values: (values: object) => ({
          returning: async () => [{ id: 'pledge-1', ...values }],
        }),
      };
    },
  };
  const db = {
    select: () => ({ from: () => ({ where: async () => programs }) }),
    transaction: (run: (executor: typeof tx) => unknown) => run(tx),
  };
  const service = sponsorshipService(db, {
    async record(entry, executor) {
      assert.equal(executor, tx);
      auditEntries.push(entry);
    },
  });

  const pledge = await service.create({ adminId: 'admin-1' }, {
    sponsorName: 'Legacy of Traditions', sponsorType: 'ORGANIZATION',
    amountNgn: 10000, programIds: ['program-1', 'program-1'], targetBeneficiaries: 10,
  });
  assert.equal(pledge.status, 'PLEDGED');
  assert.equal(pledge.isShowcase, false);
  assert.equal(pledge.ownerUserId, null);
  assert.deepEqual(pledge.programIds, ['program-1']);
  assert.deepEqual(auditEntries, [{
    actorAdminId: 'admin-1', action: 'SPONSORSHIP_CREATED_BY_ADMIN', targetType: 'SPONSORSHIP',
    targetId: 'pledge-1', metadata: { sponsorName: 'Legacy of Traditions', amountNgn: 10000, programIds: ['program-1'] },
  }]);
});

test('showcase publication requires an admin-created pledge with confirmed payment', async () => {
  const row = { id: 'pledge-1', slug: 'legacy-of-traditions-new', status: 'PLEDGED', confirmedByAdminId: null as string | null, isShowcase: false };
  let creation: Array<{ id: string }> = [];
  const actions: string[] = [];
  const tx = {
    select(fields?: object) {
      return { from: () => ({ where: () => ({
        for: async (mode: string) => { assert.equal(mode, 'update'); return [row]; },
        limit: async () => { assert.ok(fields); return creation; },
      }) }) };
    },
    update: () => ({ set: (data: object) => ({ where: () => ({ returning: async () => [Object.assign(row, data)] }) }) }),
  };
  const service = sponsorshipService({ transaction: (run: (executor: typeof tx) => unknown) => run(tx) }, {
    async record(entry, executor) { assert.equal(executor, tx); actions.push(entry.action); },
  });
  await assert.rejects(service.updateShowcase('admin-1', row.id, true), { status: 409 });
  creation = [{ id: 'creation-1' }];
  await assert.rejects(service.updateShowcase('admin-1', row.id, true), { status: 409 });
  row.status = 'ACTIVE';
  row.confirmedByAdminId = 'admin-2';
  assert.equal((await service.updateShowcase('admin-1', row.id, true)).isShowcase, true);
  assert.equal((await service.updateShowcase('admin-1', row.id, true)).isShowcase, true);
  assert.equal((await service.updateShowcase('admin-1', row.id, false)).isShowcase, false);
  assert.deepEqual(actions, ['SPONSORSHIP_SHOWCASE_PUBLISHED', 'SPONSORSHIP_SHOWCASE_UNPUBLISHED']);
});

test('public showcase filters the legacy seed and excludes private report fields', async () => {
  const row = {
    id: 'pledge-1', slug: 'legacy-of-traditions-new', status: 'ACTIVE',
    isShowcase: true, paymentReference: 'private-reference', ownerUserId: 'owner-1',
  };
  const rows = [
    [row],
    [{ title: 'Digital operations' }],
    Array.from({ length: 10 }, () => ({ status: 'ENROLLED', ageBand: 'custom-private-label' })),
  ];
  const db = {
    select: () => ({ from: () => ({
      where: (predicate: SQL) => {
        const result = rows.shift();
        if (result?.[0] === row) {
          const query = new PgDialect().sqlToQuery(predicate);
          assert.deepEqual(query.params, [true, 'ACTIVE', 'legacy-of-traditions']);
          assert.match(query.sql, /"confirmed_by_admin_id" is not null/);
          return { orderBy: async () => result };
        }
        return Promise.resolve(result);
      },
      innerJoin: () => ({ where: async () => rows.shift() }),
    }) }),
  };
  const { items } = await sponsorshipService(db).getShowcase();
  assert.equal(items.length, 1);
  assert.equal('paymentReference' in items[0], false);
  assert.equal('ownerUserId' in items[0], false);
  assert.deepEqual(items[0].metrics.ageBandBreakdown, {});
  assert.equal(items[0].metrics.enrolledCount, 10);
});
