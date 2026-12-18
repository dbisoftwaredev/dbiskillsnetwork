import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { drizzle } from 'drizzle-orm/node-postgres';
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
  assert.match(pledge.invoiceNumber ?? '', /^DBI-INV-\d{4}-[A-F0-9]{32}$/);
  assert.deepEqual(pledge.programIds, ['program-1']);
  assert.deepEqual(auditEntries, [{
    actorAdminId: 'admin-1', action: 'SPONSORSHIP_CREATED_BY_ADMIN', targetType: 'SPONSORSHIP',
    targetId: pledge.id, metadata: { sponsorName: 'Legacy of Traditions', amountNgn: 10000, programIds: ['program-1'] },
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

test('personal sponsor and admin can read a pledge invoice without candidate data', async () => {
  const row = {
    id: 'pledge-1', ownerUserId: 'owner-1', organizationId: null, sponsorName: 'Test Sponsor',
    status: 'PLEDGED', amountNgn: 2000, invoiceNumber: 'DBI-INV-2026-TEST',
    receiptNumber: null, createdAt: new Date('2026-12-10T00:00:00Z'), notes: 'internal',
  };
  const service = sponsorshipService({
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [row] }) }) }),
  });
  const invoice = await service.getInvoice('owner-1', row.id);
  assert.equal(invoice.documentType, 'INVOICE');
  assert.equal(invoice.invoiceNumber, row.invoiceNumber);
  assert.equal('notes' in invoice, false);
  assert.equal((await service.getInvoice({ adminId: 'admin-1' }, row.id)).documentType, 'INVOICE');
  await assert.rejects(service.getInvoice('other-sponsor', row.id), { status: 403 });
  await assert.rejects(service.listCandidates('owner-1', row.id), { status: 403 });
});

test('organization invoice access requires current billing membership, even for the original recorder', async () => {
  const row = {
    id: 'pledge-1', ownerUserId: 'recorder', organizationId: 'org-1', status: 'PLEDGED',
    amountNgn: 2000, invoiceNumber: 'DBI-INV-2026-TEST', createdAt: new Date(),
  };
  let membership = [{ id: 'org-1' }];
  const service = sponsorshipService({
    select: (fields?: object) => ({ from: () => ({ where: (predicate: SQL) => ({ limit: async () => {
      if (!fields) return [row];
      const query = new PgDialect().sqlToQuery(predicate);
      assert.deepEqual(query.params, ['recorder', 'OWNER', 'ADMIN', 'org-1']);
      return membership;
    } }) }) }),
  });
  assert.equal((await service.getInvoice('recorder', row.id)).invoiceNumber, row.invoiceNumber);
  membership = [];
  await assert.rejects(service.getInvoice('recorder', row.id), { status: 403 });
});

test('confirmation issues one stable receipt and audits once across retries', async () => {
  const row = {
    id: '12345678-1234-1234-1234-123456789abc', status: 'PLEDGED', isShowcase: false,
    paymentReference: null, invoiceNumber: 'DBI-INV-2026-TEST', receiptNumber: null, notes: null,
  };
  let audits = 0;
  const tx = {
    select: () => ({ from: () => ({ where: () => ({ for: async (mode: string) => {
      assert.equal(mode, 'update');
      return [row];
    }, limit: async () => [row] }) }) }),
    update: () => ({ set: (data: object) => ({ where: () => ({ returning: async () => [Object.assign(row, data)] }) }) }),
  };
  const service = sponsorshipService({
    ...tx,
    transaction: (run: (executor: typeof tx) => unknown) => run(tx),
  }, { async record() { audits++; } });
  const first = await service.confirmPayment('admin-1', row.id, { paymentReference: 'bank-1' });
  assert.match(first.receiptNumber ?? '', /^DBI-RCT-\d{4}-12345678123412341234123456789ABC$/);
  const retry = await service.confirmPayment('admin-1', row.id, { paymentReference: 'bank-1' });
  assert.equal(first.receiptNumber, retry.receiptNumber);
  assert.equal(audits, 1);
  await assert.rejects(service.confirmPayment('admin-1', row.id, { paymentReference: 'bank-2' }), { status: 409 });
  assert.equal((await service.getInvoice({ adminId: 'admin-1' }, row.id)).documentType, 'RECEIPT');
});

test('my sponsorships limits personal ownership to unlinked pledges and organization billing to permitted roles', async () => {
  const builder = drizzle.mock();
  const service = sponsorshipService({
    select: (fields: { id: typeof import('../src/schema').organizationMembers.organizationId }) => {
      if (Object.keys(fields).length === 1) return builder.select(fields);
      return { from: () => ({ where: (predicate: SQL) => ({
        orderBy: async () => {
          const query = new PgDialect().sqlToQuery(predicate);
          assert.match(query.sql, /"organization_id" is null and "sponsorships"\."owner_user_id"/);
          assert.match(query.sql, /select "organization_id" from "organization_members"/);
          assert.deepEqual(query.params, ['partner-1', 'partner-1', 'OWNER', 'ADMIN']);
          return [];
        },
      }) }) };
    },
  });
  assert.deepEqual(await service.listMine('partner-1'), []);
});

test('super admin updates sponsorship details, programs, and records an audit event', async () => {
  const row = {
    id: '9c7be14b-be80-4ff0-9f48-84c2745bb3b1',
    slug: 'old-sponsor',
    sponsorName: 'Old Sponsor',
    sponsorType: 'ORGANIZATION',
    status: 'PLEDGED' as const,
    amountNgn: 500000,
    targetState: null as string | null,
    targetLga: null as string | null,
    targetLocationLabel: null as string | null,
    targetBeneficiaries: 25,
    ageRangeLabel: null as string | null,
    programCount: 1,
    sponsorVisibilityEnabled: true,
    isShowcase: false,
    paymentReference: null as string | null,
    invoiceNumber: 'DBI-INV-2026-OLD',
    receiptNumber: null as string | null,
    confirmedByAdminId: null as string | null,
    confirmedAt: null as Date | null,
    notes: null as string | null,
  };
  const progId = '11111111-1111-4111-8111-111111111111';
  const audits: Array<{ action?: string; actorAdminId?: string }> = [];
  let deletedPrograms = false;
  let insertedPrograms: unknown[] = [];

  const selectQueue: unknown[] = [
    [{ id: progId }], // foundPrograms check
    [{ id: progId, slug: 'fiber-optics', title: 'Fibre Optics' }], // buildImpactSummary -> linkedPrograms
    [], // buildImpactSummary -> enrollments
  ];

  const tx = {
    update: () => ({
      set: (data: object) => ({
        where: () => ({ returning: async () => [Object.assign(row, data)] }),
      }),
    }),
    delete: () => ({ where: async () => { deletedPrograms = true; } }),
    insert: () => ({ values: async (vals: unknown[]) => { insertedPrograms = vals; } }),
  };

  let selectCall = 0;
  const db = {
    select: () => ({
      from: () => ({
        where: () => {
          selectCall += 1;
          if (selectCall <= 2) return { limit: async () => [row] }; // getSponsorshipOrThrow
          return Promise.resolve(selectQueue.shift());
        },
        innerJoin: () => ({ where: async () => selectQueue.shift() }),
      }),
    }),
    transaction: (run: (executor: typeof tx) => unknown) => run(tx),
  };

  const service = sponsorshipService(db, {
    async record(entry: { action?: string; actorAdminId?: string }) {
      audits.push(entry);
    },
  });

  await assert.rejects(service.updateBySuperAdmin('super-1', row.id, {}), { status: 400 });

  const updated = await service.updateBySuperAdmin('super-1', row.id, {
    sponsorName: 'Updated Sponsor Title',
    amountNgn: 2500000,
    targetBeneficiaries: 100,
    status: 'ACTIVE',
    notes: 'Corrected by Super Admin',
    programIds: [progId],
  });

  assert.equal(updated.sponsorName, 'Updated Sponsor Title');
  assert.equal(updated.amountNgn, 2500000);
  assert.equal(updated.targetBeneficiaries, 100);
  assert.equal(updated.status, 'ACTIVE');
  assert.equal(updated.notes, 'Corrected by Super Admin');
  assert.equal(deletedPrograms, true);
  assert.deepEqual(insertedPrograms, [{ sponsorshipId: row.id, programId: progId }]);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].action, 'SPONSORSHIP_UPDATED_BY_SUPER_ADMIN');
  assert.equal(audits[0].actorAdminId, 'super-1');
});
