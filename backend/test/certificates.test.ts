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

test('updateCertificateStatus blocks DBI_ADMIN from setting ISSUED and requires reason for CANCELLED', async () => {
  const service = makePassportService({}, []);
  await assert.rejects(
    () =>
      service.updateCertificateStatus('admin-1', 'DBI_ADMIN', {
        ids: ['44444444-4444-4444-8444-444444444444'],
        status: 'ISSUED',
      }),
    /Super Admin/,
  );

  await assert.rejects(
    () =>
      service.updateCertificateStatus('admin-1', 'SUPER_ADMIN', {
        ids: ['44444444-4444-4444-8444-444444444444'],
        status: 'CANCELLED',
        reason: ' ',
      }),
    /reason/i,
  );
});

test('updateCertificateStatus lets SUPER_ADMIN issue PENDING certs, skips already ISSUED, and emails only newly issued', async () => {
  const pendingId = '55555555-5555-4555-8555-555555555555';
  const issuedId = '66666666-6666-4666-8666-666666666666';
  const audits: Array<Record<string, unknown>> = [];
  const emailsSent: Array<{ to: string; name: string; course: string }> = [];
  const updatedIds: string[] = [];

  const tx = {
    select: () => ({
      from: () => ({
        innerJoin: () => ({
          leftJoin: () => ({
            leftJoin: () => ({
              where: async () => [
                {
                  id: pendingId,
                  certificateStatus: 'PENDING',
                  recipientName: 'Timi Paul',
                  title: 'DIGITAL ENTREPRENEURSHIP & FINANCIAL TECHNOLOGY',
                  email: 'timipaul1@yopmail.com',
                  displayName: 'Timi Paul',
                  templateCourseTitle: 'DIGITAL ENTREPRENEURSHIP & FINANCIAL TECHNOLOGY',
                },
                {
                  id: issuedId,
                  certificateStatus: 'ISSUED',
                  recipientName: 'Already Issued',
                  title: 'DIGITAL ENTREPRENEURSHIP & FINANCIAL TECHNOLOGY',
                  email: 'already@yopmail.com',
                  displayName: 'Already Issued',
                  templateCourseTitle: 'DIGITAL ENTREPRENEURSHIP & FINANCIAL TECHNOLOGY',
                },
              ],
            }),
          }),
        }),
      }),
    }),
    update: () => ({
      set: () => ({
        where: async () => {
          updatedIds.push('updated');
        },
      }),
    }),
  };

  const db = {
    transaction: async <T>(fn: (txArg: unknown) => Promise<T>) => fn(tx),
  };

  const emailStub = {
    sendCertificateIssuedEmail: async (to: string, name: string, course: string) => {
      emailsSent.push({ to, name, course });
    },
  };

  const service = new PassportService(
    { db } as unknown as DatabaseService,
    { record: async (entry: Record<string, unknown>) => { audits.push(entry); } } as unknown as AuditService,
    {} as unknown as StorageService,
    emailStub as never,
  );

  const res = await service.updateCertificateStatus('super-1', 'SUPER_ADMIN', {
    ids: [pendingId, issuedId],
    status: 'ISSUED',
    emailTalents: true,
  });

  assert.deepEqual(res, { updatedCount: 1, skippedCount: 1, emailedCount: 1 });
  assert.equal(updatedIds.length, 1);
  assert.equal(emailsSent.length, 1);
  assert.equal(emailsSent[0]?.to, 'timipaul1@yopmail.com');
  assert.equal(audits[0]?.action, 'CERTIFICATE_ISSUED');
});

test('updateAdminCertificate blocks DBI_ADMIN from editing ISSUED certificates', async () => {
  const certId = '77777777-7777-4777-8777-777777777777';
  const db = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [{ id: certId, certificateStatus: 'ISSUED', certificateNumber: 'DBI-CERT-2027-ABC123' }],
        }),
      }),
    }),
  };
  const service = makePassportService(db, []);
  await assert.rejects(
    () => service.updateAdminCertificate('admin-1', 'DBI_ADMIN', certId, { recipientName: 'New Name' }),
    /Super Admin/,
  );
});
