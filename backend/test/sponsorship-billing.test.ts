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
    confirmedAt: null as Date | null,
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

test('organization pledges are refused unless the actor is an owner or admin', async () => {
  const programs = [{ id: '11111111-1111-4111-8111-111111111111' }];
  const service = sponsorshipService({
    select: () => ({
      from: () => ({
        where: (predicate: SQL) => Object.assign(Promise.resolve(programs), {
          limit: async () => {
            const query = new PgDialect().sqlToQuery(predicate);
            if (query.params.includes('OWNER')) return [];
            if (query.params.includes('legacy-of-traditions')) return [{ id: 'showcase' }];
            return [{ id: 'org-1' }];
          },
        }),
      }),
    }),
  });
  await assert.rejects(service.create('recruiter-1', {
    sponsorName: 'Verified Co',
    sponsorType: 'ORGANIZATION',
    organizationId: '11111111-1111-4111-8111-111111111112',
    amountNgn: 5000,
    programIds: [programs[0].id],
    targetBeneficiaries: 2,
  }), { status: 403 });
});
