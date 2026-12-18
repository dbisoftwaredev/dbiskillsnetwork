import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JwtService } from '@nestjs/jwt';
import { AuthEmailService } from '../src/auth/email.service';
import { DatabaseService } from '../src/database';
import { canAccessAdminScope } from '../src/platform-admin/platform-admin.module';
import { PlatformAdminService, type AdminAccount } from '../src/platform-admin/platform-admin.service';
import { auditLogs, platformAdmins, platformAdminSessions } from '../src/schema';

const superAdmin: Pick<AdminAccount, 'id' | 'role' | 'isActive' | 'mfaEnabled'> = {
  id: 'd5e3a316-4570-4fb7-9614-97c9a97c443c', role: 'SUPER_ADMIN', isActive: true, mfaEnabled: true,
};

function harness(replacement: boolean) {
  const events: string[] = [];
  const reads = [[superAdmin], [superAdmin], [], replacement ? [{ id: 'replacement' }] : []];
  const tx = {
    execute() { events.push('lock'); },
    select() {
      return {
        from() {
          return {
            where() {
              const rows = reads.shift();
              return {
                then: Promise.resolve(rows).then.bind(Promise.resolve(rows)),
                for: async () => rows,
                limit: async () => rows,
              };
            },
          };
        },
      };
    },
    update(table: unknown) {
      return {
        set(fields: Partial<AdminAccount>) {
          return {
            where() {
              events.push(table === platformAdmins ? 'account' : table === platformAdminSessions ? 'sessions' : 'unexpected');
              return { returning: async () => [{ ...superAdmin, ...fields }] };
            },
          };
        },
      };
    },
    delete() { return { where() { events.push('challenges'); } }; },
    insert(table: unknown) {
      assert.equal(table, auditLogs);
      return { values() { events.push('audit'); } };
    },
  };
  const database = { db: { transaction: async (callback: (transaction: typeof tx) => unknown) => callback(tx) } };
  return { events, service: new PlatformAdminService(database as unknown as DatabaseService, new JwtService(), new AuthEmailService()) };
}

test('admin governance refuses to remove the last active super admin', async () => {
  for (const input of [{ isActive: false }, { role: 'DBI_ADMIN' as const }]) {
    const { events, service } = harness(false);
    await assert.rejects(service.updateAccount(superAdmin.id, superAdmin.id, input), /At least one active super admin/);
    assert.deepEqual(events, ['lock']);
  }
});

test('accepted account changes revoke sessions and challenges and write an audit event', async () => {
  const { events, service } = harness(true);
  const account = await service.updateAccount(superAdmin.id, superAdmin.id, { role: 'DBI_ADMIN' });
  assert.equal(account.role, 'DBI_ADMIN');
  assert.deepEqual(events, ['lock', 'account', 'sessions', 'challenges', 'audit']);
});

test('canAccessAdminScope enforces reporting, operations, and super-admin boundaries', () => {
  assert.equal(canAccessAdminScope('SPONSOR_REPORTER', 'REPORTING'), true);
  assert.equal(canAccessAdminScope('SPONSOR_REPORTER', 'OPERATIONS'), false);
  assert.equal(canAccessAdminScope('SPONSOR_REPORTER', 'SUPER_ADMIN'), false);

  assert.equal(canAccessAdminScope('DBI_ADMIN', 'REPORTING'), true);
  assert.equal(canAccessAdminScope('DBI_ADMIN', 'OPERATIONS'), true);
  assert.equal(canAccessAdminScope('DBI_ADMIN', 'SUPER_ADMIN'), false);

  assert.equal(canAccessAdminScope('SUPER_ADMIN', 'REPORTING'), true);
  assert.equal(canAccessAdminScope('SUPER_ADMIN', 'OPERATIONS'), true);
  assert.equal(canAccessAdminScope('SUPER_ADMIN', 'SUPER_ADMIN'), true);
});
