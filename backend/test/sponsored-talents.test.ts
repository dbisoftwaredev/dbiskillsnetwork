import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuditService } from '../src/audit/audit.service';
import { DatabaseService } from '../src/database';
import { ProgramsService } from '../src/programs/programs.service';
import { SponsorshipService } from '../src/sponsorships/sponsorships.service';

function makeSponsorshipService(db: object, audits: Array<Record<string, unknown>>) {
  return new SponsorshipService(
    { db } as unknown as DatabaseService,
    { async ensureSeeded() {} } as unknown as ProgramsService,
    { async record(entry: Record<string, unknown>) { audits.push(entry); } } as unknown as AuditService,
  );
}

test('bulkAddCandidates links new users, attaches self-enrollments, skips already sponsored, and audits', async () => {
  const sponsorshipId = '11111111-1111-4111-8111-111111111111';
  const cohortId = '22222222-2222-4222-8222-222222222222';
  const programId = '33333333-3333-4333-8333-333333333333';
  const userNew = '44444444-4444-4444-8444-444444444444';
  const userSelf = '55555555-5555-4555-8555-555555555555';
  const userTaken = '66666666-6666-4666-8666-666666666666';

  const selectResults: unknown[] = [
    [{ id: sponsorshipId }], // getSponsorshipOrThrow
    [{ id: cohortId, programId }], // programCohorts
    [{ id: 'sp-prog-1' }], // sponsorshipPrograms
    [{ id: userNew }, { id: userSelf }, { id: userTaken }], // users
    [
      {
        id: 'enroll-self',
        userId: userSelf,
        sponsorshipId: null,
        notes: null,
        enrolledAt: new Date('2026-12-01T00:00:00Z'),
      },
      {
        id: 'enroll-taken',
        userId: userTaken,
        sponsorshipId: 'other-sponsorship',
        notes: null,
        enrolledAt: new Date('2026-12-01T00:00:00Z'),
      },
    ],
  ];

  const audits: Array<Record<string, unknown>> = [];
  let updatedSelf = false;
  let insertedNew = false;

  const db = {
    select: () => ({
      from: () => ({
        where: () => {
          const next = selectResults.shift() ?? [];
          return {
            limit: async () => next,
            then: Promise.resolve(next).then.bind(Promise.resolve(next)),
          };
        },
      }),
    }),
    update: () => ({
      set: (vals: Record<string, unknown>) => ({
        where: async () => {
          assert.equal(vals.sponsorshipId, sponsorshipId);
          assert.match(String(vals.notes ?? ''), /review for external refund/);
          updatedSelf = true;
        },
      }),
    }),
    insert: () => ({
      values: () => ({
        returning: async () => {
          insertedNew = true;
          return [{ id: 'enroll-new' }];
        },
      }),
    }),
  };

  const service = makeSponsorshipService(db, audits);
  const res = await service.bulkAddCandidates('admin-1', sponsorshipId, {
    cohortId,
    userIds: [userNew, userSelf, userTaken],
    ageBand: '18-24',
    notes: 'Batch 1',
  });

  assert.equal(res.linkedCount, 1);
  assert.equal(res.attachedExistingCount, 1);
  assert.equal(res.skippedCount, 1);
  assert.equal(updatedSelf, true);
  assert.equal(insertedNew, true);
  assert.equal(audits[0]?.action, 'SPONSORSHIP_CANDIDATES_BULK_LINKED');
});

test('updateCandidate updates notes, ageBand, and status and audits', async () => {
  const sponsorshipId = '11111111-1111-4111-8111-111111111111';
  const enrollmentId = '77777777-7777-4777-8777-777777777777';
  const existing = {
    id: enrollmentId,
    userId: 'user-1',
    cohortId: 'cohort-1',
    sponsorshipId,
    status: 'ENROLLED' as const,
    ageBand: '18-24',
    notes: null as string | null,
    completedAt: null as Date | null,
  };
  let callCount = 0;
  const audits: Array<Record<string, unknown>> = [];

  const db = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            callCount += 1;
            return callCount === 1 ? [{ id: sponsorshipId }] : [existing];
          },
        }),
      }),
    }),
    update: () => ({
      set: (vals: object) => ({
        where: () => ({ returning: async () => [Object.assign({}, existing, vals)] }),
      }),
    }),
  };

  const service = makeSponsorshipService(db, audits);
  const updated = await service.updateCandidate({ adminId: 'admin-1' }, sponsorshipId, enrollmentId, {
    status: 'IN_PROGRESS',
    ageBand: '25-34',
    notes: 'Started training',
  });

  assert.equal(updated.status, 'IN_PROGRESS');
  assert.equal(updated.ageBand, '25-34');
  assert.equal(updated.notes, 'Started training');
  assert.equal(audits[0]?.action, 'SPONSORED_CANDIDATE_UPDATED');
});

test('unlinkCandidate detaches sponsorshipId or removes enrollment and audits', async () => {
  const sponsorshipId = '11111111-1111-4111-8111-111111111111';
  const enrollmentId = '77777777-7777-4777-8777-777777777777';

  // Case 1: Detach sponsorshipId only
  {
    let callCount = 0;
    let detached = false;
    const audits: Array<Record<string, unknown>> = [];
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              callCount += 1;
              return callCount === 1 ? [{ id: sponsorshipId }] : [{ id: enrollmentId, userId: 'user-1' }];
            },
          }),
        }),
      }),
      update: () => ({
        set: (vals: Record<string, unknown>) => ({
          where: async () => {
            assert.equal(vals.sponsorshipId, null);
            detached = true;
          },
        }),
      }),
    };
    const service = makeSponsorshipService(db, audits);
    const res = await service.unlinkCandidate('admin-1', sponsorshipId, enrollmentId, false);
    assert.deepEqual(res, { unlinked: true, removedEnrollment: false, enrollmentId });
    assert.equal(detached, true);
    assert.equal(audits[0]?.action, 'SPONSORSHIP_CANDIDATE_UNLINKED');
  }

  // Case 2: Remove enrollment row completely
  {
    let callCount = 0;
    let deleted = false;
    const audits: Array<Record<string, unknown>> = [];
    const db = {
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => {
              callCount += 1;
              return callCount === 1 ? [{ id: sponsorshipId }] : [{ id: enrollmentId, userId: 'user-1' }];
            },
          }),
        }),
      }),
      delete: () => ({ where: async () => { deleted = true; } }),
    };
    const service = makeSponsorshipService(db, audits);
    const res = await service.unlinkCandidate('admin-1', sponsorshipId, enrollmentId, true);
    assert.deepEqual(res, { unlinked: true, removedEnrollment: true, enrollmentId });
    assert.equal(deleted, true);
    assert.equal(audits[0]?.action, 'SPONSORSHIP_CANDIDATE_UNLINKED');
  }
});
