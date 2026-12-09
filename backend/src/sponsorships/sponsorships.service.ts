import { canChangeEnrollment, SEAT_STATUSES } from '../programs/enrollment.policy';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../database';
import { validateNigerianStateAndLga } from '../locations/data/nigeria-states-lgas.data';
import { ProgramsService } from '../programs/programs.service';
import {
  auditLogs,
  organizationMembers,
  organizations,
  programCohorts,
  programEnrollments,
  programs,
  sponsorshipPrograms,
  sponsorships,
  userProfiles,
  users,
} from '../schema';
import {
  AddSponsoredCandidateDto,
  ConfirmSponsorshipPaymentDto,
  CreateSponsorshipDto,
  UpdateSponsorVisibilityDto,
  UpdateSponsoredCandidateDto,
} from './sponsorships.dto';

const SEEDED_SHOWCASE_SLUG = 'legacy-of-traditions';
const ADMIN_PLEDGE_ACTION = 'SPONSORSHIP_CREATED_BY_ADMIN';

export function formatSponsorAttribution(sponsorship: {
  id: string;
  sponsorName: string;
  sponsorType: string;
  sponsorVisibilityEnabled: boolean;
}) {
  if (!sponsorship.sponsorVisibilityEnabled) {
    return {
      sponsorshipId: sponsorship.id,
      sponsorName: 'Sponsored (Private)',
      sponsorType: 'PRIVATE',
      visible: false,
    };
  }
  return {
    sponsorshipId: sponsorship.id,
    sponsorName: sponsorship.sponsorName,
    sponsorType: sponsorship.sponsorType,
    visible: true,
  };
}

@Injectable()
export class SponsorshipService {
  constructor(
    private readonly dbService: DatabaseService,
    private readonly programsService: ProgramsService,
    private readonly audit: AuditService,
  ) {}

  async create(actor: string | { adminId: string }, input: CreateSponsorshipDto) {
    await this.programsService.ensureSeeded();
    const sponsorName = input.sponsorName.trim();
    if (sponsorName.length < 2) throw new BadRequestException('Sponsor name is required');
    const actorIdentity = typeof actor === 'string' ? { actorUserId: actor } : { actorAdminId: actor.adminId };

    const uniqueProgramIds = Array.from(new Set(input.programIds));
    const foundPrograms = await this.dbService.db
      .select({ id: programs.id, title: programs.title })
      .from(programs)
      .where(inArray(programs.id, uniqueProgramIds));
    if (foundPrograms.length !== uniqueProgramIds.length) {
      throw new BadRequestException('One or more programIds are invalid');
    }

    if (input.organizationId) {
      const [org] = await this.dbService.db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, input.organizationId))
        .limit(1);
      if (!org) {
        throw new NotFoundException('Organization not found');
      }
    }

    const loc = validateNigerianStateAndLga(input.targetState, input.targetLga);
    if (loc.error) {
      throw new BadRequestException(loc.error);
    }
    const slugPrefix = sponsorName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 60);
    const slug = `${slugPrefix || 'sponsorship'}-${randomUUID()}`;

    const created = await this.dbService.db.transaction(async (tx) => {
      const [sponsorship] = await tx
        .insert(sponsorships)
        .values({
          slug,
          sponsorName,
          sponsorType: input.sponsorType,
          organizationId: input.organizationId ?? null,
          ownerUserId: typeof actor === 'string' ? actor : null,
          amountNgn: input.amountNgn,
          targetState: loc.state ?? null,
          targetLga: loc.lga ?? null,
          targetLocationLabel: input.targetLocationLabel?.trim() ?? loc.lga ?? loc.state ?? null,
          targetBeneficiaries: input.targetBeneficiaries,
          ageRangeLabel: input.ageRangeLabel?.trim() ?? null,
          programCount: uniqueProgramIds.length,
          sponsorVisibilityEnabled: input.sponsorVisibilityEnabled ?? true,
          isShowcase: false,
          status: 'PLEDGED',
          notes: input.notes?.trim() ?? null,
        })
        .returning();

      await tx.insert(sponsorshipPrograms).values(
        uniqueProgramIds.map((programId) => ({
          sponsorshipId: sponsorship.id,
          programId,
        })),
      );

      await this.audit.record({
        ...actorIdentity,
        action: typeof actor === 'string' ? 'SPONSORSHIP_PLEDGED' : ADMIN_PLEDGE_ACTION,
        targetType: 'SPONSORSHIP',
        targetId: sponsorship.id,
        metadata: { sponsorName, amountNgn: sponsorship.amountNgn, programIds: uniqueProgramIds },
      }, tx);

      return sponsorship;
    });

    return {
      ...created,
      programIds: uniqueProgramIds,
    };
  }

  async getShowcase() {

    const showcaseRows = await this.dbService.db
      .select()
      .from(sponsorships)
      .where(and(
        eq(sponsorships.isShowcase, true),
        eq(sponsorships.status, 'ACTIVE'),
        isNotNull(sponsorships.confirmedByAdminId),
        ne(sponsorships.slug, SEEDED_SHOWCASE_SLUG),
      ))
      .orderBy(desc(sponsorships.createdAt));

    const items = await Promise.all(showcaseRows.map((row) => this.buildImpactSummary(row, true)));

    return {
      total: items.length,
      items,
    };
  }

  async getImpactReport(actor: string | { adminId: string }, sponsorshipId: string) {

    const sponsorship = await this.getSponsorshipOrThrow(sponsorshipId);
    if (typeof actor === 'string') await this.assertCanManageSponsorship(actor, sponsorship);

    return this.buildImpactSummary(sponsorship);
  }

  listForAdmin(status?: string, offset = 0, limit = 100) {
    return this.dbService.db.select({
      id: sponsorships.id, sponsorName: sponsorships.sponsorName, status: sponsorships.status,
      amountNgn: sponsorships.amountNgn, isShowcase: sponsorships.isShowcase,
    }).from(sponsorships).where(status ? sql`${sponsorships.status}::text = ${status}` : undefined)
      .orderBy(desc(sponsorships.createdAt), sponsorships.id).limit(limit).offset(offset);
  }

  async confirmPayment(adminId: string, sponsorshipId: string, input: ConfirmSponsorshipPaymentDto) {
    const reference = input.paymentReference?.trim();
    if (!reference) throw new BadRequestException('Payment reference is required');
    return this.dbService.db.transaction(async (tx) => {
      const [sponsorship] = await tx.select().from(sponsorships).where(eq(sponsorships.id, sponsorshipId)).for('update');
      if (!sponsorship) throw new NotFoundException('Sponsorship not found');
      if (sponsorship.status === 'ACTIVE' && sponsorship.paymentReference === reference
        && (input.notes === undefined || input.notes.trim() === sponsorship.notes)) return sponsorship;
      if (sponsorship.status !== 'PLEDGED' || sponsorship.isShowcase) {
        throw new ConflictException('Only a pledged sponsorship can be activated');
      }
      const now = new Date();
      const [updated] = await tx.update(sponsorships).set({
        status: 'ACTIVE', paymentReference: reference, confirmedByAdminId: adminId,
        confirmedAt: now, notes: input.notes?.trim() ?? sponsorship.notes, updatedAt: now,
      }).where(eq(sponsorships.id, sponsorshipId)).returning();
      await this.audit.record({
        actorAdminId: adminId, action: 'SPONSORSHIP_PAYMENT_CONFIRMED', targetType: 'SPONSORSHIP',
        targetId: sponsorshipId,
      }, tx);
      return updated;
    });
  }

  async updateShowcase(adminId: string, sponsorshipId: string, publish: boolean) {
    return this.dbService.db.transaction(async (tx) => {
      const [sponsorship] = await tx.select().from(sponsorships).where(eq(sponsorships.id, sponsorshipId)).for('update');
      if (!sponsorship) throw new NotFoundException('Sponsorship not found');
      if (publish) {
        const [creation] = await tx.select({ id: auditLogs.id }).from(auditLogs).where(and(
          eq(auditLogs.targetType, 'SPONSORSHIP'),
          eq(auditLogs.targetId, sponsorshipId),
          eq(auditLogs.action, ADMIN_PLEDGE_ACTION),
          isNotNull(auditLogs.actorAdminId),
        )).limit(1);
        if (!creation || sponsorship.status !== 'ACTIVE' || !sponsorship.confirmedByAdminId
          || sponsorship.slug === SEEDED_SHOWCASE_SLUG) {
          throw new ConflictException('Only an admin-created sponsorship with confirmed payment can be published');
        }
      }

      if (sponsorship.isShowcase === publish) return sponsorship;
      const [updated] = await tx.update(sponsorships).set({ isShowcase: publish, updatedAt: new Date() })
        .where(eq(sponsorships.id, sponsorshipId)).returning();
      await this.audit.record({
        actorAdminId: adminId,
        action: publish ? 'SPONSORSHIP_SHOWCASE_PUBLISHED' : 'SPONSORSHIP_SHOWCASE_UNPUBLISHED',
        targetType: 'SPONSORSHIP',
        targetId: sponsorshipId,
      }, tx);
      return updated;
    });
  }

  async listCandidates(actor: string | { adminId: string }, sponsorshipId: string) {
    const sponsorship = await this.getSponsorshipOrThrow(sponsorshipId);
    if (typeof actor === 'string') await this.assertCanManageSponsorship(actor, sponsorship);

    const rows = await this.dbService.db
      .select({
        enrollmentId: programEnrollments.id,
        status: programEnrollments.status,
        ageBand: programEnrollments.ageBand,
        notes: programEnrollments.notes,
        enrolledAt: programEnrollments.enrolledAt,
        completedAt: programEnrollments.completedAt,
        cohortId: programCohorts.id,
        cohortTitle: programCohorts.title,
        programId: programs.id,
        programTitle: programs.title,
        userId: users.id,
        displayName: userProfiles.displayName,
        email: users.email,
        state: userProfiles.state,
        lga: userProfiles.lga,
      })
      .from(programEnrollments)
      .innerJoin(programCohorts, eq(programEnrollments.cohortId, programCohorts.id))
      .innerJoin(programs, eq(programCohorts.programId, programs.id))
      .innerJoin(users, eq(programEnrollments.userId, users.id))
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(eq(programEnrollments.sponsorshipId, sponsorshipId))
      .orderBy(desc(programEnrollments.enrolledAt));

    return {
      sponsorshipId: sponsorship.id,
      sponsorName: sponsorship.sponsorName,
      sponsorVisibilityEnabled: sponsorship.sponsorVisibilityEnabled,
      total: rows.length,
      candidates: rows,
    };
  }

  async addCandidate(actor: string | { adminId: string }, sponsorshipId: string, input: AddSponsoredCandidateDto) {
    if (!input.userId && !input.email) {
      throw new BadRequestException('Either userId or email is required');
    }

    const sponsorship = await this.getSponsorshipOrThrow(sponsorshipId);
    if (typeof actor === 'string') await this.assertCanManageSponsorship(actor, sponsorship);

    const [cohort] = await this.dbService.db
      .select()
      .from(programCohorts)
      .where(eq(programCohorts.id, input.cohortId))
      .limit(1);
    if (!cohort) {
      throw new NotFoundException('Cohort not found');
    }

    const [linkedProgram] = await this.dbService.db
      .select({ id: sponsorshipPrograms.id })
      .from(sponsorshipPrograms)
      .where(
        and(
          eq(sponsorshipPrograms.sponsorshipId, sponsorshipId),
          eq(sponsorshipPrograms.programId, cohort.programId),
        ),
      )
      .limit(1);
    if (!linkedProgram) {
      throw new BadRequestException('Selected cohort does not belong to a program covered by this sponsorship');
    }

    const [targetUser] = await this.dbService.db
      .select({ id: users.id })
      .from(users)
      .where(input.userId ? eq(users.id, input.userId) : sql`lower(${users.email}) = ${input.email!.trim().toLowerCase()}`)
      .limit(1);
    if (!targetUser) {
      throw new NotFoundException('Candidate user not found');
    }

    const [existing] = await this.dbService.db
      .select({
        id: programEnrollments.id,
        sponsorshipId: programEnrollments.sponsorshipId,
        notes: programEnrollments.notes,
        enrolledAt: programEnrollments.enrolledAt,
      })
      .from(programEnrollments)
      .where(and(eq(programEnrollments.cohortId, input.cohortId), eq(programEnrollments.userId, targetUser.id)))
      .limit(1);

    if (existing) {
      if (existing.sponsorshipId !== null) {
        throw new ConflictException('Candidate is already sponsored in this cohort');
      }
      const linkedIndicator = `Linked to sponsorship from existing un-sponsored enrollment (${existing.enrolledAt.toISOString().slice(0, 10)}); review for external refund if applicable.`;
      const combinedNotes = [existing.notes, input.notes?.trim(), linkedIndicator].filter(Boolean).join(' | ').slice(0, 500);
      const [linked] = await this.dbService.db
        .update(programEnrollments)
        .set({
          sponsorshipId,
          ...(input.ageBand !== undefined && { ageBand: input.ageBand.trim() || null }),
          notes: combinedNotes,
        })
        .where(eq(programEnrollments.id, existing.id))
        .returning();

      await this.audit.record({
        ...(typeof actor === 'string' ? { actorUserId: actor } : { actorAdminId: actor.adminId }),
        action: 'SPONSORED_CANDIDATE_LINKED',
        targetType: 'PROGRAM_ENROLLMENT',
        targetId: linked.id,
        metadata: {
          sponsorshipId,
          cohortId: input.cohortId,
          candidateUserId: targetUser.id,
          linkedFromSelfEnrollment: true,
        },
      });
      return linked;
    }

    const [enrollment] = await this.dbService.db
      .insert(programEnrollments)
      .values({
        cohortId: input.cohortId,
        userId: targetUser.id,
        sponsorshipId,
        status: 'PENDING_APPROVAL',
        ageBand: input.ageBand?.trim() ?? null,
        notes: input.notes?.trim() ?? null,
      })
      .returning();

    await this.audit.record({
      ...(typeof actor === 'string' ? { actorUserId: actor } : { actorAdminId: actor.adminId }),
      action: 'SPONSORED_CANDIDATE_ADDED',
      targetType: 'PROGRAM_ENROLLMENT',
      targetId: enrollment.id,
      metadata: {
        sponsorshipId,
        cohortId: input.cohortId,
        candidateUserId: targetUser.id,
      },
    });

    return enrollment;
  }

  async updateCandidate(
    actor: string | { adminId: string },
    sponsorshipId: string,
    enrollmentId: string,
    input: UpdateSponsoredCandidateDto,
  ) {
    const sponsorship = await this.getSponsorshipOrThrow(sponsorshipId);
    if (typeof actor === 'string') await this.assertCanManageSponsorship(actor, sponsorship);

    const [existing] = await this.dbService.db
      .select()
      .from(programEnrollments)
      .where(and(eq(programEnrollments.id, enrollmentId), eq(programEnrollments.sponsorshipId, sponsorshipId)))
      .limit(1);
    if (!existing) {
      throw new NotFoundException('Sponsored candidate enrollment not found');
    }

    if (existing.status === input.status) return existing;
    if (!SEAT_STATUSES.some(status => status === existing.status) || !canChangeEnrollment(existing.status, input.status)) {
      throw new ConflictException('Platform Admin approval is required before changing attendance status');
    }

    const [updated] = await this.dbService.db
      .update(programEnrollments)
      .set({
        status: input.status,
        completedAt: input.status === 'COMPLETED' ? new Date() : existing.completedAt,
      })
      .where(and(eq(programEnrollments.id, enrollmentId), eq(programEnrollments.status, existing.status)))
      .returning();

    if (!updated) throw new ConflictException('Platform Admin must approve enrollment before attendance status can change');

    await this.audit.record({
      ...(typeof actor === 'string' ? { actorUserId: actor } : { actorAdminId: actor.adminId }),
      action: 'SPONSORED_CANDIDATE_UPDATED',
      targetType: 'PROGRAM_ENROLLMENT',
      targetId: enrollmentId,
      metadata: {
        sponsorshipId,
        status: input.status,
      },
    });

    return updated;
  }

  async updateVisibility(actor: string | { adminId: string }, sponsorshipId: string, input: UpdateSponsorVisibilityDto) {
    const sponsorship = await this.getSponsorshipOrThrow(sponsorshipId);
    if (typeof actor === 'string') await this.assertCanManageSponsorship(actor, sponsorship);

    const [updated] = await this.dbService.db
      .update(sponsorships)
      .set({
        sponsorVisibilityEnabled: input.sponsorVisibilityEnabled,
        updatedAt: new Date(),
      })
      .where(eq(sponsorships.id, sponsorshipId))
      .returning();

    await this.audit.record({
      ...(typeof actor === 'string' ? { actorUserId: actor } : { actorAdminId: actor.adminId }),
      action: 'SPONSOR_VISIBILITY_UPDATED',
      targetType: 'SPONSORSHIP',
      targetId: sponsorshipId,
      metadata: {
        sponsorVisibilityEnabled: input.sponsorVisibilityEnabled,
      },
    });

    return updated;
  }

  async getMySponsors(userId: string) {
    const rows = await this.dbService.db
      .select({
        enrollmentId: programEnrollments.id,
        enrollmentStatus: programEnrollments.status,
        enrolledAt: programEnrollments.enrolledAt,
        cohortTitle: programCohorts.title,
        programTitle: programs.title,
        sponsorshipId: sponsorships.id,
        sponsorName: sponsorships.sponsorName,
        sponsorType: sponsorships.sponsorType,
        sponsorVisibilityEnabled: sponsorships.sponsorVisibilityEnabled,
      })
      .from(programEnrollments)
      .innerJoin(programCohorts, eq(programEnrollments.cohortId, programCohorts.id))
      .innerJoin(programs, eq(programCohorts.programId, programs.id))
      .innerJoin(sponsorships, eq(programEnrollments.sponsorshipId, sponsorships.id))
      .where(eq(programEnrollments.userId, userId))
      .orderBy(desc(programEnrollments.enrolledAt));

    return {
      total: rows.length,
      items: rows.map((row) => ({
        enrollmentId: row.enrollmentId,
        enrollmentStatus: row.enrollmentStatus,
        enrolledAt: row.enrolledAt,
        cohortTitle: row.cohortTitle,
        programTitle: row.programTitle,
        sponsor: formatSponsorAttribution({
          id: row.sponsorshipId,
          sponsorName: row.sponsorName,
          sponsorType: row.sponsorType,
          sponsorVisibilityEnabled: row.sponsorVisibilityEnabled,
        }),
      })),
    };
  }

  private async buildImpactSummary(sponsorship: typeof sponsorships.$inferSelect, publicShowcase = false) {
    const linkedPrograms = await this.dbService.db
      .select({
        id: programs.id,
        slug: programs.slug,
        title: programs.title,
      })
      .from(sponsorshipPrograms)
      .innerJoin(programs, eq(sponsorshipPrograms.programId, programs.id))
      .where(eq(sponsorshipPrograms.sponsorshipId, sponsorship.id));

    const enrollments = await this.dbService.db
      .select({
        status: programEnrollments.status,
        ageBand: programEnrollments.ageBand,
      })
      .from(programEnrollments)
      .where(and(eq(programEnrollments.sponsorshipId, sponsorship.id), inArray(programEnrollments.status, SEAT_STATUSES)));

    const ageBandBreakdown: Record<string, number> = {};
    let completedCount = 0;
    for (const row of enrollments) {
      if (row.status === 'COMPLETED') completedCount += 1;
      const band = row.ageBand ?? 'Unspecified';
      ageBandBreakdown[band] = (ageBandBreakdown[band] ?? 0) + 1;
    }

    return {
      id: sponsorship.id,
      slug: sponsorship.slug,
      sponsorName: sponsorship.sponsorName,
      sponsorType: sponsorship.sponsorType,
      status: sponsorship.status,
      amountNgn: sponsorship.amountNgn,
      targetState: sponsorship.targetState,
      targetLga: sponsorship.targetLga,
      targetLocationLabel: sponsorship.targetLocationLabel,
      targetBeneficiaries: sponsorship.targetBeneficiaries,
      ageRangeLabel: sponsorship.ageRangeLabel,
      programCount: linkedPrograms.length || sponsorship.programCount,
      sponsorVisibilityEnabled: sponsorship.sponsorVisibilityEnabled,
      isShowcase: sponsorship.isShowcase,
      ...(!publicShowcase && { paymentReference: sponsorship.paymentReference }),
      confirmedAt: sponsorship.confirmedAt,
      programs: linkedPrograms,
      metrics: {
        enrolledCount: enrollments.length >= 10 && (completedCount === 0 || completedCount === enrollments.length
          || (completedCount >= 10 && enrollments.length - completedCount >= 10)) ? enrollments.length : null,
        completedCount: completedCount >= 10 && enrollments.length - completedCount >= 10 ? completedCount : null,
        ageBandBreakdown: !publicShowcase && Object.values(ageBandBreakdown).every((size) => size >= 10) ? ageBandBreakdown : {},
      },
    };
  }

  private async getSponsorshipOrThrow(sponsorshipId: string) {
    const [row] = await this.dbService.db
      .select()
      .from(sponsorships)
      .where(eq(sponsorships.id, sponsorshipId))
      .limit(1);
    if (!row) {
      throw new NotFoundException('Sponsorship not found');
    }
    return row;
  }

  private async assertCanManageSponsorship(
    actorUserId: string,
    sponsorship: typeof sponsorships.$inferSelect,
  ) {
    const [actor] = await this.dbService.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, actorUserId))
      .limit(1);

    if (!actor) {
      throw new ForbiddenException('Authenticated user not found');
    }

    if (sponsorship.ownerUserId && sponsorship.ownerUserId === actorUserId) {
      return;
    }

    if (sponsorship.organizationId) {
      const [membership] = await this.dbService.db
        .select({ id: organizationMembers.id })
        .from(organizationMembers)
        .where(
          and(
            eq(organizationMembers.organizationId, sponsorship.organizationId),
            eq(organizationMembers.userId, actorUserId),
          ),
        )
        .limit(1);
      if (membership) {
        return;
      }
    }

    throw new ForbiddenException('You do not have permission to manage this sponsorship');
  }
}
