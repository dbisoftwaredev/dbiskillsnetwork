import { PlatformUsersService } from './platform-users.service';
import {
  PortalUserDirectoryDto, PortalUserDirectoryResponse, PortalUserEmailResponse, PortalUserResponse,
  PortalUserStatsDto, PortalUserStatsResponse, PortalUserStatusDto, PortalUserStatusResponse,
  UpdatePortalUserEmailDto,
} from './portal-user.dto';
import { AdminPageQuery } from './admin-page.dto';
import { Body, CanActivate, Controller, Delete, ExecutionContext, ForbiddenException, Get, Header, HttpCode, DefaultValuePipe, ParseIntPipe, Injectable, Module, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ApiBearerAuth, ApiOkResponse, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { and, count, desc, eq, exists, ilike, inArray, isNotNull, notExists, or, sql } from 'drizzle-orm';
import { AuthModule } from '../auth/auth.module';
import { ForgotPasswordDto, ResetPasswordDto } from '../auth/auth.dto';
import { AuthEmailService } from '../auth/email.service';
import { AuthService } from '../auth/auth.service';
import { readConfig } from '../config';
import { DatabaseService } from '../database';
import { DatabaseModule } from '../database.module';
import { auditLogs, credentialWalletItems, opportunities, organizationVerificationSubmissions, platformAdmins, programCohorts, programEnrollments, programs, sponsorships, talentProfiles, userProfiles, users } from '../schema';
import { AdminAccount, adminProfile, PlatformAdminService, refreshSeconds } from './platform-admin.service';

class PlatformAdminSignInDto extends ForgotPasswordDto {
  @ApiProperty({ writeOnly: true })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

class ChallengeDto {
  @ApiProperty({ writeOnly: true })
  @Matches(/^[\w-]{43}$/)
  challengeToken!: string;

  @ApiProperty({ writeOnly: true })
  @Matches(/^\d{6}$/)
  code!: string;
}

class InviteDto extends ForgotPasswordDto {
  @ApiProperty()
  @Matches(/\S/)
  @MaxLength(80)
  firstName!: string;

  @ApiProperty()
  @Matches(/\S/)
  @MaxLength(80)
  lastName!: string;

  @ApiProperty({ enum: ['DBI_ADMIN', 'SUPER_ADMIN', 'SPONSOR_REPORTER'] })
  @IsIn(['DBI_ADMIN', 'SUPER_ADMIN', 'SPONSOR_REPORTER'])
  role!: AdminAccount['role'];
}

class UpdatePlatformAdminDto {
  @ApiPropertyOptional({ enum: ['DBI_ADMIN', 'SUPER_ADMIN', 'SPONSOR_REPORTER'] })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['DBI_ADMIN', 'SUPER_ADMIN', 'SPONSOR_REPORTER'])
  role?: AdminAccount['role'];

  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}

class SetAdminManagedPasswordDto {
  @ApiProperty({ minLength: 12, maxLength: 128, format: 'password', writeOnly: true })
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}

export interface AdminRequest {
  headers: { authorization?: string; cookie?: string; origin?: string };
  admin: AdminAccount;
}

interface CookieResponse {
  setHeader(name: string, value: string): void;
}

const cookieName = 'dbi_admin_refresh';
const limited = { default: { limit: 8, ttl: 60_000 } };

function refreshCookie(req: AdminRequest) {
  if (req.headers.origin !== readConfig().appOrigin) throw new ForbiddenException('Invalid request origin');
  return req.headers.cookie?.split(';').map((part) => part.trim())
    .find((part) => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1) ?? '';
}

function setCookie(res: CookieResponse, value: string, age: number) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', cookieName + '=' + value
    + '; Path=/api/v1/admin/auth; HttpOnly; SameSite=Strict; Max-Age=' + age + secure);
}

export function canAccessAdminScope(
  role: AdminAccount['role'],
  scope: 'REPORTING' | 'OPERATIONS' | 'SUPER_ADMIN',
): boolean {
  if (scope === 'SUPER_ADMIN') return role === 'SUPER_ADMIN';
  if (scope === 'OPERATIONS') return role === 'SUPER_ADMIN' || role === 'DBI_ADMIN';
  return role === 'SUPER_ADMIN' || role === 'DBI_ADMIN' || role === 'SPONSOR_REPORTER';
}

@Injectable()
export class ReportingAdminGuard implements CanActivate {
  constructor(private readonly service: PlatformAdminService) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException('Admin access token required');
    req.admin = await this.service.getPrincipal(match[1]);
    return true;
  }
}

@Injectable()
export class IsolatedAdminGuard implements CanActivate {
  constructor(private readonly service: PlatformAdminService) {}

  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AdminRequest>();
    const match = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization ?? '');
    if (!match) throw new UnauthorizedException('Admin access token required');
    req.admin = await this.service.getPrincipal(match[1]);
    if (!canAccessAdminScope(req.admin.role, 'OPERATIONS')) {
      throw new ForbiddenException('DBI admin or super admin role required');
    }
    return true;
  }
}

@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    if (!canAccessAdminScope(context.switchToHttp().getRequest<AdminRequest>().admin.role, 'SUPER_ADMIN')) {
      throw new ForbiddenException('Super admin role required');
    }
    return true;
  }
}

@Controller('admin/auth')
@ApiTags('Platform admin authentication')
class AdminAuthController {
  constructor(private readonly service: PlatformAdminService) {}

  @Post('signin')
  @HttpCode(200)
  @Throttle(limited)
  @Header('Cache-Control', 'private, no-store')
  async signIn(@Body() input: PlatformAdminSignInDto, @Res({ passthrough: true }) res: CookieResponse) {
    const result = await this.service.signIn(input.email, input.password);
    if ('challengeToken' in result) return result;
    setCookie(res, result.cookie, refreshSeconds);
    return { accessToken: result.accessToken };
  }

  @Post('mfa/challenge')
  @HttpCode(200)
  @Throttle(limited)
  @Header('Cache-Control', 'private, no-store')
  async challenge(@Body() input: ChallengeDto, @Req() req: AdminRequest, @Res({ passthrough: true }) res: CookieResponse) {
    refreshCookie(req);
    const session = await this.service.completeMfa(input.challengeToken, input.code);
    setCookie(res, session.cookie, refreshSeconds);
    return { accessToken: session.accessToken };
  }

  @Post('refresh')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  async refresh(@Req() req: AdminRequest, @Res({ passthrough: true }) res: CookieResponse) {
    const session = await this.service.refresh(refreshCookie(req));
    setCookie(res, session.cookie, refreshSeconds);
    return { accessToken: session.accessToken };
  }

  @Post('signout')
  @HttpCode(204)
  async signOut(@Req() req: AdminRequest, @Res({ passthrough: true }) res: CookieResponse) {
    await this.service.signOut(refreshCookie(req));
    setCookie(res, '', 0);
  }

  @Get('me')
  @UseGuards(ReportingAdminGuard)
  @ApiBearerAuth()
  @Header('Cache-Control', 'private, no-store')
  me(@Req() req: AdminRequest) {
    return adminProfile(req.admin);
  }

  @Post('password-reset/request')
  @HttpCode(202)
  @Throttle(limited)
  async requestReset(@Body() input: ForgotPasswordDto) {
    await this.service.requestReset(input.email);
    return { message: 'If an eligible account exists, a reset link will be sent.' };
  }

  @Post('password-reset/confirm')
  @HttpCode(204)
  @Throttle(limited)
  confirmReset(@Body() input: ResetPasswordDto) {
    return this.service.finishPassword(input.token, input.password, 'RESET');
  }

  @Post('setup')
  @HttpCode(204)
  @Throttle(limited)
  setup(@Body() input: ResetPasswordDto) {
    return this.service.finishPassword(input.token, input.password, 'SETUP');
  }
}

@Controller('admin')
@ApiTags('Platform admin account management')
@ApiBearerAuth()
@UseGuards(IsolatedAdminGuard, SuperAdminGuard)
class AdminAccountsController {
  constructor(
    private readonly service: PlatformAdminService,
    private readonly database: DatabaseService,
    private readonly auth: AuthService,
  ) {}

  @Get('admins')
  @Header('Cache-Control', 'private, no-store')
  list(@Query() page: AdminPageQuery) {
    return this.service.list(page.offset, page.limit);
  }

  @Post('admins')
  @Throttle(limited)
  invite(@Req() req: AdminRequest, @Body() input: InviteDto) {
    return this.service.invite(req.admin, input);
  }

  @Patch('admins/:id')
  @Header('Cache-Control', 'private, no-store')
  updateAdmin(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() input: UpdatePlatformAdminDto) {
    return this.service.updateAccount(req.admin.id, id, input);
  }

  @Post('admins/:id/invitation/resend')
  @HttpCode(204)
  @Throttle(limited)
  resendInvitation(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.manageExpiredInvitation(request.admin.id, id, 'resend');
  }

  @Delete('admins/:id/invitation')
  @HttpCode(204)
  @Throttle(limited)
  deleteInvitation(@Req() request: AdminRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.manageExpiredInvitation(request.admin.id, id, 'delete');
  }

  @Post('admins/:id/password-reset')
  @HttpCode(202)
  @Throttle(limited)
  resetAdmin(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.resetAnother(req.admin, id);
  }

  @Post('admins/:id/password')
  @HttpCode(204)
  @Throttle(limited)
  @Header('Cache-Control', 'private, no-store')
  setAdminPassword(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() input: SetAdminManagedPasswordDto) {
    return this.service.setOtherAdminPassword(req.admin.id, id, input.password);
  }

  @Get('users')
  @Header('Cache-Control', 'private, no-store')
  findUser(
    @Query('email') email?: string,
    @Query('q') q?: string,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) limit = 10,
  ) {
    const cleanEmail = email?.trim().toLowerCase();
    const cleanQuery = q?.trim();
    if (!cleanEmail && (!cleanQuery || cleanQuery.length < 2)) {
      return [];
    }

    const take = Math.max(1, Math.min(limit, 20));
    const base = this.database.db
      .select({
        id: users.id,
        email: users.email,
        accountType: users.accountType,
        displayName: userProfiles.displayName,
        handle: talentProfiles.handle,
        state: userProfiles.state,
        lga: userProfiles.lga,
      })
      .from(users)
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .leftJoin(talentProfiles, eq(talentProfiles.userId, users.id));

    if (cleanQuery && cleanQuery.length >= 2) {
      const pattern = `%${cleanQuery}%`;
      return base
        .where(
          or(
            ilike(users.email, pattern),
            ilike(sql`${users.id}::text`, pattern),
            ilike(talentProfiles.handle, pattern),
            ilike(userProfiles.displayName, pattern),
            ilike(userProfiles.firstName, pattern),
            ilike(userProfiles.surname, pattern),
            ilike(userProfiles.state, pattern),
            ilike(userProfiles.lga, pattern),
          ),
        )
        .orderBy(users.email)
        .limit(take);
    }

    return base.where(eq(users.email, cleanEmail!)).limit(1);
  }

  @Post('users/:id/password-reset')
  @HttpCode(202)
  @Throttle(limited)
  async resetUser(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string) {
    const [user] = await this.database.db.select({ email: users.email }).from(users).where(eq(users.id, id));
    if (user) {
      await this.auth.forgotPassword(user.email);
      await this.service.record(req.admin.id, 'USER_RESET_REQUESTED', id, 'USER');
    }
  }

  @Post('users/:id/password')
  @HttpCode(204)
  @Throttle(limited)
  @Header('Cache-Control', 'private, no-store')
  setUserPassword(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() input: SetAdminManagedPasswordDto) {
    return this.service.setUserPassword(req.admin.id, id, input.password);
  }
}

export class AdminTalentsQuery extends AdminPageQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @ApiPropertyOptional({ enum: ['yes', 'no'] })
  @IsOptional()
  @IsIn(['yes', 'no'])
  sponsored?: 'yes' | 'no';
}

@Controller('admin')
@ApiTags('DBI Admin')
@ApiBearerAuth()
@UseGuards(ReportingAdminGuard)
class OperationalOverviewController {
  constructor(private readonly database: DatabaseService) {}

  @Get('overview')
  @Header('Cache-Control', 'private, no-store')
  async overview() {
    const db = this.database.db;
    const [talentsCount, organization, rpl, pledged, activeSponsors, activePrograms, activeCohorts, activeOpportunities] = await Promise.all([
      db.select({ total: count() }).from(users).where(eq(users.accountType, 'TALENT')),
      db.select({ total: count() }).from(organizationVerificationSubmissions).where(eq(organizationVerificationSubmissions.decision, 'PENDING')),
      db.select({ total: count() }).from(credentialWalletItems).where(eq(credentialWalletItems.rplStatus, 'PENDING')),
      db.select({ total: count() }).from(sponsorships).where(eq(sponsorships.status, 'PLEDGED')),
      db.select({ total: count() }).from(sponsorships).where(eq(sponsorships.status, 'ACTIVE')),
      db.select({ total: count() }).from(programs).where(eq(programs.isActive, true)),
      db.select({ total: count() }).from(programCohorts).where(eq(programCohorts.status, 'ACTIVE')),
      db.select({ total: count() }).from(opportunities).where(eq(opportunities.isActive, true)),
    ]);
    return {
      signedUpTalents: talentsCount[0].total,
      organizationVerifications: organization[0].total, rplVerifications: rpl[0].total,
      pledgedSponsorships: pledged[0].total, activeSponsorships: activeSponsors[0].total,
      activePrograms: activePrograms[0].total, activeCohorts: activeCohorts[0].total,
      activeOpportunities: activeOpportunities[0].total,
    };
  }

  @Get('talents')
  @Header('Cache-Control', 'private, no-store')
  async talents(@Query() page: AdminTalentsQuery) {
    const db = this.database.db;
    const cleanQuery = page.q?.trim();
    const sponsored = page.sponsored;
    const pattern = cleanQuery && cleanQuery.length >= 1 ? `%${cleanQuery.replace(/^@/, '')}%` : null;

    const hasSponsorshipExpr = exists(
      db
        .select({ id: programEnrollments.id })
        .from(programEnrollments)
        .where(and(eq(programEnrollments.userId, users.id), isNotNull(programEnrollments.sponsorshipId))),
    );
    const noSponsorshipExpr = notExists(
      db
        .select({ id: programEnrollments.id })
        .from(programEnrollments)
        .where(and(eq(programEnrollments.userId, users.id), isNotNull(programEnrollments.sponsorshipId))),
    );

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        createdAt: users.createdAt,
        displayName: userProfiles.displayName,
        state: userProfiles.state,
        lga: userProfiles.lga,
        handle: talentProfiles.handle,
      })
      .from(users)
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .leftJoin(talentProfiles, eq(talentProfiles.userId, users.id))
      .where(
        and(
          eq(users.accountType, 'TALENT'),
          pattern
            ? or(
                ilike(users.email, pattern),
                ilike(talentProfiles.handle, pattern),
                ilike(userProfiles.displayName, pattern),
                ilike(userProfiles.firstName, pattern),
                ilike(userProfiles.surname, pattern),
                ilike(userProfiles.state, pattern),
                ilike(userProfiles.lga, pattern),
              )
            : undefined,
          sponsored === 'yes' ? hasSponsorshipExpr : sponsored === 'no' ? noSponsorshipExpr : undefined,
        ),
      )
      .orderBy(desc(users.createdAt), desc(users.id))
      .limit(page.limit)
      .offset(page.offset);

    if (rows.length === 0) return [];

    const userIds = rows.map((r) => r.id);
    const enrollmentRows = await db
      .select({
        userId: programEnrollments.userId,
        enrollmentId: programEnrollments.id,
        status: programEnrollments.status,
        cohortId: programCohorts.id,
        cohortTitle: programCohorts.title,
        programId: programs.id,
        programSlug: programs.slug,
        programTitle: programs.title,
        sponsorshipId: sponsorships.id,
        sponsorName: sponsorships.sponsorName,
        sponsorStatus: sponsorships.status,
      })
      .from(programEnrollments)
      .innerJoin(programCohorts, eq(programEnrollments.cohortId, programCohorts.id))
      .innerJoin(programs, eq(programCohorts.programId, programs.id))
      .leftJoin(sponsorships, eq(programEnrollments.sponsorshipId, sponsorships.id))
      .where(inArray(programEnrollments.userId, userIds));

    const coursesByUser = new Map<
      string,
      Array<{
        enrollmentId: string;
        cohortId: string;
        cohortTitle: string;
        programId: string;
        programSlug: string;
        programTitle: string;
        status: string;
      }>
    >();
    const sponsorsByUser = new Map<string, Map<string, { sponsorshipId: string; sponsorName: string; status: string }>>();

    for (const row of enrollmentRows) {
      const courseList = coursesByUser.get(row.userId) ?? [];
      courseList.push({
        enrollmentId: row.enrollmentId,
        cohortId: row.cohortId,
        cohortTitle: row.cohortTitle,
        programId: row.programId,
        programSlug: row.programSlug,
        programTitle: row.programTitle,
        status: row.status,
      });
      coursesByUser.set(row.userId, courseList);

      if (row.sponsorshipId && row.sponsorName && row.sponsorStatus) {
        const sponsorMap = sponsorsByUser.get(row.userId) ?? new Map();
        sponsorMap.set(row.sponsorshipId, {
          sponsorshipId: row.sponsorshipId,
          sponsorName: row.sponsorName,
          status: row.sponsorStatus,
        });
        sponsorsByUser.set(row.userId, sponsorMap);
      }
    }

    return rows.map((row) => {
      const courses = coursesByUser.get(row.id) ?? [];
      const sponsors = Array.from(sponsorsByUser.get(row.id)?.values() ?? []);
      return {
        ...row,
        courseCount: courses.length,
        courses,
        sponsors,
      };
    });
  }

  @Get('audit-logs')
  @UseGuards(SuperAdminGuard)
  @Header('Cache-Control', 'private, no-store')
  audit(
    @Query('action') action?: string,
    @Query('targetType') targetType?: string,
    @Query('offset', new DefaultValuePipe(0), ParseIntPipe) offset = 0,
  ) {
    return this.database.db.select({
      id: auditLogs.id,
      actorUserId: auditLogs.actorUserId,
      actorAdminId: auditLogs.actorAdminId,
      actorName: sql<string | null>`coalesce(nullif(trim(concat(${platformAdmins.firstName}, ' ', ${platformAdmins.lastName})), ''), ${userProfiles.displayName})`,
      actorEmail: sql<string | null>`coalesce(${platformAdmins.email}, ${users.email})`,
      action: auditLogs.action,
      targetType: auditLogs.targetType,
      targetId: auditLogs.targetId,
      createdAt: auditLogs.createdAt,
      metadata: sql<Record<string, unknown> | null>`case when ${auditLogs.action} = 'PLATFORM_ADMIN_ACCOUNT_UPDATED'
        then jsonb_build_object('previousRole', ${auditLogs.metadata}->'previousRole', 'role', ${auditLogs.metadata}->'role',
          'previouslyActive', ${auditLogs.metadata}->'previouslyActive', 'isActive', ${auditLogs.metadata}->'isActive')
        when ${auditLogs.action} in ('PORTAL_USER_SUSPENDED', 'PORTAL_USER_RESTORED')
        then jsonb_build_object('reason', ${auditLogs.metadata}->'reason')
        else null end`,
    }).from(auditLogs)
      .leftJoin(platformAdmins, eq(auditLogs.actorAdminId, platformAdmins.id))
      .leftJoin(users, eq(auditLogs.actorUserId, users.id))
      .leftJoin(userProfiles, eq(auditLogs.actorUserId, userProfiles.userId))
      .where(and(
        action ? eq(auditLogs.action, action) : undefined,
        targetType ? eq(auditLogs.targetType, targetType) : undefined,
      )).orderBy(desc(auditLogs.createdAt), desc(auditLogs.id)).limit(50).offset(Math.max(0, Math.min(offset, 10000)));
  }
}

@Controller('admin')
@ApiTags('Platform Admin Users')
@ApiBearerAuth()
@UseGuards(IsolatedAdminGuard, SuperAdminGuard)
class PortalUsersController {
  constructor(private readonly users: PlatformUsersService) {}

  @Get('users/directory')
  @ApiOkResponse({ type: PortalUserDirectoryResponse })
  @Header('Cache-Control', 'private, no-store')
  directory(@Query() query: PortalUserDirectoryDto) {
    return this.users.directory(query);
  }

  @Get('users/:id')
  @ApiOkResponse({ type: PortalUserResponse })
  @Header('Cache-Control', 'private, no-store')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.detail(id);
  }

  @Get('user-stats')
  @ApiOkResponse({ type: PortalUserStatsResponse })
  @Header('Cache-Control', 'private, no-store')
  stats(@Query() query: PortalUserStatsDto) {
    return this.users.stats(query.from, query.through);
  }

  @Patch('users/:id/status')
  @ApiOkResponse({ type: PortalUserStatusResponse })
  @Header('Cache-Control', 'private, no-store')
  @Throttle(limited)
  setStatus(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: PortalUserStatusDto) {
    return this.users.setStatus(req.admin.id, id, body.suspended, body.reason.trim());
  }

  @Patch('users/:id/email')
  @ApiOkResponse({ type: PortalUserEmailResponse })
  @Header('Cache-Control', 'private, no-store')
  @Throttle(limited)
  updateEmail(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: UpdatePortalUserEmailDto) {
    return this.users.updateEmail(req.admin.id, id, body.email);
  }
}

@Module({
  imports: [DatabaseModule, AuthModule, JwtModule.register({})],
  providers: [PlatformUsersService, PlatformAdminService, AuthEmailService, ReportingAdminGuard, IsolatedAdminGuard, SuperAdminGuard],
  exports: [ReportingAdminGuard, IsolatedAdminGuard, SuperAdminGuard, PlatformAdminService],
  controllers: [AdminAuthController, AdminAccountsController, OperationalOverviewController, PortalUsersController],
})
export class PlatformAdminModule {}
