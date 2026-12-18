import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, count, eq, gte, ilike, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';
import { DatabaseService } from '../database';
import { accountSetupTokens, auditLogs, emailOtpChallenges, emailVerificationTokens, passwordResetTokens, refreshTokens, userProfiles, users } from '../schema';
import { AdminPageQuery } from './admin-page.dto';

const dayMs = 86_400_000;
const lagosOffsetMs = 3_600_000;

export function registrationWindow(from?: string, through?: string, now = new Date()) {
  const today = new Date(now.getTime() + lagosOffsetMs).toISOString().slice(0, 10);
  const last = through ?? today;
  const lastDay = Date.parse(last + 'T00:00:00Z');
  const first = from ?? (Number.isFinite(lastDay)
    ? new Date(lastDay - 29 * dayMs).toISOString().slice(0, 10) : '');
  const firstDay = Date.parse(first + 'T00:00:00Z');
  const valid = (date: string, ms: number) => Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date;
  const days = (lastDay - firstDay) / dayMs + 1;
  if (!valid(first, firstDay) || !valid(last, lastDay) || days < 1 || days > 366 || last > today) {
    throw new BadRequestException('Choose a registration period of 1 to 366 days ending today or earlier.');
  }
  return {
    from: first,
    through: last,
    start: new Date(firstDay - lagosOffsetMs),
    end: new Date(lastDay + dayMs - lagosOffsetMs),
    dates: Array.from({ length: days }, (_, i) => new Date(firstDay + i * dayMs).toISOString().slice(0, 10)),
  };
}

export interface UserDirectoryQuery extends AdminPageQuery {
  q?: string;
  accountType?: typeof users.$inferSelect.accountType;
  verification?: 'verified' | 'pending';
  status?: 'active' | 'suspended';
}

const accountFields = {
  id: users.id,
  email: users.email,
  displayName: sql<string | null>`coalesce(nullif(${userProfiles.displayName}, ''), nullif(trim(concat_ws(' ', ${userProfiles.firstName}, ${userProfiles.surname})), ''))`,
  accountType: users.accountType,
  createdAt: users.createdAt,
  emailVerifiedAt: users.emailVerifiedAt,
  suspendedAt: users.suspendedAt,
};

@Injectable()
export class PlatformUsersService {
  constructor(private readonly database: DatabaseService) {}

  async directory(query: UserDirectoryQuery) {
    const q = query.q?.trim();
    const pattern = q ? '%' + q.replace(/[\\%_]/g, '\\$&') + '%' : undefined;
    const filters = and(
      pattern ? or(ilike(users.email, pattern), ilike(accountFields.displayName, pattern)) : undefined,
      query.accountType ? eq(users.accountType, query.accountType) : undefined,
      query.verification === 'verified' ? isNotNull(users.emailVerifiedAt) : undefined,
      query.verification === 'pending' ? isNull(users.emailVerifiedAt) : undefined,
      query.status === 'suspended' ? isNotNull(users.suspendedAt) : undefined,
      query.status === 'active' ? isNull(users.suspendedAt) : undefined,
    );
    const rows = await this.database.db.select(accountFields).from(users)
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id)).where(filters)
      .orderBy(users.email, users.id).limit(query.limit + 1).offset(query.offset);
    return { items: rows.slice(0, query.limit), hasMore: rows.length > query.limit };
  }

  async detail(id: string) {
    const [user] = await this.database.db.select(accountFields).from(users)
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id)).where(eq(users.id, id)).limit(1);
    if (!user) throw new NotFoundException('Portal user not found');
    return user;
  }

  async setStatus(actorAdminId: string, id: string, suspended: boolean, reason: string) {
    return this.database.db.transaction(async (tx) => {
      const [account] = await tx.select({ suspendedAt: users.suspendedAt })
        .from(users).where(eq(users.id, id)).for('update');
      if (!account) throw new NotFoundException('Portal user not found');
      if (Boolean(account.suspendedAt) === suspended) return { suspendedAt: account.suspendedAt };

      const now = new Date();
      const suspendedAt = suspended ? now : null;
      await tx.update(users).set({
        suspendedAt, updatedAt: now, sessionVersion: sql`${users.sessionVersion} + 1`,
      }).where(eq(users.id, id));
      if (suspended) {
        await tx.update(refreshTokens).set({ revokedAt: now })
          .where(and(eq(refreshTokens.userId, id), isNull(refreshTokens.revokedAt)));
        await tx.delete(accountSetupTokens).where(eq(accountSetupTokens.userId, id));
        await tx.delete(emailOtpChallenges).where(eq(emailOtpChallenges.userId, id));
      }
      await tx.insert(auditLogs).values({
        actorAdminId, targetId: id, targetType: 'USER',
        action: suspended ? 'PORTAL_USER_SUSPENDED' : 'PORTAL_USER_RESTORED',
        metadata: { reason },
      });
      return { suspendedAt };
    });
  }

  async updateEmail(actorAdminId: string, id: string, emailInput: string) {
    const nextEmail = emailInput.trim().toLowerCase();
    return this.database.db.transaction(async (tx) => {
      const [account] = await tx.select({
        id: users.id,
        email: users.email,
        emailVerifiedAt: users.emailVerifiedAt,
      }).from(users).where(eq(users.id, id)).for('update');
      if (!account) throw new NotFoundException('Portal user not found');
      if (account.email.toLowerCase() === nextEmail) {
        return { id: account.id, email: account.email, emailVerifiedAt: account.emailVerifiedAt };
      }

      const [existing] = await tx.select({ id: users.id }).from(users)
        .where(sql`lower(${users.email}) = ${nextEmail}`).limit(1);
      if (existing) throw new ConflictException('An account with this email already exists');

      const now = new Date();
      const emailVerifiedAt = account.emailVerifiedAt ?? now;
      await tx.update(users).set({
        email: nextEmail,
        emailVerifiedAt,
        updatedAt: now,
        sessionVersion: sql`${users.sessionVersion} + 1`,
      }).where(eq(users.id, id));
      await tx.update(refreshTokens).set({ revokedAt: now })
        .where(and(eq(refreshTokens.userId, id), isNull(refreshTokens.revokedAt)));
      await tx.update(passwordResetTokens).set({ consumedAt: now })
        .where(and(eq(passwordResetTokens.userId, id), isNull(passwordResetTokens.consumedAt)));
      await tx.delete(emailVerificationTokens).where(eq(emailVerificationTokens.userId, id));
      await tx.delete(accountSetupTokens).where(eq(accountSetupTokens.userId, id));
      await tx.delete(emailOtpChallenges).where(eq(emailOtpChallenges.userId, id));
      await tx.insert(auditLogs).values({
        actorAdminId,
        targetId: id,
        targetType: 'USER',
        action: 'USER_EMAIL_UPDATED_BY_SUPER_ADMIN',
        metadata: { previousEmail: account.email, newEmail: nextEmail },
      });
      return { id, email: nextEmail, emailVerifiedAt };
    });
  }

  async stats(from?: string, through?: string) {
    const window = registrationWindow(from, through);
    const db = this.database.db;
    const date = sql<string>`to_char(${users.createdAt} at time zone 'Africa/Lagos', 'YYYY-MM-DD')`;
    const [[totals], rows] = await Promise.all([
      db.select({
        total: count(),
        talent: count(sql`case when ${users.accountType} = 'TALENT' then 1 end`),
        organizationRepresentatives: count(sql`case when ${users.accountType} = 'ORGANIZATION_REPRESENTATIVE' then 1 end`),
        verified: count(users.emailVerifiedAt),
        pendingVerification: count(sql`case when ${users.emailVerifiedAt} is null then 1 end`),
        suspended: count(users.suspendedAt),
      }).from(users),
      db.select({ date, count: count() }).from(users)
        .where(and(gte(users.createdAt, window.start), lt(users.createdAt, window.end))).groupBy(date),
    ]);
    const byDate = new Map(rows.map((row) => [row.date, row.count]));
    const daily = window.dates.map((day) => ({ date: day, count: byDate.get(day) ?? 0 }));
    return {
      ...totals, from: window.from, through: window.through,
      registrations: daily.reduce((total, day) => total + day.count, 0), daily,
    };
  }
}
