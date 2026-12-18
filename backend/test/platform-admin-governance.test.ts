import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JwtService } from '@nestjs/jwt';
import { AuthEmailService } from '../src/auth/email.service';
import { DatabaseService } from '../src/database';
import { canAccessAdminScope } from '../src/platform-admin/platform-admin.module';
import { PlatformAdminService, type AdminAccount } from '../src/platform-admin/platform-admin.service';
import { verify } from 'argon2';
import { auditLogs, passwordResetTokens, platformAdmins, platformAdminSessions, refreshTokens, users } from '../src/schema';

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

function passwordResetHarness(reads: unknown[][]) {
  const events: string[] = [];
  let updatedHash = '';
  const auditEntries: Array<Record<string, unknown>> = [];
  const tx = {
    select() {
      return {
        from() {
          return {
            where() {
              const rows = reads.shift() ?? [];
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
        set(fields: Record<string, unknown>) {
          return {
            where() {
              if (typeof fields.passwordHash === 'string') updatedHash = fields.passwordHash;
              events.push(
                table === users ? 'user'
                  : table === refreshTokens ? 'user_refresh'
                    : table === passwordResetTokens ? 'user_reset_tokens'
                      : table === platformAdmins ? 'admin'
                        : table === platformAdminSessions ? 'admin_sessions'
                          : 'unexpected',
              );
            },
          };
        },
      };
    },
    delete() { return { where() { events.push('admin_challenges'); } }; },
    insert(table: unknown) {
      assert.equal(table, auditLogs);
      return { values(entry: Record<string, unknown>) { events.push('audit'); auditEntries.push(entry); } };
    },
  };
  const database = { db: { transaction: async (callback: (transaction: typeof tx) => unknown) => callback(tx) } };
  return {
    events,
    auditEntries,
    getUpdatedHash: () => updatedHash,
    service: new PlatformAdminService(database as unknown as DatabaseService, new JwtService(), new AuthEmailService()),
  };
}

test('super admin sets a public user password directly and revokes refresh tokens', async () => {
  const userId = '5f92f6b2-1a45-4c6e-8c9d-90a2a92f9001';
  const { events, auditEntries, getUpdatedHash, service } = passwordResetHarness([[superAdmin], [{ id: userId }]]);
  await service.setUserPassword(superAdmin.id, userId, 'new-strong-password-123');
  assert.deepEqual(events, ['user', 'user_refresh', 'user_reset_tokens', 'audit']);
  assert.equal(await verify(getUpdatedHash(), 'new-strong-password-123'), true);
  assert.deepEqual(auditEntries, [{
    actorAdminId: superAdmin.id,
    action: 'USER_PASSWORD_SET_BY_SUPER_ADMIN',
    targetType: 'USER',
    targetId: userId,
  }]);
});

test('super admin sets another admin password directly, revokes sessions and challenges, and rejects self-target', async () => {
  const otherAdminId = 'a1b2c3d4-4570-4fb7-9614-97c9a97c443c';
  const { service: selfService } = passwordResetHarness([]);
  await assert.rejects(
    selfService.setOtherAdminPassword(superAdmin.id, superAdmin.id, 'new-strong-password-123'),
    /Use password reset to change your own password/,
  );

  const pendingInvite = passwordResetHarness([[superAdmin], [{ ...superAdmin, id: otherAdminId }], [{ purpose: 'SETUP' }]]);
  await assert.rejects(
    pendingInvite.service.setOtherAdminPassword(superAdmin.id, otherAdminId, 'new-strong-password-123'),
    /must accept their invitation/,
  );

  const { events, auditEntries, getUpdatedHash, service } = passwordResetHarness([[superAdmin], [{ ...superAdmin, id: otherAdminId }], []]);
  await service.setOtherAdminPassword(superAdmin.id, otherAdminId, 'new-admin-password-123');
  assert.deepEqual(events, ['admin', 'admin_sessions', 'admin_challenges', 'audit']);
  assert.equal(await verify(getUpdatedHash(), 'new-admin-password-123'), true);
  assert.deepEqual(auditEntries, [{
    actorAdminId: superAdmin.id,
    action: 'PLATFORM_ADMIN_PASSWORD_SET_BY_SUPER_ADMIN',
    targetType: 'PLATFORM_ADMIN',
    targetId: otherAdminId,
  }]);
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
