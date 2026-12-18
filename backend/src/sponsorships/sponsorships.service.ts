import { canChangeEnrollment, SEAT_STATUSES } from '../programs/enrollment.policy';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, inArray, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';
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
  BulkAddSponsoredCandidatesDto,
  ConfirmSponsorshipPaymentDto,
  CreateSponsorshipDto,
  UpdateSponsorshipDto,
  UpdateSponsorVisibilityDto,
  UpdateSponsoredCandidateDto,
} from './sponsorships.dto';

const SEEDED_SHOWCASE_SLUG = 'legacy-of-traditions';
const ADMIN_PLEDGE_ACTION = 'SPONSORSHIP_CREATED_BY_ADMIN';
const BILLING_ROLES = ['OWNER', 'ADMIN'] as const;

function documentNumber(kind: 'INV' | 'RCT', date: Date, id: string) {
  return ['DBI', kind, date.getUTCFullYear(), id.replaceAll('-', '').toUpperCase()].join('-');
}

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
      if (typeof actor === 'string' && (input.sponsorType !== 'ORGANIZATION'
        || !(await this.canManageOrganizationBilling(actor, input.organizationId)))) {
        throw new ForbiddenException('Organization billing requires an owner or admin');
      }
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

    const id = randomUUID();
    const createdAt = new Date();
    const created = await this.dbService.db.transaction(async (tx) => {
      const [sponsorship] = await tx
        .insert(sponsorships)
        .values({
          id,
          createdAt,
          invoiceNumber: documentNumber('INV', createdAt, id),
          slug,
          sponsorName,
          sponsorType: input.sponsorType,
          organizationId: input.organizationId ?? null,
          ownerUserId: typeof actor === 'string' && !input.organizationId ? actor : null,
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
    if (typeof actor === 'string') await this.assertBillingAccess(actor, sponsorship);

    return this.buildImpactSummary(sponsorship);
  }

  private billingOrganizations(userId: string, organizationId?: string) {
    return this.dbService.db.select({ id: organizationMembers.organizationId })
      .from(organizationMembers)
      .where(and(eq(organizationMembers.userId, userId), inArray(organizationMembers.role, BILLING_ROLES), organizationId ? eq(organizationMembers.organizationId, organizationId) : undefined));
  }

  private async canManageOrganizationBilling(userId: string, organizationId: string) {
    const [membership] = await this.billingOrganizations(userId, organizationId).limit(1);
    return Boolean(membership);
  }

  private async assertBillingAccess(userId: string, sponsorship: typeof sponsorships.$inferSelect) {
    const allowed = sponsorship.organizationId
      ? await this.canManageOrganizationBilling(userId, sponsorship.organizationId)
      : sponsorship.ownerUserId === userId;
    if (!allowed) throw new ForbiddenException('You do not have access to this sponsorship');
  }

  async listMine(userId: string) {
    const rows = await this.dbService.db.select({
      id: sponsorships.id, sponsorName: sponsorships.sponsorName, sponsorType: sponsorships.sponsorType,
      organizationId: sponsorships.organizationId, status: sponsorships.status, amountNgn: sponsorships.amountNgn,
      invoiceNumber: sponsorships.invoiceNumber, receiptNumber: sponsorships.receiptNumber,
      paymentReference: sponsorships.paymentReference, confirmedAt: sponsorships.confirmedAt,
      targetState: sponsorships.targetState, targetLga: sponsorships.targetLga,
      targetBeneficiaries: sponsorships.targetBeneficiaries, sponsorVisibilityEnabled: sponsorships.sponsorVisibilityEnabled,
    }).from(sponsorships).where(or(
      and(isNull(sponsorships.organizationId), eq(sponsorships.ownerUserId, userId)),
      inArray(sponsorships.organizationId, this.billingOrganizations(userId)),
    )).orderBy(desc(sponsorships.createdAt), sponsorships.id);

    if (!rows.length) return [];
    const links = await this.dbService.db.select({
      sponsorshipId: sponsorshipPrograms.sponsorshipId, id: programs.id, slug: programs.slug, title: programs.title,
    }).from(sponsorshipPrograms).innerJoin(programs, eq(sponsorshipPrograms.programId, programs.id))
      .where(inArray(sponsorshipPrograms.sponsorshipId, rows.map(row => row.id)));
    const programsByPledge = new Map<string, Array<Omit<(typeof links)[number], 'sponsorshipId'>>>();
    for (const { sponsorshipId, ...program } of links) {
      const linked = programsByPledge.get(sponsorshipId) ?? [];
      linked.push(program);
      programsByPledge.set(sponsorshipId, linked);
    }
    return rows.map(row => ({ ...row, programs: programsByPledge.get(row.id) ?? [] }));
  }

  async getInvoice(actor: string | { adminId: string }, id: string) {
    const row = await this.getSponsorshipOrThrow(id);
    if (typeof actor === 'string') await this.assertBillingAccess(actor, row);
    const document = { id, sponsorName: row.sponsorName, amountNgn: row.amountNgn, currency: 'NGN', status: row.status,
      invoiceNumber: row.invoiceNumber, receiptNumber: row.receiptNumber };
    if (row.status === 'PLEDGED' && row.invoiceNumber) return {
      ...document, documentType: 'INVOICE', issuedAt: row.createdAt,
      paymentInstructions: process.env.DBI_SPONSORSHIP_PAYMENT_INSTRUCTIONS?.trim() || 'Contact DBI for payment instructions.',
    };
    if (['ACTIVE', 'COMPLETED'].includes(row.status) && row.receiptNumber && row.confirmedAt) return {
      ...document, documentType: 'RECEIPT', issuedAt: row.confirmedAt, confirmedAt: row.confirmedAt,
      paymentReference: row.paymentReference,
    };
    throw new NotFoundException('No billing document is available for this sponsorship');
  }

  listForAdmin(status?: string, offset = 0, limit = 100) {
    return this.dbService.db.select({
      id: sponsorships.id, sponsorName: sponsorships.sponsorName, status: sponsorships.status,
      amountNgn: sponsorships.amountNgn, isShowcase: sponsorships.isShowcase,
    }).from(sponsorships).where(status ? sql`${sponsorships.status}::text = ${status}` : undefined)
      .orderBy(desc(sponsorships.createdAt), sponsorships.id).limit(limit).offset(offset);
  }

  async updateBySuperAdmin(adminId: string, sponsorshipId: string, input: UpdateSponsorshipDto) {
    const existing = await this.getSponsorshipOrThrow(sponsorshipId);

    const hasAnyField =
      input.sponsorName !== undefined ||
      input.sponsorType !== undefined ||
      input.amountNgn !== undefined ||
      input.targetBeneficiaries !== undefined ||
      input.programIds !== undefined ||
      input.targetState !== undefined ||
      input.targetLga !== undefined ||
      input.targetLocationLabel !== undefined ||
      input.ageRangeLabel !== undefined ||
      input.status !== undefined ||
      input.paymentReference !== undefined ||
      input.notes !== undefined ||
      input.sponsorVisibilityEnabled !== undefined ||
      input.isShowcase !== undefined;
    if (!hasAnyField) {
      throw new BadRequestException('Provide at least one sponsorship field to update');
    }

    let sponsorName: string | undefined;
    if (input.sponsorName !== undefined) {
      sponsorName = input.sponsorName.trim();
      if (sponsorName.length < 2) throw new BadRequestException('Sponsor name is required');
    }

    let uniqueProgramIds: string[] | undefined;
    if (input.programIds !== undefined) {
      uniqueProgramIds = Array.from(new Set(input.programIds));
      const foundPrograms = await this.dbService.db
        .select({ id: programs.id })
        .from(programs)
        .where(inArray(programs.id, uniqueProgramIds));
      if (foundPrograms.length !== uniqueProgramIds.length) {
        throw new BadRequestException('One or more programIds are invalid');
      }
    }

    let targetState: string | null | undefined;
    let targetLga: string | null | undefined;
    if (input.targetState !== undefined || input.targetLga !== undefined) {
      const nextState = input.targetState !== undefined ? input.targetState.trim() || undefined : existing.targetState ?? undefined;
      const nextLga =
        input.targetLga !== undefined
          ? input.targetLga.trim() || undefined
          : input.targetState !== undefined && !nextState
            ? undefined
            : existing.targetLga ?? undefined;
      const loc = validateNigerianStateAndLga(nextState, nextLga);
      if (loc.error) {
        throw new BadRequestException(loc.error);
      }
      targetState = loc.state ?? null;
      targetLga = loc.lga ?? null;
    }

    const updated = await this.dbService.db.transaction(async (tx) => {
      const updates: Partial<typeof sponsorships.$inferInsert> = {
        updatedAt: new Date(),
      };
      if (sponsorName !== undefined) updates.sponsorName = sponsorName;
      if (input.sponsorType !== undefined) updates.sponsorType = input.sponsorType;
      if (input.amountNgn !== undefined) updates.amountNgn = input.amountNgn;
      if (input.targetBeneficiaries !== undefined) updates.targetBeneficiaries = input.targetBeneficiaries;
      if (targetState !== undefined) updates.targetState = targetState;
      if (targetLga !== undefined) updates.targetLga = targetLga;
      if (input.targetLocationLabel !== undefined) updates.targetLocationLabel = input.targetLocationLabel.trim() || null;
      if (input.ageRangeLabel !== undefined) updates.ageRangeLabel = input.ageRangeLabel.trim() || null;
      if (input.paymentReference !== undefined) updates.paymentReference = input.paymentReference.trim() || null;
      if (input.notes !== undefined) updates.notes = input.notes.trim() || null;
      if (input.sponsorVisibilityEnabled !== undefined) updates.sponsorVisibilityEnabled = input.sponsorVisibilityEnabled;
      if (input.isShowcase !== undefined) updates.isShowcase = input.isShowcase;
      if (input.status !== undefined) {
        updates.status = input.status;
        if ((input.status === 'ACTIVE' || input.status === 'CONFIRMED_BY_DBI') && !existing.confirmedAt) {
          updates.confirmedAt = new Date();
          updates.confirmedByAdminId = adminId;
        }
      }
      if (uniqueProgramIds !== undefined) {
        updates.programCount = uniqueProgramIds.length;
      }

      const [saved] = await tx
        .update(sponsorships)
        .set(updates)
        .where(eq(sponsorships.id, sponsorshipId))
        .returning();

      if (uniqueProgramIds !== undefined) {
        await tx.delete(sponsorshipPrograms).where(eq(sponsorshipPrograms.sponsorshipId, sponsorshipId));
        await tx.insert(sponsorshipPrograms).values(
          uniqueProgramIds.map((programId) => ({
            sponsorshipId,
            programId,
          })),
        );
      }

      await this.audit.record({
        actorAdminId: adminId,
        action: 'SPONSORSHIP_UPDATED_BY_SUPER_ADMIN',
        targetType: 'SPONSORSHIP',
        targetId: sponsorshipId,
        metadata: {
          updatedFields: Object.keys(updates).filter((field) => field !== 'updatedAt'),
          ...(uniqueProgramIds ? { programIds: uniqueProgramIds } : {}),
        },
      }, tx);

      return saved;
    });

    return this.buildImpactSummary(updated, false);
  }

  async confirmPayment(adminId: string, sponsorshipId: string, input: ConfirmSponsorshipPaymentDto) {
    const reference = input.paymentReference?.trim();
    if (!reference) throw new BadRequestException('Payment reference is required');
    return this.dbService.db.transaction(async (tx) => {
      const [sponsorship] = await tx.select().from(sponsorships).where(eq(sponsorships.id, sponsorshipId)).for('update');
      if (!sponsorship) throw new NotFoundException('Sponsorship not found');
      if (['ACTIVE', 'COMPLETED'].includes(sponsorship.status) && sponsorship.paymentReference === reference
        && (input.notes === undefined || input.notes.trim() === sponsorship.notes)) return sponsorship;
      if (sponsorship.status !== 'PLEDGED' || sponsorship.isShowcase) {
        throw new ConflictException('Only a pledged sponsorship can be activated');
      }
      const now = new Date();
      const [updated] = await tx.update(sponsorships).set({
        status: 'ACTIVE', paymentReference: reference, confirmedByAdminId: adminId,
        receiptNumber: documentNumber('RCT', now, sponsorship.id), confirmedAt: now, notes: input.notes?.trim() ?? sponsorship.notes, updatedAt: now,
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

  async listAllSponsoredRelations(
    filters: { q?: string; sponsorshipId?: string; status?: string },
    offset = 0,
    limit = 25,
  ) {
    const conditions = [isNotNull(programEnrollments.sponsorshipId)];
    if (filters.sponsorshipId) {
      conditions.push(eq(programEnrollments.sponsorshipId, filters.sponsorshipId));
    }
    if (filters.status) {
      conditions.push(eq(programEnrollments.status, filters.status as typeof programEnrollments.$inferSelect.status));
    }
    if (filters.q?.trim()) {
      const pattern = `%${filters.q.trim().toLowerCase()}%`;
      conditions.push(
        or(
          sql`lower(${users.email}) like ${pattern}`,
          sql`lower(coalesce(${userProfiles.displayName}, '')) like ${pattern}`,
          sql`lower(${sponsorships.sponsorName}) like ${pattern}`,
          sql`lower(${programs.title}) like ${pattern}`,
          sql`lower(${programCohorts.title}) like ${pattern}`,
        )!,
      );
    }

    return this.dbService.db
      .select({
        enrollmentId: programEnrollments.id,
        userId: programEnrollments.userId,
        email: users.email,
        displayName: userProfiles.displayName,
        sponsorshipId: sponsorships.id,
        sponsorName: sponsorships.sponsorName,
        sponsorshipStatus: sponsorships.status,
        programId: programs.id,
        programSlug: programs.slug,
        programTitle: programs.title,
        cohortId: programCohorts.id,
        cohortTitle: programCohorts.title,
        status: programEnrollments.status,
        ageBand: programEnrollments.ageBand,
        notes: programEnrollments.notes,
        enrolledAt: programEnrollments.enrolledAt,
      })
      .from(programEnrollments)
      .innerJoin(sponsorships, eq(programEnrollments.sponsorshipId, sponsorships.id))
      .innerJoin(users, eq(programEnrollments.userId, users.id))
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .innerJoin(programCohorts, eq(programEnrollments.cohortId, programCohorts.id))
      .innerJoin(programs, eq(programCohorts.programId, programs.id))
      .where(and(...conditions))
      .orderBy(desc(programEnrollments.enrolledAt))
      .offset(offset)
      .limit(limit);
  }

  async bulkAddCandidates(adminId: string, sponsorshipId: string, input: BulkAddSponsoredCandidatesDto) {
    await this.getSponsorshipOrThrow(sponsorshipId);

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

    const uniqueUserIds = Array.from(new Set(input.userIds));
    const foundUsers = await this.dbService.db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, uniqueUserIds));
    const foundSet = new Set(foundUsers.map((row) => row.id));

    const existingRows = await this.dbService.db
      .select({
        id: programEnrollments.id,
        userId: programEnrollments.userId,
        sponsorshipId: programEnrollments.sponsorshipId,
        notes: programEnrollments.notes,
        enrolledAt: programEnrollments.enrolledAt,
      })
      .from(programEnrollments)
      .where(and(eq(programEnrollments.cohortId, input.cohortId), inArray(programEnrollments.userId, uniqueUserIds)));
    const existingByUser = new Map(existingRows.map((row) => [row.userId, row]));

    const results: Array<{ userId: string; outcome: 'linked' | 'attached' | 'skipped'; enrollmentId?: string; reason?: string }> = [];
    let linkedCount = 0;
    let attachedExistingCount = 0;
    let skippedCount = 0;

    for (const userId of uniqueUserIds) {
      if (!foundSet.has(userId)) {
        skippedCount += 1;
        results.push({ userId, outcome: 'skipped', reason: 'User not found' });
        continue;
      }
      const existing = existingByUser.get(userId);
      if (existing) {
        if (existing.sponsorshipId !== null) {
          skippedCount += 1;
          results.push({ userId, outcome: 'skipped', reason: 'Already sponsored in this cohort' });
          continue;
        }
        const linkedIndicator = `Linked to sponsorship from existing un-sponsored enrollment (${existing.enrolledAt.toISOString().slice(0, 10)}); review for external refund if applicable.`;
        const combinedNotes = [existing.notes, input.notes?.trim(), linkedIndicator].filter(Boolean).join(' | ').slice(0, 500);
        await this.dbService.db
          .update(programEnrollments)
          .set({
            sponsorshipId,
            ...(input.ageBand !== undefined && { ageBand: input.ageBand.trim() || null }),
            notes: combinedNotes,
          })
          .where(eq(programEnrollments.id, existing.id));
        attachedExistingCount += 1;
        results.push({ userId, outcome: 'attached', enrollmentId: existing.id });
        continue;
      }

      const [created] = await this.dbService.db
        .insert(programEnrollments)
        .values({
          cohortId: input.cohortId,
          userId,
          sponsorshipId,
          status: 'PENDING_APPROVAL',
          ageBand: input.ageBand?.trim() || null,
          notes: input.notes?.trim() || null,
        })
        .returning({ id: programEnrollments.id });
      linkedCount += 1;
      results.push({ userId, outcome: 'linked', enrollmentId: created.id });
    }

    await this.audit.record({
      actorAdminId: adminId,
      action: 'SPONSORSHIP_CANDIDATES_BULK_LINKED',
      targetType: 'SPONSORSHIP',
      targetId: sponsorshipId,
      metadata: {
        cohortId: input.cohortId,
        requestedCount: uniqueUserIds.length,
        linkedCount,
        attachedExistingCount,
        skippedCount,
      },
    });

    return { linkedCount, attachedExistingCount, skippedCount, results };
  }

  async unlinkCandidate(adminId: string, sponsorshipId: string, enrollmentId: string, removeEnrollment = false) {
    await this.getSponsorshipOrThrow(sponsorshipId);

    const [existing] = await this.dbService.db
      .select({ id: programEnrollments.id, userId: programEnrollments.userId })
      .from(programEnrollments)
      .where(and(eq(programEnrollments.id, enrollmentId), eq(programEnrollments.sponsorshipId, sponsorshipId)))
      .limit(1);
    if (!existing) {
      throw new NotFoundException('Sponsored candidate enrollment not found');
    }

    if (removeEnrollment) {
      await this.dbService.db.delete(programEnrollments).where(eq(programEnrollments.id, enrollmentId));
    } else {
      await this.dbService.db
        .update(programEnrollments)
        .set({ sponsorshipId: null })
        .where(eq(programEnrollments.id, enrollmentId));
    }

    await this.audit.record({
      actorAdminId: adminId,
      action: 'SPONSORSHIP_CANDIDATE_UNLINKED',
      targetType: 'PROGRAM_ENROLLMENT',
      targetId: enrollmentId,
      metadata: {
        sponsorshipId,
        candidateUserId: existing.userId,
        removeEnrollment,
      },
    });

    return { unlinked: true, removedEnrollment: removeEnrollment, enrollmentId };
  }

  async updateCandidate(
    actor: string | { adminId: string },
    sponsorshipId: string,
    enrollmentId: string,
    input: UpdateSponsoredCandidateDto,
  ) {
    if (
      input.status === undefined &&
      input.ageBand === undefined &&
      input.notes === undefined &&
      input.cohortId === undefined
    ) {
      throw new BadRequestException('Provide at least one field to update');
    }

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

    const updates: Partial<typeof programEnrollments.$inferInsert> = {};

    if (input.status !== undefined && input.status !== existing.status) {
      if (!SEAT_STATUSES.some(status => status === existing.status) || !canChangeEnrollment(existing.status, input.status)) {
        throw new ConflictException('Platform Admin approval is required before changing attendance status');
      }
      updates.status = input.status;
      if (input.status === 'COMPLETED') updates.completedAt = new Date();
    }

    if (input.ageBand !== undefined) updates.ageBand = input.ageBand.trim() || null;
    if (input.notes !== undefined) updates.notes = input.notes.trim() || null;

    if (input.cohortId !== undefined && input.cohortId !== existing.cohortId) {
      const [cohort] = await this.dbService.db
        .select()
        .from(programCohorts)
        .where(eq(programCohorts.id, input.cohortId))
        .limit(1);
      if (!cohort) throw new NotFoundException('Cohort not found');
      const [linkedProgram] = await this.dbService.db
        .select({ id: sponsorshipPrograms.id })
        .from(sponsorshipPrograms)
        .where(and(eq(sponsorshipPrograms.sponsorshipId, sponsorshipId), eq(sponsorshipPrograms.programId, cohort.programId)))
        .limit(1);
      if (!linkedProgram) {
        throw new BadRequestException('Selected cohort does not belong to a program covered by this sponsorship');
      }
      const [duplicate] = await this.dbService.db
        .select({ id: programEnrollments.id })
        .from(programEnrollments)
        .where(and(eq(programEnrollments.cohortId, input.cohortId), eq(programEnrollments.userId, existing.userId)))
        .limit(1);
      if (duplicate) {
        throw new ConflictException('Candidate already has an enrollment in the target cohort');
      }
      updates.cohortId = input.cohortId;
    }

    if (Object.keys(updates).length === 0) return existing;

    const [updated] = await this.dbService.db
      .update(programEnrollments)
      .set(updates)
      .where(and(eq(programEnrollments.id, enrollmentId), eq(programEnrollments.status, existing.status)))
      .returning();

    if (!updated) throw new ConflictException('Enrollment status changed concurrently; please retry');

    await this.audit.record({
      ...(typeof actor === 'string' ? { actorUserId: actor } : { actorAdminId: actor.adminId }),
      action: 'SPONSORED_CANDIDATE_UPDATED',
      targetType: 'PROGRAM_ENROLLMENT',
      targetId: enrollmentId,
      metadata: {
        sponsorshipId,
        updatedFields: Object.keys(updates),
      },
    });

    return updated;
  }

  async updateVisibility(actor: string | { adminId: string }, sponsorshipId: string, input: UpdateSponsorVisibilityDto) {
    const sponsorship = await this.getSponsorshipOrThrow(sponsorshipId);
    if (typeof actor === 'string') await this.assertBillingAccess(actor, sponsorship);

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
      ...(!publicShowcase && {
        notes: sponsorship.notes,
        paymentReference: sponsorship.paymentReference,
        invoiceNumber: sponsorship.invoiceNumber,
        receiptNumber: sponsorship.receiptNumber,
      }),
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
    await this.assertBillingAccess(actorUserId, sponsorship);
    if (!sponsorship.organizationId) {
      throw new ForbiddenException('Candidate access requires a verified organization');
    }
    const [organization] = await this.dbService.db.select({ status: organizations.verificationStatus })
      .from(organizations).where(eq(organizations.id, sponsorship.organizationId)).limit(1);
    if (organization?.status !== 'VERIFIED') {
      throw new ForbiddenException('Candidate access requires a verified organization');
    }
  }
}
