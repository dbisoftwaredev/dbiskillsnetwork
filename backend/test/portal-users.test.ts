import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isCurrentPortalSession, type AuthenticatedUser } from '../src/auth/jwt-auth.guard';
import { DatabaseService } from '../src/database';
import { PlatformUsersService, registrationWindow } from '../src/platform-admin/platform-users.service';
import { accountSetupTokens, auditLogs, emailOtpChallenges, emailVerificationTokens, passwordResetTokens, refreshTokens, users } from '../src/schema';

const principal: AuthenticatedUser = {
  sub: 'd5e3a316-4570-4fb7-9614-97c9a97c443c', accountType: 'TALENT', email: 'talent@example.test',
};

test('registration periods use Lagos days and reject invalid ranges', () => {
  const now = new Date('2026-12-09T23:30:00Z');
  const period = registrationWindow(undefined, undefined, now);
  assert.equal(period.through, '2026-12-10');
  assert.equal(period.dates.length, 30);
  assert.equal(period.start.toISOString(), '2026-11-10T23:00:00.000Z');
  assert.equal(period.end.toISOString(), '2026-12-10T23:00:00.000Z');
  assert.throws(() => registrationWindow('2026-02-30', '2026-03-01', now), /Choose a registration period/);
  assert.throws(() => registrationWindow('2026-12-10', '2026-12-09', now), /Choose a registration period/);
  assert.throws(() => registrationWindow('2026-12-10', '2026-12-11', now), /Choose a registration period/);
});

test('suspension revokes sessions and challenges and records one audit event per change', async () => {
  const account = { suspendedAt: null as Date | null, sessionVersion: 0 };
  const events: unknown[] = [];
  const select = () => ({
    from: () => ({
      where: () => ({ for: async () => [account], limit: async () => [account] }),
    }),
  });
  const tx = {
    select,
    update(table: unknown) {
      return { set: (fields: { suspendedAt?: Date | null }) => ({ where() {
        events.push(table);
        if (table === users && fields.suspendedAt !== undefined) {
          account.suspendedAt = fields.suspendedAt;
          account.sessionVersion += 1;
        }
      } }) };
    },
    delete(table: unknown) { return { where: () => { events.push(table); } }; },
    insert(table: unknown) { return { values: (entry: unknown) => { events.push([table, entry]); } }; },
  };
  const database = { db: { select, transaction: (work: (executor: typeof tx) => unknown) => work(tx) } } as unknown as DatabaseService;
  const service = new PlatformUsersService(database);
  assert.equal(await isCurrentPortalSession(database, principal), true);

  const { suspendedAt } = await service.setStatus('admin', principal.sub, true, 'Support case');
  assert.ok(suspendedAt);
  await service.setStatus('admin', principal.sub, true, 'Retry');
  assert.equal(await isCurrentPortalSession(database, principal), false);
  assert.deepEqual(events, [
    users, refreshTokens, accountSetupTokens, emailOtpChallenges,
    [auditLogs, { actorAdminId: 'admin', targetId: principal.sub, targetType: 'USER',
      action: 'PORTAL_USER_SUSPENDED', metadata: { reason: 'Support case' } }],
  ]);

  assert.deepEqual(await service.setStatus('admin', principal.sub, false, 'Resolved'), { suspendedAt: null });
  assert.equal(events.length, 7);
  assert.equal(await isCurrentPortalSession(database, principal), false);
  assert.equal(await isCurrentPortalSession(database, { ...principal, sessionVersion: 2 }), true);
});

test('super admin updates user email without verification, revokes tokens, and rejects duplicates', async () => {
  const account = { id: principal.sub, email: 'old.talent@example.test', emailVerifiedAt: null as Date | null };
  const events: unknown[] = [];
  let reads: unknown[][] = [[{ ...account }], []];
  const tx = {
    select() {
      return {
        from: () => ({
          where: () => {
            const rows = reads.shift() ?? [];
            return { for: async () => rows, limit: async () => rows };
          },
        }),
      };
    },
    update(table: unknown) {
      return {
        set: (fields: Record<string, unknown>) => ({
          where() {
            events.push(table);
            if (table === users && typeof fields.email === 'string') {
              account.email = fields.email;
              account.emailVerifiedAt = (fields.emailVerifiedAt as Date | null) ?? account.emailVerifiedAt;
            }
          },
        }),
      };
    },
    delete(table: unknown) { return { where: () => { events.push(table); } }; },
    insert(table: unknown) { return { values: (entry: unknown) => { events.push([table, entry]); } }; },
  };
  const database = { db: { transaction: (work: (executor: typeof tx) => unknown) => work(tx) } } as unknown as DatabaseService;
  const service = new PlatformUsersService(database);

  const updated = await service.updateEmail('admin-1', principal.sub, '  New.Talent@Example.Test ');
  assert.equal(updated.email, 'new.talent@example.test');
  assert.ok(updated.emailVerifiedAt instanceof Date);
  assert.deepEqual(events, [
    users, refreshTokens, passwordResetTokens, emailVerificationTokens, accountSetupTokens, emailOtpChallenges,
    [auditLogs, {
      actorAdminId: 'admin-1',
      targetId: principal.sub,
      targetType: 'USER',
      action: 'USER_EMAIL_UPDATED_BY_SUPER_ADMIN',
      metadata: { previousEmail: 'old.talent@example.test', newEmail: 'new.talent@example.test' },
    }],
  ]);

  // Same email (case-insensitive) is a no-op
  events.length = 0;
  reads = [[{ ...account }]];
  const unchanged = await service.updateEmail('admin-1', principal.sub, 'NEW.TALENT@EXAMPLE.TEST');
  assert.equal(unchanged.email, 'new.talent@example.test');
  assert.deepEqual(events, []);

  // Duplicate email belonging to another user throws ConflictException
  reads = [[{ ...account }], [{ id: 'other-user-id' }]];
  await assert.rejects(
    service.updateEmail('admin-1', principal.sub, 'taken@example.test'),
    /An account with this email already exists/,
  );
});
