import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { CategoriesService } from '../categories/categories.service';
import { DatabaseService } from '../database';
import { validateNigerianStateAndLga } from '../locations/data/nigeria-states-lgas.data';
import {
  categories,
  opportunities,
  opportunityApplications,
  opportunityCategories,
  organizationMembers,
  organizations,
  passportSkills,
  skills,
  userProfiles,
  users,
} from '../schema';
import { ApplyOpportunityDto, CreateOpportunityDto } from './opportunities.dto';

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

  async createOpportunity(actorUserId: string, input: CreateOpportunityDto) {
    await this.categoriesService.ensureSeeded();

    const actor = await this.getActor(actorUserId);
    const isAdmin = this.isMfaPlatformAdmin(actor);

    let resolvedOrgId: string | null = input.organizationId ?? null;

    if (!isAdmin) {
      if (!resolvedOrgId) {
        throw new BadRequestException('organizationId is required for employer postings');
      }
      await this.assertVerifiedOrgMember(actorUserId, resolvedOrgId);
    } else if (resolvedOrgId) {
      const [org] = await this.dbService.db
        .select({ id: organizations.id })
        .from(organizations)
        .where(eq(organizations.id, resolvedOrgId))
        .limit(1);
      if (!org) {
        throw new NotFoundException('Organization not found');
      }
    }

    const uniqueCategoryIds = Array.from(new Set(input.categoryIds));
    const foundCategories = await this.dbService.db
      .select({ id: categories.id })
      .from(categories)
      .where(inArray(categories.id, uniqueCategoryIds));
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
          postedByUserId: actorUserId,
          title: input.title.trim(),
          description: input.description.trim(),
          type: input.type,
          state: loc.state ?? null,
          lga: loc.lga ?? null,
          remote: input.remote ?? false,
          isActive: true,
        })
        .returning();

      await tx.insert(opportunityCategories).values(
        uniqueCategoryIds.map((categoryId) => ({
          opportunityId: opp.id,
          categoryId,
        })),
      );

      return opp;
    });

    await this.audit.record({
      actorUserId,
      action: 'OPPORTUNITY_CREATED',
      targetType: 'OPPORTUNITY',
      targetId: created.id,
      metadata: {
        organizationId: resolvedOrgId,
        type: created.type,
        categoryIds: uniqueCategoryIds,
      },
    });

    return {
      ...created,
      categoryIds: uniqueCategoryIds,
    };
  }

  async apply(userId: string, opportunityId: string, input: ApplyOpportunityDto) {
    if (input.disclosureConsent !== true) {
      throw new BadRequestException('Explicit disclosureConsent is required before applying');
    }

    const [opp] = await this.dbService.db
      .select()
      .from(opportunities)
      .where(and(eq(opportunities.id, opportunityId), eq(opportunities.isActive, true)))
      .limit(1);
    if (!opp) {
      throw new NotFoundException('Opportunity not found');
    }

    const [existing] = await this.dbService.db
      .select({ id: opportunityApplications.id })
      .from(opportunityApplications)
      .where(and(eq(opportunityApplications.opportunityId, opportunityId), eq(opportunityApplications.userId, userId)))
      .limit(1);
    if (existing) {
      throw new ConflictException('You have already applied to this opportunity');
    }

    const [application] = await this.dbService.db
      .insert(opportunityApplications)
      .values({
        opportunityId,
        userId,
        disclosureConsent: true,
        note: input.note?.trim() ?? null,
        status: 'SUBMITTED',
      })
      .returning();

    await this.audit.record({
      actorUserId: userId,
      action: 'OPPORTUNITY_APPLIED',
      targetType: 'OPPORTUNITY_APPLICATION',
      targetId: application.id,
      metadata: {
        opportunityId,
      },
    });

    return {
      application,
      feeChargedNgn: 0,
    };
  }

  async listApplicants(actorUserId: string, opportunityId: string) {
    const [opp] = await this.dbService.db
      .select()
      .from(opportunities)
      .where(eq(opportunities.id, opportunityId))
      .limit(1);
    if (!opp) {
      throw new NotFoundException('Opportunity not found');
    }

    const actor = await this.getActor(actorUserId);
    if (!this.isMfaPlatformAdmin(actor)) {
      if (!opp.organizationId) {
        throw new ForbiddenException('Only DBI admins can view applicants for platform-posted opportunities');
      }
      await this.assertVerifiedOrgMember(actorUserId, opp.organizationId);
    }

    const apps = await this.dbService.db
      .select({
        applicationId: opportunityApplications.id,
        status: opportunityApplications.status,
        note: opportunityApplications.note,
        disclosureConsent: opportunityApplications.disclosureConsent,
        appliedAt: opportunityApplications.createdAt,
        userId: users.id,
        email: users.email,
        displayName: userProfiles.displayName,
        state: userProfiles.state,
        lga: userProfiles.lga,
        ageBand: userProfiles.ageBand,
      })
      .from(opportunityApplications)
      .innerJoin(users, eq(opportunityApplications.userId, users.id))
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(
        and(
          eq(opportunityApplications.opportunityId, opportunityId),
          eq(opportunityApplications.disclosureConsent, true),
        ),
      )
      .orderBy(desc(opportunityApplications.createdAt));

    const userIds = apps.map((a) => a.userId);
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
        })
        .from(passportSkills)
        .innerJoin(skills, eq(passportSkills.skillId, skills.id))
        .where(inArray(passportSkills.userId, userIds));

      for (const row of skillRows) {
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

    return {
      opportunityId: opp.id,
      title: opp.title,
      total: apps.length,
      applicants: apps.map((a) => ({
        ...a,
        skills: verifiedSkillsByUser.get(a.userId) ?? [],
      })),
    };
  }

  private async getActor(userId: string) {
    const [actor] = await this.dbService.db
      .select({ id: users.id, platformRole: users.platformRole, mfaEnabled: users.mfaEnabled })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (!actor) {
      throw new ForbiddenException('Authenticated user not found');
    }
    return actor;
  }

  private isMfaPlatformAdmin(actor: { platformRole: string; mfaEnabled: boolean }) {
    return (actor.platformRole === 'DBI_ADMIN' || actor.platformRole === 'SUPER_ADMIN') && actor.mfaEnabled === true;
  }

  private async assertVerifiedOrgMember(userId: string, organizationId: string) {
    const [org] = await this.dbService.db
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

    const [membership] = await this.dbService.db
      .select({ id: organizationMembers.id })
      .from(organizationMembers)
      .where(and(eq(organizationMembers.organizationId, organizationId), eq(organizationMembers.userId, userId)))
      .limit(1);

    if (!membership) {
      throw new ForbiddenException('You are not a member of this organization');
    }
  }
}
