import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AuditService } from '../src/audit/audit.service';
import { CategoriesService } from '../src/categories/categories.service';
import { DatabaseService } from '../src/database';
import { ProgramsService } from '../src/programs/programs.service';

function makeProgramsService(db: object, audits: Array<Record<string, unknown>>) {
  return new ProgramsService(
    { db } as unknown as DatabaseService,
    {} as CategoriesService,
    { async record(entry: Record<string, unknown>) { audits.push(entry); } } as unknown as AuditService,
  );
}

test('updateProgram updates fields, replaces categories, and audits PROGRAM_UPDATED', async () => {
  const progId = '11111111-1111-4111-8111-111111111111';
  const catId = '22222222-2222-4222-8222-222222222222';
  const existing = {
    id: progId,
    slug: 'old-course',
    title: 'Old Course',
    description: 'Original description text',
    level: 'FOUNDATION',
    imageUrl: null as string | null,
    isActive: true,
  };
  const audits: Array<Record<string, unknown>> = [];
  let deletedCategories = false;
  let insertedCategories = 0;

  const tx = {
    select: () => ({ from: () => ({ where: () => ({ for: async () => [existing] }) }) }),
    update: () => ({
      set: (fields: object) => ({
        where: () => ({ returning: async () => [Object.assign(existing, fields)] }),
      }),
    }),
    delete: () => ({ where: async () => { deletedCategories = true; } }),
    insert: () => ({ values: () => ({ onConflictDoNothing: async () => { insertedCategories += 1; } }) }),
  };

  const db = {
    select: () => ({ from: () => ({ where: async () => [{ id: catId }] }) }),
    transaction: (run: (executor: typeof tx) => unknown) => run(tx),
  };

  const service = makeProgramsService(db, audits);
  await assert.rejects(service.updateProgram('admin-1', progId, {}), /Provide at least one course field/);

  const updated = await service.updateProgram('admin-1', progId, {
    title: 'Updated Fibre Course',
    imageUrl: 'https://cdn.example.com/fibre.jpg',
    categoryIds: [catId],
    isActive: false,
  });

  assert.equal(updated.title, 'Updated Fibre Course');
  assert.equal(updated.imageUrl, 'https://cdn.example.com/fibre.jpg');
  assert.equal(updated.isActive, false);
  assert.equal(deletedCategories, true);
  assert.equal(insertedCategories, 1);
  assert.equal(audits[0]?.action, 'PROGRAM_UPDATED');
});

test('deleteProgram hard-deletes unused courses and soft-archives referenced courses', async () => {
  const progId = '11111111-1111-4111-8111-111111111111';

  // Case 1: Unused -> hard delete
  {
    const audits: Array<Record<string, unknown>> = [];
    let hardDeleted = false;
    let selectStep = 0;
    const tx = {
      select: () => ({
        from: () => ({
          where: () => {
            selectStep += 1;
            if (selectStep === 1) return { for: async () => [{ id: progId, isActive: true }] };
            return { limit: async () => [] };
          },
          innerJoin: () => ({ where: () => ({ limit: async () => [] }) }),
        }),
      }),
      delete: () => ({ where: async () => { hardDeleted = true; } }),
    };
    const service = makeProgramsService({ transaction: (run: (e: typeof tx) => unknown) => run(tx) }, audits);
    const res = await service.deleteProgram('admin-1', progId);
    assert.deepEqual(res, { deleted: true, archived: false, id: progId });
    assert.equal(hardDeleted, true);
    assert.equal(audits[0]?.action, 'PROGRAM_DELETED');
  }

  // Case 2: Linked to sponsorship -> soft archive
  {
    const audits: Array<Record<string, unknown>> = [];
    let archived = false;
    let selectStep = 0;
    const tx = {
      select: () => ({
        from: () => ({
          where: () => {
            selectStep += 1;
            if (selectStep === 1) return { for: async () => [{ id: progId, isActive: true }] };
            return { limit: async () => [{ id: 'sponsorship-prog-1' }] };
          },
          innerJoin: () => ({ where: () => ({ limit: async () => [] }) }),
        }),
      }),
      update: () => ({ set: () => ({ where: async () => { archived = true; } }) }),
    };
    const service = makeProgramsService({ transaction: (run: (e: typeof tx) => unknown) => run(tx) }, audits);
    const res = await service.deleteProgram('admin-1', progId);
    assert.deepEqual(res, { deleted: false, archived: true, id: progId });
    assert.equal(archived, true);
    assert.equal(audits[0]?.action, 'PROGRAM_ARCHIVED');
  }
});

test('deleteCohort blocks cohorts with enrollments and deletes empty cohorts', async () => {
  const cohortId = '33333333-3333-4333-8333-333333333333';

  // Case 1: Enrolled -> ConflictException
  {
    let selectStep = 0;
    const tx = {
      select: () => ({
        from: () => ({
          where: () => {
            selectStep += 1;
            if (selectStep === 1) return { for: async () => [{ id: cohortId }] };
            return { limit: async () => [{ id: 'enroll-1' }] };
          },
        }),
      }),
    };
    const service = makeProgramsService({ transaction: (run: (e: typeof tx) => unknown) => run(tx) }, []);
    await assert.rejects(service.deleteCohort('admin-1', cohortId), { status: 409 });
  }

  // Case 2: Empty -> delete + COHORT_DELETED
  {
    const audits: Array<Record<string, unknown>> = [];
    let deleted = false;
    let selectStep = 0;
    const tx = {
      select: () => ({
        from: () => ({
          where: () => {
            selectStep += 1;
            if (selectStep === 1) return { for: async () => [{ id: cohortId }] };
            return { limit: async () => [] };
          },
        }),
      }),
      delete: () => ({ where: async () => { deleted = true; } }),
    };
    const service = makeProgramsService({ transaction: (run: (e: typeof tx) => unknown) => run(tx) }, audits);
    const res = await service.deleteCohort('admin-1', cohortId);
    assert.deepEqual(res, { deleted: true, id: cohortId });
    assert.equal(deleted, true);
    assert.equal(audits[0]?.action, 'COHORT_DELETED');
  }
});
