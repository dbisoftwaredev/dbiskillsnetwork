import { isCurrentCredential } from '../passport/passport.policy';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { CategoriesService } from '../categories/categories.service';
import { DatabaseService } from '../database';
import { validateNigerianStateAndLga } from '../locations/data/nigeria-states-lgas.data';
import {
  categories,
  opportunities,
  opportunityApplications,
  workflowNotifications,
  credentialWalletItems,
  opportunityCategories,
  organizationMembers,
  organizations,
  passportSkills,
  skills,
  userProfiles,
  talentProfiles,
  users,
} from '../schema';
import { ApplyOpportunityDto, canReviewApplication, CreateOpportunityDto, UpdateApplicationDto } from './opportunities.dto';

export interface OpportunityFilter {
  category?: string;
  sector?: string;
  state?: string;
  lga?: string;
  type?: string;
}

@Injectable()
export class OpportunitiesService {
  constructor(
    private readonly dbService: DatabaseService,
    private readonly categoriesService: CategoriesService,
    private readonly audit: AuditService,
  ) {}

  async listOpportunities(filter: OpportunityFilter = {}) {
    await this.categoriesService.ensureSeeded();

    const rows = await this.dbService.db
      .select()
      .from(opportunities)
      .where(eq(opportunities.isActive, true))
      .orderBy(desc(opportunities.createdAt));

    const oppIds = rows.map((r) => r.id);
    const orgIds = Array.from(new Set(rows.map((r) => r.organizationId).filter(Boolean))) as string[];

    const orgMap = new Map<string, { id: string; name: string; verificationStatus: string }>();
    if (orgIds.length > 0) {
      const orgRows = await this.dbService.db
        .select({
          id: organizations.id,
          name: organizations.name,
          verificationStatus: organizations.verificationStatus,
        })
        .from(organizations)
        .where(inArray(organizations.id, orgIds));
      for (const org of orgRows) {
        orgMap.set(org.id, org);
      }
    }

    const categoryMap = new Map<
      string,
      Array<{ id: string; slug: string; name: string; sector: string }>
    >();
    if (oppIds.length > 0) {
      const catLinks = await this.dbService.db
        .select({
          opportunityId: opportunityCategories.opportunityId,
          id: categories.id,
          slug: categories.slug,
          name: categories.name,
          sector: categories.sector,
        })
        .from(opportunityCategories)
        .innerJoin(categories, eq(opportunityCategories.categoryId, categories.id))
        .where(inArray(opportunityCategories.opportunityId, oppIds));

      for (const link of catLinks) {
        const arr = categoryMap.get(link.opportunityId) ?? [];
        arr.push({ id: link.id, slug: link.slug, name: link.name, sector: link.sector });
        categoryMap.set(link.opportunityId, arr);
      }
    }

    const catFilter = filter.category?.trim().toLowerCase();
    const sectorFilter = filter.sector?.trim().toUpperCase();
    const stateFilter = filter.state?.trim().toLowerCase();
    const lgaFilter = filter.lga?.trim().toLowerCase();
    const typeFilter = filter.type?.trim().toUpperCase();

    const items = rows
      .map((opp) => ({
        ...opp,
        organization: opp.organizationId ? orgMap.get(opp.organizationId) ?? null : null,
        categories: categoryMap.get(opp.id) ?? [],
      }))
      .filter((opp) => {
        if (typeFilter && opp.type !== typeFilter) return false;
        if (stateFilter && opp.state?.toLowerCase() !== stateFilter) return false;
        if (lgaFilter && opp.lga?.toLowerCase() !== lgaFilter) return false;
        if (catFilter && !opp.categories.some((c) => c.slug.toLowerCase() === catFilter || c.id === filter.category)) {
          return false;
        }
        if (sectorFilter && !opp.categories.some((c) => c.sector === sectorFilter)) {
          return false;
        }
        return true;
      });

    return {
      total: items.length,
      items,
    };
  }

  async createOpportunity(actor: string | { adminId: string }, input: CreateOpportunityDto) {
    await this.categoriesService.ensureSeeded();

    const resolvedOrgId = typeof actor === 'string' ? input.organizationId ?? null : null;
    if (typeof actor === 'string') {
      if (!resolvedOrgId) throw new BadRequestException('organizationId is required for employer postings');
      await this.assertVerifiedOrgMember(actor, resolvedOrgId);
    }

    const uniqueCategoryIds = Array.from(new Set(input.categoryIds));
    const foundCategories = await this.dbService.db
      .select({ id: categories.id })
      .from(categories)
      .where(and(inArray(categories.id, uniqueCategoryIds), eq(categories.isActive, true)));
    if (foundCategories.length !== uniqueCategoryIds.length) {
      throw new BadRequestException('One or more categoryIds are invalid');
    }

    const loc = validateNigerianStateAndLga(input.state, input.lga);
    if (loc.error) {
      throw new BadRequestException(loc.error);
    }

    const created = await this.dbService.db.transaction(async (tx) => {
      const [opp] = await tx
        .insert(opportunities)
        .values({
          organizationId: resolvedOrgId,
          postedByUserId: typeof actor === 'string' ? actor : null,
          postedByAdminId: typeof actor === 'string' ? null : actor.adminId,
          title: input.title.trim(),
          description: input.description.trim(),
          type: input.type,
          state: loc.state ?? null,
          lga: loc.lga ?? null,
          remote: input.remote ?? false,
        eligibility: input.eligibility?.trim() || null,
        allowReapplication: input.allowReapplication ?? false,
          isActive: true,
        })
        .returning();

      await tx.insert(opportunityCategories).values(
        uniqueCategoryIds.map((categoryId) => ({
          opportunityId: opp.id,
          categoryId,
        })),
      );

      await this.audit.record({
        ...(typeof actor === 'string' ? { actorUserId: actor } : { actorAdminId: actor.adminId }),
        action: 'OPPORTUNITY_CREATED',
        targetType: 'OPPORTUNITY',
        targetId: opp.id,
        metadata: { organizationId: resolvedOrgId, type: opp.type, categoryIds: uniqueCategoryIds },
      }, tx);
      return opp;
    });

    return {
      ...created,
      categoryIds: uniqueCategoryIds,
    };
  }

  listMyApplications(userId: string, offset: number, limit: number) {
    return this.dbService.db.select({
      id: opportunityApplications.id,
      opportunityId: opportunityApplications.opportunityId,
      attempt: opportunityApplications.attempt,
      response: opportunityApplications.response,
      applicantReply: opportunityApplications.applicantReply,
      status: opportunityApplications.status,
      appliedAt: opportunityApplications.createdAt,
    }).from(opportunityApplications)
      .where(eq(opportunityApplications.userId, userId))
      .orderBy(desc(opportunityApplications.createdAt), opportunityApplications.id)
      .limit(limit).offset(offset);
  }

  async apply(userId: string, opportunityId: string, input: ApplyOpportunityDto) {
    if (input.disclosureConsent !== true) throw new BadRequestException('Explicit disclosureConsent is required before applying');
    return this.dbService.db.transaction(async (tx) => {
      const [opp] = await tx.select().from(opportunities)
        .where(and(eq(opportunities.id, opportunityId), eq(opportunities.isActive, true))).for('update');
      if (!opp) throw new NotFoundException('Opportunity not found');
      const [previous] = await tx.select().from(opportunityApplications)
        .where(and(eq(opportunityApplications.opportunityId, opportunityId), eq(opportunityApplications.userId, userId)))
        .orderBy(desc(opportunityApplications.attempt)).limit(1);
      if (previous && (!opp.allowReapplication || !['REJECTED', 'WITHDRAWN'].includes(previous.status))) {
        throw new ConflictException('You have already applied to this opportunity');
      }
      const [application] = await tx.insert(opportunityApplications).values({
        opportunityId, userId, disclosureConsent: true, note: input.note?.trim() ?? null,
        status: 'SUBMITTED', attempt: (previous?.attempt ?? 0) + 1,
      }).returning();
      await this.audit.record({ actorUserId: userId, action: 'OPPORTUNITY_APPLIED',
        targetType: 'OPPORTUNITY_APPLICATION', targetId: application.id, metadata: { opportunityId } }, tx);
      return { application, feeChargedNgn: 0 };
    });
  }

  async updateApplication(actor: string | { adminId: string }, opportunityId: string, id: string, input: UpdateApplicationDto) {
    return this.dbService.db.transaction(async (tx) => {
      const [opp] = await tx.select().from(opportunities).where(eq(opportunities.id, opportunityId)).limit(1);
      if (!opp) throw new NotFoundException('Opportunity not found');
      if (typeof actor === 'string') {
        if (!opp.organizationId) throw new ForbiddenException('This opportunity belongs to the platform');
        await this.assertVerifiedOrgMember(actor, opp.organizationId, tx);
      } else if (opp.organizationId) {
        throw new ForbiddenException('Only the verified creator may update an application');
      }
      const [application] = await tx.select().from(opportunityApplications)
        .where(and(eq(opportunityApplications.id, id), eq(opportunityApplications.opportunityId, opportunityId),
          eq(opportunityApplications.disclosureConsent, true))).for('update');
      if (!application) throw new NotFoundException('Application not found');
      if (input.status && !canReviewApplication(application.status, input.status)) {
        throw new ConflictException('This application cannot transition to the requested status');
      }
      if (input.status === 'ADDITIONAL_INFORMATION_REQUIRED' && !input.response?.trim()) {
        throw new BadRequestException('Specify the additional information needed');
      }
      const [updated] = await tx.update(opportunityApplications).set({
        status: input.status ?? application.status,
        response: input.response?.trim() || application.response,
        internalNotes: input.internalNotes?.trim() ?? application.internalNotes,
      }).where(eq(opportunityApplications.id, id)).returning();
      await this.audit.record({
        ...(typeof actor === 'string' ? { actorUserId: actor } : { actorAdminId: actor.adminId }),
        action: 'OPPORTUNITY_APPLICATION_REVIEWED', targetType: 'OPPORTUNITY_APPLICATION', targetId: id,
        metadata: { before: application.status, after: updated.status },
      }, tx);
      if (input.status || input.response?.trim()) await tx.insert(workflowNotifications).values({
        userId: application.userId, resource: 'OPPORTUNITY_APPLICATION', resourceId: id,
        status: updated.status, message: input.response?.trim() || null,
      });
      return { id, status: updated.status, response: updated.response };
    });
  }

  async respondToApplication(userId: string, id: string, reply?: string) {
    return this.dbService.db.transaction(async (tx) => {
      const [application] = await tx.select().from(opportunityApplications).where(and(
        eq(opportunityApplications.id, id), eq(opportunityApplications.userId, userId),
      )).for('update');
      if (!application) throw new NotFoundException('Application not found');
      if (reply !== undefined && !reply.trim()) throw new BadRequestException('A reply is required');
      if (reply !== undefined ? application.status !== 'ADDITIONAL_INFORMATION_REQUIRED'
        : ['ACCEPTED', 'REJECTED', 'WITHDRAWN'].includes(application.status)) {
        throw new ConflictException('This application cannot be updated');
      }
      const status = reply === undefined ? 'WITHDRAWN' : 'UNDER_REVIEW';
      await tx.update(opportunityApplications).set({
        status, applicantReply: reply?.trim() ?? application.applicantReply,
      }).where(eq(opportunityApplications.id, id));
      await this.audit.record({ actorUserId: userId,
        action: reply === undefined ? 'OPPORTUNITY_APPLICATION_WITHDRAWN' : 'OPPORTUNITY_INFORMATION_SUBMITTED',
        targetType: 'OPPORTUNITY_APPLICATION', targetId: id }, tx);
      return { id, status };
    });
  }

  async configureReapplication(actor: string | { adminId: string }, opportunityId: string, allowReapplication: boolean) {
    const [opp] = await this.dbService.db.select().from(opportunities).where(eq(opportunities.id, opportunityId));
    if (!opp) throw new NotFoundException('Opportunity not found');
    if (typeof actor === 'string') {
      if (!opp.organizationId) throw new ForbiddenException('This opportunity belongs to the platform');
      await this.assertVerifiedOrgMember(actor, opp.organizationId);
    } else if (opp.organizationId) {
      throw new ForbiddenException('Only the verified creator may configure reapplication');
    }
    return this.dbService.db.transaction(async (tx) => {
      await tx.update(opportunities).set({ allowReapplication, updatedAt: new Date() }).where(eq(opportunities.id, opportunityId));
      await this.audit.record({ ...(typeof actor === 'string' ? { actorUserId: actor } : { actorAdminId: actor.adminId }),
        action: 'OPPORTUNITY_REAPPLICATION_CONFIGURED', targetType: 'OPPORTUNITY', targetId: opportunityId,
        metadata: { allowReapplication } }, tx);
      return { opportunityId, allowReapplication };
    });
  }

  listCreatorOpportunities(userId: string, offset: number, limit: number) {
    return this.dbService.db.select({
      id: opportunities.id, title: opportunities.title, type: opportunities.type,
      isActive: opportunities.isActive, allowReapplication: opportunities.allowReapplication,
    }).from(opportunities).innerJoin(organizations, eq(organizations.id, opportunities.organizationId))
      .innerJoin(organizationMembers, eq(organizationMembers.organizationId, organizations.id))
      .where(and(eq(organizationMembers.userId, userId), eq(organizations.verificationStatus, 'VERIFIED')))
      .orderBy(desc(opportunities.createdAt), opportunities.id).limit(limit).offset(offset);
  }

  listPlatformOpportunities(offset = 0, limit = 100) {
    return this.dbService.db.select({
      id: opportunities.id, title: opportunities.title, type: opportunities.type, isActive: opportunities.isActive,
    }).from(opportunities).where(isNull(opportunities.organizationId))
      .orderBy(desc(opportunities.createdAt), opportunities.id).limit(limit).offset(offset);
  }

  async listApplicants(actor: string | { adminId: string }, opportunityId: string) {
    const [opp] = await this.dbService.db
      .select()
      .from(opportunities)
      .where(eq(opportunities.id, opportunityId))
      .limit(1);
    if (!opp) {
      throw new NotFoundException('Opportunity not found');
    }

    if (typeof actor === 'string') {
      if (!opp.organizationId) throw new ForbiddenException('This opportunity belongs to the platform');
      await this.assertVerifiedOrgMember(actor, opp.organizationId);
    } else if (opp.organizationId) {
      throw new ForbiddenException('Only the verified employer can access this shortlist');
    }

    const apps = await this.dbService.db
      .select({
        applicationId: opportunityApplications.id,
        status: opportunityApplications.status,
        note: opportunityApplications.note,
        disclosureConsent: opportunityApplications.disclosureConsent,
        appliedAt: opportunityApplications.createdAt,
        userId: users.id,
        response: opportunityApplications.response,
        applicantReply: opportunityApplications.applicantReply,
        internalNotes: opportunityApplications.internalNotes,
        headline: talentProfiles.headline,
        displayName: userProfiles.displayName,
        state: userProfiles.state,


      })
      .from(opportunityApplications)
      .innerJoin(users, eq(opportunityApplications.userId, users.id))
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .leftJoin(talentProfiles, eq(talentProfiles.userId, users.id))
      .where(
        and(
          eq(opportunityApplications.opportunityId, opportunityId),
          eq(opportunityApplications.disclosureConsent, true),
        ),
      )
      .orderBy(desc(opportunityApplications.createdAt));

    const userIds = [...new Set(apps.map(a => a.userId))];
    const credentials = await this.readDisclosedCredentialViews(userIds);
    const verifiedSkillsByUser = new Map<
      string,
      Array<{ skillId: string; name: string; evidenceTier: string; confidence: string }>
    >();

    if (userIds.length > 0) {
      const skillRows = await this.dbService.db
        .select({
          userId: passportSkills.userId,
          skillId: skills.id,
          name: skills.name,
          evidenceTier: passportSkills.evidenceTier,
          confidence: passportSkills.confidence,
          source: passportSkills.verificationSource,
          credentialId: passportSkills.verifiedCredentialId,
        })
        .from(passportSkills)
        .innerJoin(skills, eq(passportSkills.skillId, skills.id))
        .where(and(inArray(passportSkills.userId, userIds),
          eq(passportSkills.evidenceTier, 'VERIFIED'), eq(passportSkills.confidence, 'VERIFIED')));

      for (const row of skillRows) {
        if (row.source === 'RPL_CERTIFICATION' && !credentials.some(item => item.id === row.credentialId && item.userId === row.userId)) continue;
        const arr = verifiedSkillsByUser.get(row.userId) ?? [];
        arr.push({
          skillId: row.skillId,
          name: row.name,
          evidenceTier: row.evidenceTier,
          confidence: row.confidence,
        });
        verifiedSkillsByUser.set(row.userId, arr);
      }
    }

    if (typeof actor !== 'string') {
      await this.audit.record({
        actorAdminId: actor.adminId, action: 'OPPORTUNITY_SHORTLIST_VIEWED', targetType: 'OPPORTUNITY', targetId: opp.id,
      });
      return {
        opportunityId: opp.id, title: opp.title, total: apps.length,
        applicants: apps.map((item) => ({
          applicationId: item.applicationId, displayName: item.displayName, status: item.status,
          appliedAt: item.appliedAt, skills: verifiedSkillsByUser.get(item.userId) ?? [],
        })),
      };
    }
    return {
      opportunityId: opp.id,
      title: opp.title,
      total: apps.length,
      applicants: apps.map((a) => ({
        applicationId: a.applicationId, displayName: a.displayName, status: a.status,
        headline: a.headline, state: a.state, appliedAt: a.appliedAt, note: a.note,
        response: a.response, applicantReply: a.applicantReply, internalNotes: a.internalNotes,
        credentials: credentials.filter(item => item.userId === a.userId).map(({ title, issuer }) => ({ title, issuer })),
        skills: verifiedSkillsByUser.get(a.userId) ?? [],
      })),
    };
  }

  private async readDisclosedCredentialViews(userIds: string[]) {
    if (!userIds.length) return [];
    const rows = await this.dbService.db.select({
      userId: credentialWalletItems.userId, id: credentialWalletItems.id, title: credentialWalletItems.title,
      issuer: credentialWalletItems.issuer, expiryDate: credentialWalletItems.expiryDate,
    }).from(credentialWalletItems).where(and(inArray(credentialWalletItems.userId, userIds),
      eq(credentialWalletItems.rplStatus, 'APPROVED'), eq(credentialWalletItems.publicVisible, true)));
    return rows.filter(row => isCurrentCredential(row.expiryDate));
  }

  private async assertVerifiedOrgMember(userId: string, organizationId: string, executor: Pick<DatabaseService['db'], 'select'> = this.dbService.db) {
    const [org] = await executor
      .select({ id: organizations.id, verificationStatus: organizations.verificationStatus })
      .from(organizations)
      .where(eq(organizations.id, organizationId))
      .limit(1);

    if (!org) {
      throw new NotFoundException('Organization not found');
    }
    if (org.verificationStatus !== 'VERIFIED') {
      throw new ForbiddenException('Organization must be VERIFIED by DBI before posting or reviewing applicants');
    }

    const [membership] = await executor
      .select({ role: organizationMembers.role })
      .from(organizationMembers)
      .where(and(eq(organizationMembers.organizationId, organizationId), eq(organizationMembers.userId, userId)))
      .limit(1);

    if (!membership || !['OWNER', 'ADMIN', 'RECRUITER', 'REVIEWER'].includes(membership.role)) {
      throw new ForbiddenException('You are not a member of this organization');
    }
  }
}
