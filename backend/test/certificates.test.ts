import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuditService } from '../src/audit/audit.service';
import { DatabaseService } from '../src/database';
import { PassportService } from '../src/passport/passport.service';
import { StorageService } from '../src/storage/storage.service';

function makePassportService(db: object, audits: Array<Record<string, unknown>>) {
  return new PassportService(
    { db } as unknown as DatabaseService,
    { async record(entry: Record<string, unknown>) { audits.push(entry); } } as unknown as AuditService,
    {} as StorageService,
  );
}

test('issueCertificates issues DBI certificates with course title, location, and dates, skipping duplicates', async () => {
  const user1 = '11111111-1111-4111-8111-111111111111';
  const user2 = '22222222-2222-4222-8222-222222222222';
  const cohortId = '33333333-3333-4333-8333-333333333333';

  const selectResults: unknown[] = [
    [{ userId: user1 }, { userId: user2 }], // enrolled cohort learners
    [{ userId: user2 }], // user2 already has certificate for this title/date
  ];
  const insertedRows: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];

  const tx = {
    insert: () => ({
      values: (vals: Record<string, unknown>) => {
        insertedRows.push(vals);
        return { returning: async () => [{ id: 'cert-1' }] };
      },
    }),
  };

  const db = {
    select: () => ({
      from: () => ({
        where: async () => selectResults.shift() ?? [],
      }),
    }),
    transaction: (run: (executor: typeof tx) => unknown) => run(tx),
  };

  const service = makePassportService(db, audits);
  const res = await service.issueCertificates('admin-1', {
    title: 'DIGITAL ENTREPRENEURSHIP & FINANCIAL TECHNOLOGY',
    locationLabel: 'Oboghoro, Delta State',
    dateRangeLabel: '4 – 8 January 2027',
    issueDate: '2027-01-08',
    cohortId,
  });

  assert.equal(res.issuedCount, 1);
  assert.equal(res.skippedCount, 1);
  assert.equal(insertedRows.length, 1);
  assert.equal(insertedRows[0].userId, user1);
  assert.equal(insertedRows[0].title, 'DIGITAL ENTREPRENEURSHIP & FINANCIAL TECHNOLOGY');
  assert.equal(insertedRows[0].locationLabel, 'Oboghoro, Delta State');
  assert.equal(insertedRows[0].dateRangeLabel, '4 – 8 January 2027');
  assert.equal(insertedRows[0].rplStatus, 'APPROVED');
  assert.equal(insertedRows[0].publicVisible, true);
  assert.match(String(insertedRows[0].certificateNumber), /^DBI-CERT-2027-[A-F0-9]{6}$/);
  assert.equal(audits[0]?.action, 'CERTIFICATES_ISSUED_BY_ADMIN');
});

test('revokeIssuedCertificate marks certificate REVOKED and hides it from public profile', async () => {
  const certId = '44444444-4444-4444-8444-444444444444';
  const audits: Array<Record<string, unknown>> = [];
  let updatedFields: Record<string, unknown> = {};

  const db = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [{ id: certId, certificateNumber: 'DBI-CERT-2027-ABC123', userId: 'user-1' }],
        }),
      }),
    }),
    update: () => ({
      set: (vals: Record<string, unknown>) => ({
        where: async () => { updatedFields = vals; },
      }),
    }),
  };

  const service = makePassportService(db, audits);
  const res = await service.revokeIssuedCertificate('admin-1', certId);
  assert.deepEqual(res, { revoked: true, id: certId });
  assert.equal(updatedFields.rplStatus, 'REVOKED');
  assert.equal(updatedFields.publicVisible, false);
  assert.equal(audits[0]?.action, 'CERTIFICATE_REVOKED_BY_ADMIN');
});
