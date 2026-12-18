import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, Injectable, ServiceUnavailableException, HttpException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm';
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { argon2id, hash, verify } from 'argon2';
import { AuthEmailService } from '../auth/email.service';
import { readConfig } from '../config';
import { DatabaseService } from '../database';
import { auditLogs, passwordResetTokens, platformAdminChallenges as challenges, platformAdmins as admins, platformAdminSessions as sessions, platformAdminUsedRefreshTokens as usedRefreshTokens, refreshTokens, users } from '../schema';

const invitationTtlMs = 3_600_000;
const token = () => randomBytes(32).toString('base64url');
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const after = (ms: number) => new Date(Date.now() + ms);
export const adminJwt = { issuer: 'dbi-platform-admin', audience: 'platform-admin' };
export const refreshSeconds = 8 * 60 * 60;
export type AdminAccount = typeof admins.$inferSelect;

export function adminSecret() {
  const secret = process.env.PLATFORM_ADMIN_TOKEN_SECRET?.trim();
  if (!secret || Buffer.byteLength(secret) < 32 || secret === readConfig().accessTokenSecret) {
    throw new ServiceUnavailableException('Platform admin authentication is not configured');
  }
  return secret;
}

export function adminProfile(account: AdminAccount) {
  const { id, email, firstName, lastName, role, isActive, mfaEnabled, lastLoginAt } = account;
  return { id, email, firstName, lastName, role, isActive, mfaEnabled, lastLoginAt };
}

@Injectable()
export class PlatformAdminService {
  constructor(
    private readonly database: DatabaseService,
    private readonly jwt: JwtService,
    private readonly email: AuthEmailService,
  ) {}

  private get db() { return this.database.db; }

  private findByEmail(email: string) {
    return this.db.select().from(admins).where(sql`lower(${admins.email}) = ${email.trim().toLowerCase()}`).limit(1);
  }

  private codeDigest(challenge: string, code: string) {
    return createHmac('sha256', adminSecret()).update(challenge).update(':').update(code).digest('hex');
  }

  private async issueChallenge(account: AdminAccount, purpose: 'MFA' | 'RESET' | 'SETUP', send: (raw: string) => Promise<void>, code?: string) {
    const raw = token();
    const tokenHash = digest(raw);
    await this.db.transaction(async (tx) => {
      const [current] = await tx.select().from(admins).where(eq(admins.id, account.id)).for('update');
      if (!current || current.isActive !== (purpose !== 'SETUP') || current.passwordHash !== account.passwordHash) {
        throw new UnauthorizedException('Account state changed. Please try again.');
      }
      const scope = and(eq(challenges.adminId, account.id), eq(challenges.purpose, purpose));
      const ttl = purpose === 'MFA' ? 300_000 : 3_600_000;
      const [recent] = await tx.select().from(challenges).where(and(scope, gt(challenges.expiresAt, after(ttl - 60_000))));
      if (recent) throw new HttpException('Please wait before requesting another link or code', 429);
      await tx.delete(challenges).where(scope);
      await tx.insert(challenges).values({
        tokenHash, adminId: account.id, purpose,
        codeHash: code ? this.codeDigest(raw, code) : null,
        expiresAt: after(ttl),
      });
    });
    try {
      await send(raw);
    } catch (error) {
      await this.db.delete(challenges).where(eq(challenges.tokenHash, tokenHash));
      throw error;
    }
    return raw;
  }

  async signIn(email: string, password: string) {
    adminSecret();
    const [account] = await this.findByEmail(email);
    if (!account?.isActive || !account.mfaEnabled || !(await verify(account.passwordHash, password))) {
      throw new UnauthorizedException('Email or password is incorrect');
    }
    if (readConfig().platformAdminEmailOtpRequired === false) {
      const refresh = token();
      const session = await this.db.transaction(async (tx) => {
        const [current] = await tx.select().from(admins).where(eq(admins.id, account.id)).for('update');
        if (!current?.isActive || !current.mfaEnabled || current.passwordHash !== account.passwordHash) {
          throw new UnauthorizedException('Account state changed. Please try again.');
        }
        return this.createSession(tx, current.id, refresh);
      });
      return this.signSession(session.adminId, session.id, refresh);
    }
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const challengeToken = await this.issueChallenge(account, 'MFA', () => this.email.sendMfaCode(account.email, code), code);
    return { challengeToken };
  }

  async completeMfa(raw: string, code: string) {
    const expected = Buffer.from(this.codeDigest(raw, code), 'hex');
    const refresh = token();
    const session = await this.db.transaction(async (tx) => {
      const [challenge] = await tx.select().from(challenges).where(and(
        eq(challenges.tokenHash, digest(raw)), eq(challenges.purpose, 'MFA'),
        gt(challenges.expiresAt, new Date()),
      ));
      if (!challenge?.codeHash) return undefined;
      const [account] = await tx.select().from(admins).where(eq(admins.id, challenge.adminId)).for('update');
      if (!account?.isActive || !account.mfaEnabled) return undefined;
      const [current] = await tx.select().from(challenges).where(eq(challenges.tokenHash, challenge.tokenHash));
      if (!current?.codeHash || current.attempts >= 5 || current.expiresAt <= new Date()) return undefined;
      if (!timingSafeEqual(Buffer.from(current.codeHash, 'hex'), expected)) {
        await tx.update(challenges).set({ attempts: current.attempts + 1 }).where(eq(challenges.tokenHash, current.tokenHash));
        return undefined;
      }
      await tx.delete(challenges).where(eq(challenges.tokenHash, current.tokenHash));
      return this.createSession(tx, account.id, refresh);
    });
    if (!session) throw new UnauthorizedException('Code is invalid or expired');
    return this.signSession(session.adminId, session.id, refresh);
  }

  private async createSession(tx: Parameters<Parameters<DatabaseService['db']['transaction']>[0]>[0], adminId: string, refresh: string) {
    await tx.update(admins).set({ lastLoginAt: new Date() }).where(eq(admins.id, adminId));
    const [created] = await tx.insert(sessions).values({
      adminId, refreshHash: digest(refresh), expiresAt: after(refreshSeconds * 1000),
    }).returning({ id: sessions.id });
    return { id: created.id, adminId };
  }

  private async signSession(adminId: string, sessionId: string, refresh: string) {
    const accessToken = await this.jwt.signAsync({ sub: adminId, sid: sessionId, principalType: 'PLATFORM_ADMIN' }, {
      ...adminJwt, secret: adminSecret(), algorithm: 'HS256', expiresIn: '5m',
    });
    return { accessToken, cookie: sessionId + '.' + refresh };
  }

  async getPrincipal(raw: string) {
    const secret = adminSecret();
    const claims = await this.jwt.verifyAsync<{ sub: string; sid: string; principalType: string }>(raw, {
      ...adminJwt, secret, algorithms: ['HS256'],
    }).catch(() => { throw new UnauthorizedException('Invalid admin session'); });
    if (claims.principalType !== 'PLATFORM_ADMIN') throw new UnauthorizedException('Invalid admin principal');
    const [match] = await this.db.select({ account: admins }).from(sessions).innerJoin(admins, eq(sessions.adminId, admins.id))
      .where(and(eq(sessions.id, claims.sid), eq(admins.id, claims.sub), isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()), eq(admins.isActive, true), eq(admins.mfaEnabled, true)));
    if (!match) throw new UnauthorizedException('Invalid admin session');
    return match.account;
  }

  async refresh(cookie: string) {
    adminSecret();
    const [id, raw] = this.parseCookie(cookie);
    const refresh = token();
    const rotated = await this.db.transaction(async (tx) => {
      const [session] = await tx.select().from(sessions).where(eq(sessions.id, id)).for('update');
      if (!session || session.revokedAt || session.expiresAt <= new Date()) return undefined;
      const refreshHash = digest(raw);
      if (session.refreshHash !== refreshHash) {
        const [previous] = await tx.select({ tokenHash: usedRefreshTokens.tokenHash }).from(usedRefreshTokens)
          .where(and(eq(usedRefreshTokens.tokenHash, refreshHash), eq(usedRefreshTokens.sessionId, id)));
        if (previous) {
          await tx.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, id));
          await tx.insert(auditLogs).values({
            actorAdminId: session.adminId, action: 'PLATFORM_ADMIN_REFRESH_REPLAY', targetType: 'PLATFORM_ADMIN_SESSION', targetId: id,
          });
        }
        return undefined;
      }
      const [account] = await tx.select().from(admins).where(eq(admins.id, session.adminId));
      if (!account?.isActive || !account.mfaEnabled) return undefined;
      await tx.insert(usedRefreshTokens).values({ tokenHash: refreshHash, sessionId: id });
      await tx.update(sessions).set({ refreshHash: digest(refresh) }).where(eq(sessions.id, id));
      return session.adminId;
    });
    if (!rotated) throw new UnauthorizedException('Invalid admin session');
    return this.signSession(rotated, id, refresh);
  }

  async signOut(cookie: string) {
    if (!cookie) return;
    const [id, raw] = this.parseCookie(cookie);
    await this.db.update(sessions).set({ revokedAt: new Date() })
      .where(and(eq(sessions.id, id), eq(sessions.refreshHash, digest(raw)), isNull(sessions.revokedAt)));
  }

  private parseCookie(cookie: string) {
    const match = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([\w-]{43})$/i.exec(cookie);
    if (!match) throw new UnauthorizedException('Invalid admin session');
    return [match[1], match[2]] as const;
  }

  async requestReset(email: string) {
    const [account] = await this.findByEmail(email);
    if (account?.isActive) {
      try {
        await this.sendReset(account);
      } catch (error) {
        // Keep known and unknown email responses identical without logging recovery credentials.
        if (!(error instanceof HttpException)) throw error;
      }
    }
  }

  async resetAnother(actor: AdminAccount, id: string) {
    const [account] = await this.db.select().from(admins).where(and(eq(admins.id, id), eq(admins.isActive, true)));
    if (account) {
      await this.sendReset(account);
      await this.record(actor.id, 'PLATFORM_ADMIN_RESET_REQUESTED', id);
    }
  }

  private sendReset(account: AdminAccount) {
    return this.issueChallenge(account, 'RESET', (raw) => this.email.sendPlatformAdminLink(account.email, raw, 'reset-password'));
  }

  async finishPassword(raw: string, password: string, purpose: 'RESET' | 'SETUP') {
    const passwordHash = await hash(password, { type: argon2id });
    const changed = await this.db.transaction(async (tx) => {
      const tokenHash = digest(raw);
      const [candidate] = await tx.select().from(challenges).where(eq(challenges.tokenHash, tokenHash));
      if (!candidate || candidate.purpose !== purpose) return false;
      const [account] = await tx.select().from(admins).where(eq(admins.id, candidate.adminId)).for('update');
      if (!account || account.isActive !== (purpose === 'RESET')) return false;
      const [consumed] = await tx.delete(challenges).where(and(
        eq(challenges.tokenHash, tokenHash), gt(challenges.expiresAt, new Date()),
      )).returning();
      if (!consumed) return false;
      await tx.update(admins).set({ passwordHash, isActive: true, updatedAt: new Date() }).where(eq(admins.id, account.id));
      await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.adminId, account.id), isNull(sessions.revokedAt)));
      await tx.delete(challenges).where(eq(challenges.adminId, account.id));
      return true;
    });
    if (!changed) throw new UnauthorizedException('Link is invalid or expired');
  }

  async list(offset = 0, limit = 100) {
    const accounts = await this.db.select({
      account: admins,
      invitationExpiresAt: sql<string | null>`(
        select max(${challenges.expiresAt})::text from ${challenges}
        where ${challenges.adminId} = ${admins.id} and ${challenges.purpose} = 'SETUP'
      )`,
    }).from(admins).orderBy(admins.email).limit(limit).offset(offset);
    return accounts.map(({ account, invitationExpiresAt }) => ({
      ...adminProfile(account),
      invitationPending: invitationExpiresAt !== null && !account.isActive,
      invitationExpired: invitationExpiresAt !== null && !account.isActive && new Date(invitationExpiresAt) <= new Date(),
      invitationExpiresAt: invitationExpiresAt ? new Date(invitationExpiresAt).toISOString() : null,
    }));
  }

  async invite(actor: AdminAccount, input: Pick<AdminAccount, 'email' | 'firstName' | 'lastName' | 'role'>) {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await hash(token(), { type: argon2id });
    return this.db.transaction(async (tx) => {
      const [created] = await tx.insert(admins).values({
        ...input, email, isActive: false, passwordHash,
      }).onConflictDoNothing().returning();
      if (!created) throw new ConflictException('An admin with this email already exists');
      const expiresAt = await this.sendInvitation(tx, created, actor.id, 'PLATFORM_ADMIN_INVITED');
      return { ...adminProfile(created), invitationPending: true, invitationExpired: false, invitationExpiresAt: expiresAt.toISOString() };
    });
  }

  async manageExpiredInvitation(actorId: string, id: string, operation: 'resend' | 'delete') {
    await this.db.transaction(async (tx) => {
      const [account] = await tx.select().from(admins).where(eq(admins.id, id)).for('update');
      if (!account) throw new NotFoundException('Admin invitation not found');
      const [actor] = await tx.select().from(admins).where(eq(admins.id, actorId));
      if (!actor?.isActive || !actor.mfaEnabled || actor.role !== 'SUPER_ADMIN') {
        throw new ForbiddenException('Super admin role required');
      }
      const setup = and(eq(challenges.adminId, id), eq(challenges.purpose, 'SETUP'));
      const [invitation] = await tx.select().from(challenges).where(setup).orderBy(desc(challenges.expiresAt)).limit(1);
      if (account.isActive || !invitation || invitation.expiresAt > new Date()) {
        throw new ConflictException('Only expired invitations for inactive invitees can be changed');
      }

      if (operation === 'resend') {
        await tx.delete(challenges).where(setup);
        await this.sendInvitation(tx, account, actorId, 'PLATFORM_ADMIN_INVITATION_RESENT');
        return;
      }
      await tx.delete(challenges).where(eq(challenges.adminId, id));
      await tx.delete(admins).where(eq(admins.id, id));
      await tx.insert(auditLogs).values({
        actorAdminId: actorId, action: 'PLATFORM_ADMIN_INVITATION_DELETED', targetType: 'PLATFORM_ADMIN', targetId: id,
      });
    });
  }

  private async sendInvitation(
    tx: Pick<DatabaseService['db'], 'insert'>, account: AdminAccount, actorId: string, action: string,
  ) {
    const raw = token();
    const expiresAt = after(invitationTtlMs);
    await tx.insert(challenges).values({
      tokenHash: digest(raw), adminId: account.id, purpose: 'SETUP', expiresAt,
    });
    await tx.insert(auditLogs).values({ actorAdminId: actorId, action, targetType: 'PLATFORM_ADMIN', targetId: account.id });
    await this.email.sendPlatformAdminInvitation(account.email, raw, account.firstName, account.role);
    return expiresAt;
  }

  async updateAccount(actorId: string, id: string, input: Partial<Pick<AdminAccount, 'role' | 'isActive'>>) {
    if (input.role === undefined && input.isActive === undefined) {
      throw new BadRequestException('Provide a role or account status');
    }

    return this.db.transaction(async (tx) => {
      // Serialize account governance before checking how many super admins remain.
      await tx.execute(sql`select pg_advisory_xact_lock(94101, 13)`);
      const [actor] = await tx.select().from(admins).where(eq(admins.id, actorId));
      if (!actor?.isActive || !actor.mfaEnabled || actor.role !== 'SUPER_ADMIN') {
        throw new ForbiddenException('Super admin role required');
      }

      const [account] = await tx.select().from(admins).where(eq(admins.id, id)).for('update');
      if (!account) throw new NotFoundException('Platform admin account not found');
      const [invitation] = await tx.select({ purpose: challenges.purpose }).from(challenges)
        .where(and(eq(challenges.adminId, id), eq(challenges.purpose, 'SETUP'))).limit(1);
      if (invitation) throw new ConflictException('The admin must accept their invitation before this account can be changed');

      const role = input.role ?? account.role;
      const isActive = input.isActive ?? account.isActive;
      if (role === account.role && isActive === account.isActive) return adminProfile(account);

      if (account.isActive && account.mfaEnabled && account.role === 'SUPER_ADMIN' && (!isActive || role !== 'SUPER_ADMIN')) {
        const [replacement] = await tx.select({ id: admins.id }).from(admins).where(and(
          sql`${admins.id} <> ${id}`, eq(admins.isActive, true), eq(admins.mfaEnabled, true), eq(admins.role, 'SUPER_ADMIN'),
        )).limit(1);
        if (!replacement) throw new ConflictException('At least one active super admin must remain');
      }

      const now = new Date();
      const [updated] = await tx.update(admins).set({ role, isActive, updatedAt: now }).where(eq(admins.id, id)).returning();
      await tx.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.adminId, id), isNull(sessions.revokedAt)));
      await tx.delete(challenges).where(eq(challenges.adminId, id));
      await tx.insert(auditLogs).values({
        actorAdminId: actorId, action: 'PLATFORM_ADMIN_ACCOUNT_UPDATED', targetType: 'PLATFORM_ADMIN', targetId: id,
        metadata: { previousRole: account.role, role, previouslyActive: account.isActive, isActive },
      });
      return adminProfile(updated);
    });
  }

  async setUserPassword(actorId: string, userId: string, password: string) {
    const passwordHash = await hash(password, { type: argon2id });
    await this.db.transaction(async (tx) => {
      const [actor] = await tx.select().from(admins).where(eq(admins.id, actorId));
      if (!actor?.isActive || !actor.mfaEnabled || actor.role !== 'SUPER_ADMIN') {
        throw new ForbiddenException('Super admin role required');
      }

      const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('update');
      if (!user) throw new NotFoundException('User account not found');

      const now = new Date();
      await tx.update(users).set({ passwordHash, updatedAt: now }).where(eq(users.id, userId));
      await tx.update(refreshTokens).set({ revokedAt: now }).where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
      await tx.update(passwordResetTokens).set({ consumedAt: now }).where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.consumedAt)));
      await tx.insert(auditLogs).values({
        actorAdminId: actorId, action: 'USER_PASSWORD_SET_BY_SUPER_ADMIN', targetType: 'USER', targetId: userId,
      });
    });
  }

  async setOtherAdminPassword(actorId: string, targetAdminId: string, password: string) {
    if (actorId === targetAdminId) {
      throw new BadRequestException('Use password reset to change your own password');
    }
    const passwordHash = await hash(password, { type: argon2id });
    await this.db.transaction(async (tx) => {
      const [actor] = await tx.select().from(admins).where(eq(admins.id, actorId));
      if (!actor?.isActive || !actor.mfaEnabled || actor.role !== 'SUPER_ADMIN') {
        throw new ForbiddenException('Super admin role required');
      }

      const [account] = await tx.select().from(admins).where(eq(admins.id, targetAdminId)).for('update');
      if (!account) throw new NotFoundException('Platform admin account not found');
      const [invitation] = await tx.select({ purpose: challenges.purpose }).from(challenges)
        .where(and(eq(challenges.adminId, targetAdminId), eq(challenges.purpose, 'SETUP'))).limit(1);
      if (invitation) throw new ConflictException('The admin must accept their invitation before this account can be changed');

      const now = new Date();
      await tx.update(admins).set({ passwordHash, updatedAt: now }).where(eq(admins.id, targetAdminId));
      await tx.update(sessions).set({ revokedAt: now }).where(and(eq(sessions.adminId, targetAdminId), isNull(sessions.revokedAt)));
      await tx.delete(challenges).where(eq(challenges.adminId, targetAdminId));
      await tx.insert(auditLogs).values({
        actorAdminId: actorId, action: 'PLATFORM_ADMIN_PASSWORD_SET_BY_SUPER_ADMIN', targetType: 'PLATFORM_ADMIN', targetId: targetAdminId,
      });
    });
  }

  async record(actorAdminId: string, action: string, targetId: string, targetType = 'PLATFORM_ADMIN') {
    await this.db.insert(auditLogs).values({ actorAdminId, action, targetType, targetId });
  }
}
