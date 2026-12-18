import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { CategoriesService } from '../categories/categories.service';
import { DatabaseService } from '../database';
import { validateNigerianStateAndLga } from '../locations/data/nigeria-states-lgas.data';
import {
  categories,
  programCategories,
  programCohorts,
  programEnrollments,
  programs,
  sponsorshipPrograms,
  sponsorships,
  userProfiles,
  users,
  workflowNotifications,
} from '../schema';
import { CreateProgramDto, DecideEnrollmentDto, EnrollCourseDto, InitialCohortDto, UpdateCohortDto, UpdateProgramDto } from './programs.dto';

import { canChangeEnrollment, SEAT_STATUSES } from './enrollment.policy';

function toSlug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
}

@Injectable()
export class ProgramsService {
  private seeded = false;

  constructor(
    private readonly database: DatabaseService,
    private readonly categoriesService: CategoriesService,
    private readonly audit: AuditService,
  ) {}

  async ensureSeeded() {
    if (this.seeded) return;
    await this.categoriesService.ensureSeeded();

    const existing = await this.database.db.select({ id: programs.id }).from(programs).limit(1);
    if (existing.length > 0) {
      this.seeded = true;
      return;
    }

    const catRows = await this.database.db.select().from(categories);
    const catBySlug = new Map(catRows.map((c) => [c.slug, c.id]));

    const seedPrograms = [
      {
        slug: 'benin-river-fibre-digital-infrastructure',
        title: 'Benin River Fibre Optics & Digital Infrastructure',
        description:
          'Hands-on fibre splicing, OTDR fault diagnostics, and tower/solar power readiness for coastal and regional telecoms deployment.',
        level: 'FOUNDATION',
        categorySlugs: ['fibre-optics-transmission', 'tower-rigging-telecom-power', 'ip-networking-noc'],
        cohort: {
          title: 'Benin River Cohort 1 — Fibre & Infrastructure',
          status: 'ACTIVE' as const,
          startDate: '2026-12-01',
          endDate: '2027-01-30',
          state: 'Delta',
          lga: 'Warri North',
          venue: 'Benin River Community Digital Hub',
          capacity: 100,
        },
      },
      {
        slug: 'benin-river-ict-cloud-workplace-readiness',
        title: 'Benin River ICT, Cloud & Workplace Tech Bootcamp',
        description:
          'Applied workplace ICT, cloud fundamentals, and cybersecurity hygiene preparing youth for remote and regional digital jobs.',
        level: 'FOUNDATION',
        categorySlugs: ['digital-literacy-workplace-ict', 'cloud-devops', 'cybersecurity-soc'],
        cohort: {
          title: 'Benin River Cohort 2 — ICT & Cloud',
          status: 'UPCOMING' as const,
          startDate: '2026-12-15',
          endDate: '2027-02-15',
          state: 'Delta',
          lga: 'Warri North',
          venue: 'Benin River Community Digital Hub',
          capacity: 100,
        },
      },
    ];

    for (const item of seedPrograms) {
      const [prog] = await this.database.db
        .insert(programs)
        .values({
          slug: item.slug,
          title: item.title,
          description: item.description,
          level: item.level,
        })
        .onConflictDoNothing({ target: programs.slug })
        .returning();
      if (!prog) continue;

      for (const slug of item.categorySlugs) {
        const categoryId = catBySlug.get(slug);
        if (!categoryId) continue;
        await this.database.db
          .insert(programCategories)
          .values({ programId: prog.id, categoryId })
          .onConflictDoNothing();
      }

      await this.database.db.insert(programCohorts).values({
        programId: prog.id,
        ...item.cohort,
      });
    }

    this.seeded = true;
  }

  async listPrograms(filters: {
    category?: string;
    sector?: string;
    state?: string;
    lga?: string;
    status?: string;
  }, includeInactive = false) {
    await this.ensureSeeded();
    const [programRows, linkRows, cohortRows] = await Promise.all([
      this.database.db.select().from(programs).where(includeInactive ? undefined : eq(programs.isActive, true)).orderBy(desc(programs.updatedAt), asc(programs.title)),
      this.database.db
        .select({
          programId: programCategories.programId,
          id: categories.id,
          slug: categories.slug,
          name: categories.name,
          sector: categories.sector,
        })
        .from(programCategories)
        .innerJoin(categories, eq(programCategories.categoryId, categories.id)),
      this.database.db.select().from(programCohorts).orderBy(asc(programCohorts.startDate)),
    ]);

    const catsByProgram = new Map<string, Array<{ id: string; slug: string; name: string; sector: string }>>();
    for (const row of linkRows) {
      const list = catsByProgram.get(row.programId) ?? [];
      list.push({ id: row.id, slug: row.slug, name: row.name, sector: row.sector });
      catsByProgram.set(row.programId, list);
    }

    const results = programRows
      .map((p) => {
        const progCats = catsByProgram.get(p.id) ?? [];
        const cohorts = cohortRows
          .filter((c) => c.programId === p.id)
          .filter((c) => {
            if (filters.status && c.status !== filters.status) return false;
            if (filters.state && c.state.toLowerCase() !== filters.state.trim().toLowerCase()) return false;
            if (filters.lga && c.lga.toLowerCase() !== filters.lga.trim().toLowerCase()) return false;
            return true;
          });
        return { ...p, categories: progCats, cohorts };
      })
      .filter((p) => {
        if (filters.category) {
          const target = filters.category.trim().toLowerCase();
          if (!p.categories.some((c) => c.slug.toLowerCase() === target || c.id === filters.category)) return false;
        }
        if (filters.sector) {
          const sec = filters.sector.trim().toUpperCase();
          if (!p.categories.some((c) => c.sector === sec)) return false;
        }
        if ((filters.status || filters.state || filters.lga) && p.cohorts.length === 0) return false;
        return true;
      });

    return { total: results.length, programs: results };
  }

  async createProgram(adminId: string, input: CreateProgramDto) {
    await this.ensureSeeded();
    const validCats = await this.database.db
      .select({ id: categories.id })
      .from(categories)
      .where(and(inArray(categories.id, input.categoryIds), eq(categories.isActive, true)));
    if (validCats.length !== input.categoryIds.length) {
      throw new BadRequestException('One or more categoryIds do not exist');
    }

    if (input.initialCohort) this.validateCohortDates(input.initialCohort);
    let cohortLocation: { state: string; lga: string } | null = null;
    if (input.initialCohort) {
      const checked = validateNigerianStateAndLga(input.initialCohort.state, input.initialCohort.lga);
      if (checked.error || !checked.state || !checked.lga) {
        throw new BadRequestException(checked.error ?? 'Valid Nigerian state and LGA are required for cohort');
      }
      cohortLocation = { state: checked.state, lga: checked.lga };
    }

    const slug = `${toSlug(input.title)}-${Date.now().toString(36)}`;
    return this.database.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(programs)
        .values({
          slug,
          title: input.title.trim(),
          description: input.description.trim(),
          level: input.level ?? 'FOUNDATION',
          imageUrl: input.imageUrl?.trim() || null,
          createdByAdminId: adminId,
        })
        .returning();

      for (const categoryId of input.categoryIds) {
        await tx.insert(programCategories).values({ programId: created.id, categoryId }).onConflictDoNothing();
      }

      if (input.initialCohort && cohortLocation) {
        await tx.insert(programCohorts).values({
          programId: created.id,
          title: input.initialCohort.title.trim(),
          status: input.initialCohort.status ?? 'UPCOMING',
          startDate: input.initialCohort.startDate,
          endDate: input.initialCohort.endDate ?? null,
          state: cohortLocation.state,
          lga: cohortLocation.lga,
          venue: input.initialCohort.venue?.trim() || null,
          capacity: input.initialCohort.capacity ?? 50,
          enrollmentOpensAt: input.initialCohort.enrollmentOpensAt ? new Date(input.initialCohort.enrollmentOpensAt) : null,
          enrollmentClosesAt: input.initialCohort.enrollmentClosesAt ? new Date(input.initialCohort.enrollmentClosesAt) : null,
          eligibility: input.initialCohort.eligibility,
        });
      }

      await this.audit.record({
        actorAdminId: adminId,
        action: 'PROGRAM_CREATED',
        targetType: 'PROGRAM',
        targetId: created.id,
        metadata: { categoryIds: input.categoryIds },
      }, tx);

      return created;
    });
  }

  async updateProgram(adminId: string, programId: string, input: UpdateProgramDto) {
    const hasAny =
      input.title !== undefined ||
      input.description !== undefined ||
      input.level !== undefined ||
      input.imageUrl !== undefined ||
      input.categoryIds !== undefined ||
      input.isActive !== undefined;
    if (!hasAny) {
      throw new BadRequestException('Provide at least one course field to update');
    }

    let uniqueCatIds: string[] | undefined;
    if (input.categoryIds !== undefined) {
      uniqueCatIds = Array.from(new Set(input.categoryIds));
      const validCats = await this.database.db
        .select({ id: categories.id })
        .from(categories)
        .where(and(inArray(categories.id, uniqueCatIds), eq(categories.isActive, true)));
      if (validCats.length !== uniqueCatIds.length) {
        throw new BadRequestException('One or more categoryIds do not exist');
      }
    }

    return this.database.db.transaction(async (tx) => {
      const [existing] = await tx.select().from(programs).where(eq(programs.id, programId)).for('update');
      if (!existing) throw new NotFoundException('Course not found');

      const updates: Partial<typeof programs.$inferInsert> = { updatedAt: new Date() };
      if (input.title !== undefined) updates.title = input.title.trim();
      if (input.description !== undefined) updates.description = input.description.trim();
      if (input.level !== undefined) updates.level = input.level;
      if (input.imageUrl !== undefined) updates.imageUrl = input.imageUrl.trim() || null;
      if (input.isActive !== undefined) updates.isActive = input.isActive;

      const [updated] = await tx.update(programs).set(updates).where(eq(programs.id, programId)).returning();

      if (uniqueCatIds !== undefined) {
        await tx.delete(programCategories).where(eq(programCategories.programId, programId));
        for (const categoryId of uniqueCatIds) {
          await tx.insert(programCategories).values({ programId, categoryId }).onConflictDoNothing();
        }
      }

      await this.audit.record({
        actorAdminId: adminId,
        action: 'PROGRAM_UPDATED',
        targetType: 'PROGRAM',
        targetId: programId,
        metadata: { updatedFields: Object.keys(updates).filter((field) => field !== 'updatedAt') },
      }, tx);

      return updated;
    });
  }

  async deleteProgram(adminId: string, programId: string) {
    return this.database.db.transaction(async (tx) => {
      const [existing] = await tx.select().from(programs).where(eq(programs.id, programId)).for('update');
      if (!existing) throw new NotFoundException('Course not found');

      const [linkedSponsorship] = await tx
        .select({ id: sponsorshipPrograms.id })
        .from(sponsorshipPrograms)
        .where(eq(sponsorshipPrograms.programId, programId))
        .limit(1);

      const [linkedEnrollment] = await tx
        .select({ id: programEnrollments.id })
        .from(programEnrollments)
        .innerJoin(programCohorts, eq(programEnrollments.cohortId, programCohorts.id))
        .where(eq(programCohorts.programId, programId))
        .limit(1);

      if (!linkedSponsorship && !linkedEnrollment) {
        await tx.delete(programs).where(eq(programs.id, programId));
        await this.audit.record({
          actorAdminId: adminId,
          action: 'PROGRAM_DELETED',
          targetType: 'PROGRAM',
          targetId: programId,
          metadata: { deleted: true, archived: false },
        }, tx);
        return { deleted: true, archived: false, id: programId };
      }

      await tx.update(programs).set({ isActive: false, updatedAt: new Date() }).where(eq(programs.id, programId));
      await this.audit.record({
        actorAdminId: adminId,
        action: 'PROGRAM_ARCHIVED',
        targetType: 'PROGRAM',
        targetId: programId,
        metadata: { deleted: false, archived: true },
      }, tx);
      return { deleted: false, archived: true, id: programId };
    });
  }

  async deleteCohort(adminId: string, cohortId: string) {
    return this.database.db.transaction(async (tx) => {
      const [cohort] = await tx.select().from(programCohorts).where(eq(programCohorts.id, cohortId)).for('update');
      if (!cohort) throw new NotFoundException('Cohort not found');

      const [enrollment] = await tx
        .select({ id: programEnrollments.id })
        .from(programEnrollments)
        .where(eq(programEnrollments.cohortId, cohortId))
        .limit(1);
      if (enrollment) {
        throw new ConflictException('Cannot remove a cohort that already has enrolled learners');
      }

      await tx.delete(programCohorts).where(eq(programCohorts.id, cohortId));
      await this.audit.record({
        actorAdminId: adminId,
        action: 'COHORT_DELETED',
        targetType: 'PROGRAM_COHORT',
        targetId: cohortId,
      }, tx);
      return { deleted: true, id: cohortId };
    });
  }

  private validateCohortDates(input: InitialCohortDto) {
    if (input.enrollmentOpensAt && input.enrollmentClosesAt
      && new Date(input.enrollmentClosesAt) <= new Date(input.enrollmentOpensAt)) {
      throw new BadRequestException('Enrollment must close after it opens');
    }
    if (input.endDate && input.endDate < input.startDate) {
      throw new BadRequestException('Cohort end date must be on or after its start date');
    }
  }

  async createCohort(adminId: string, programId: string, input: InitialCohortDto) {
    this.validateCohortDates(input);
    const location = validateNigerianStateAndLga(input.state, input.lga);
    if (location.error || !location.state || !location.lga) {
      throw new BadRequestException(location.error ?? 'Valid Nigerian state and LGA are required');
    }
    const { state, lga } = location;
    return this.database.db.transaction(async (tx) => {
      const [program] = await tx.select({ id: programs.id }).from(programs).where(eq(programs.id, programId)).for('update');
      if (!program) throw new NotFoundException('Program not found');
      const [cohort] = await tx.insert(programCohorts).values({
        ...input, programId, state, lga, title: input.title.trim(),
        enrollmentOpensAt: input.enrollmentOpensAt ? new Date(input.enrollmentOpensAt) : null,
        enrollmentClosesAt: input.enrollmentClosesAt ? new Date(input.enrollmentClosesAt) : null,
      }).returning();
      await this.audit.record({ actorAdminId: adminId, action: 'COHORT_CREATED', targetType: 'PROGRAM_COHORT', targetId: cohort.id }, tx);
      return cohort;
    });
  }

  async updateCohort(adminId: string, id: string, input: UpdateCohortDto) {
    return this.database.db.transaction(async (tx) => {
      const [cohort] = await tx.select().from(programCohorts).where(eq(programCohorts.id, id)).for('update');
      if (!cohort) throw new NotFoundException('Cohort not found');
      const enrollmentOpensAt = input.enrollmentOpensAt ? new Date(input.enrollmentOpensAt) : cohort.enrollmentOpensAt;
      const enrollmentClosesAt = input.enrollmentClosesAt ? new Date(input.enrollmentClosesAt) : cohort.enrollmentClosesAt;
      if (enrollmentOpensAt && enrollmentClosesAt && enrollmentClosesAt <= enrollmentOpensAt) {
        throw new BadRequestException('Enrollment must close after it opens');
      }
      if (input.capacity !== undefined) {
        const [seats] = await tx.select({ reserved: count() }).from(programEnrollments)
          .where(and(eq(programEnrollments.cohortId, id), inArray(programEnrollments.status, SEAT_STATUSES)));
        if (input.capacity < seats.reserved) throw new ConflictException('Capacity cannot be below reserved seats');
      }
      const [updated] = await tx.update(programCohorts).set({
        ...input, enrollmentOpensAt, enrollmentClosesAt,
      }).where(eq(programCohorts.id, id)).returning();
      await this.audit.record({ actorAdminId: adminId, action: 'COHORT_CONFIGURATION_UPDATED',
        targetType: 'PROGRAM_COHORT', targetId: id }, tx);
      return updated;
    });
  }

  async getCohortSeats(id: string) {
    const [cohort] = await this.database.db.select({ capacity: programCohorts.capacity })
      .from(programCohorts).where(eq(programCohorts.id, id));
    if (!cohort) throw new NotFoundException('Cohort not found');
    const counts = await this.database.db.select({ status: programEnrollments.status, total: count() })
      .from(programEnrollments).where(eq(programEnrollments.cohortId, id)).groupBy(programEnrollments.status);
    const reserved = counts.filter(row => SEAT_STATUSES.some(status => status === row.status)).reduce((sum, row) => sum + row.total, 0);
    return { capacity: cohort.capacity, reserved, available: Math.max(0, cohort.capacity - reserved), counts };
  }

  async getMyCourses(userId: string) {
    await this.ensureSeeded();
    const enrollments = await this.database.db
      .select({
        enrollmentId: programEnrollments.id,
        enrollmentStatus: programEnrollments.status,
        decisionReason: programEnrollments.decisionReason,
        attendanceInstructions: programEnrollments.attendanceInstructions,
        externalLink: programEnrollments.externalLink,
        enrolledAt: programEnrollments.enrolledAt,
        completedAt: programEnrollments.completedAt,
        cohortId: programCohorts.id,
        cohortTitle: programCohorts.title,
        cohortStatus: programCohorts.status,
        startDate: programCohorts.startDate,
        endDate: programCohorts.endDate,
        state: programCohorts.state,
        lga: programCohorts.lga,
        venue: programCohorts.venue,
        programId: programs.id,
        programTitle: programs.title,
        sponsorshipId: sponsorships.id,
        sponsorName: sponsorships.sponsorName,
        sponsorVisibilityEnabled: sponsorships.sponsorVisibilityEnabled,
      })
      .from(programEnrollments)
      .innerJoin(programCohorts, eq(programEnrollments.cohortId, programCohorts.id))
      .innerJoin(programs, eq(programCohorts.programId, programs.id))
      .leftJoin(sponsorships, eq(programEnrollments.sponsorshipId, sponsorships.id))
      .where(eq(programEnrollments.userId, userId))
      .orderBy(desc(programEnrollments.enrolledAt));

    const upcoming = await this.listPrograms({ status: 'UPCOMING' });

    return {
      enrollmentRequests: enrollments.filter(e => !SEAT_STATUSES.some(status => status === e.enrollmentStatus)).map(e => ({
        id: e.enrollmentId, status: e.enrollmentStatus, cohortId: e.cohortId, cohortTitle: e.cohortTitle,
        programTitle: e.programTitle, decisionReason: e.decisionReason,
      })),
      coursesTaken: enrollments.filter(e => SEAT_STATUSES.some(status => status === e.enrollmentStatus)).map((e) => ({
        enrollmentId: e.enrollmentId,
        status: e.enrollmentStatus,
        enrolledAt: e.enrolledAt,
        completedAt: e.completedAt,
        attendanceInstructions: e.attendanceInstructions,
        externalLink: e.externalLink,
        cohort: {
          id: e.cohortId,
          title: e.cohortTitle,
          status: e.cohortStatus,
          startDate: e.startDate,
          endDate: e.endDate,
          state: e.state,
          lga: e.lga,
          venue: e.venue,
        },
        program: { id: e.programId, title: e.programTitle },
        sponsor: e.sponsorshipId
          ? (e.sponsorVisibilityEnabled ? { id: e.sponsorshipId, name: e.sponsorName } : { id: null, name: 'Sponsored (Private)' })
          : null,
      })),
      upcomingCourses: upcoming.programs,
    };
  }

  async enrollInCohort(userId: string, cohortId: string, input: EnrollCourseDto) {
    return this.database.db.transaction(async (tx) => {
      const [cohort] = await tx.select({ cohort: programCohorts, active: programs.isActive })
        .from(programCohorts).innerJoin(programs, eq(programCohorts.programId, programs.id))
        .where(eq(programCohorts.id, cohortId)).limit(1);
      if (!cohort) throw new NotFoundException('Cohort not found');
      const where = and(eq(programEnrollments.cohortId, cohortId), eq(programEnrollments.userId, userId));
      const [existing] = await tx.select().from(programEnrollments).where(where).limit(1);
      if (existing) return existing;
      const now = new Date();
      if (!cohort.active || cohort.cohort.status === 'COMPLETED'
        || (cohort.cohort.enrollmentOpensAt && now < cohort.cohort.enrollmentOpensAt)
        || (cohort.cohort.enrollmentClosesAt && now >= cohort.cohort.enrollmentClosesAt)) {
        throw new ConflictException('Enrollment requests are closed for this cohort');
      }
      const [request] = await tx.insert(programEnrollments).values({
        cohortId, userId, status: 'PENDING_APPROVAL', ageBand: input.ageBand ?? null,
      }).onConflictDoNothing({ target: [programEnrollments.cohortId, programEnrollments.userId] }).returning();
      if (!request) {
        const [concurrent] = await tx.select().from(programEnrollments).where(where).limit(1);
        return concurrent;
      }
      await this.audit.record({ actorUserId: userId, action: 'COURSE_ENROLLMENT_REQUESTED',
        targetType: 'PROGRAM_ENROLLMENT', targetId: request.id }, tx);
      return request;
    });
  }

  listEnrollmentRequests(cohortId?: string, offset = 0, limit = 100) {
    return this.enrollmentRows(cohortId).limit(limit).offset(offset);
  }

  private enrollmentRows(cohortId?: string, approvedOnly = false) {
    return this.database.db.select({
      id: programEnrollments.id, status: programEnrollments.status, decisionReason: programEnrollments.decisionReason,
      cohortId: programCohorts.id, cohort: programCohorts.title, program: programs.title,
      eligibility: programCohorts.eligibility, capacity: programCohorts.capacity, userId: users.id,
      name: userProfiles.displayName, email: users.email,
    }).from(programEnrollments)
      .innerJoin(programCohorts, eq(programEnrollments.cohortId, programCohorts.id))
      .innerJoin(programs, eq(programCohorts.programId, programs.id))
      .innerJoin(users, eq(users.id, programEnrollments.userId))
      .leftJoin(userProfiles, eq(userProfiles.userId, users.id))
      .where(and(
        cohortId ? eq(programEnrollments.cohortId, cohortId) : undefined,
        approvedOnly ? inArray(programEnrollments.status, SEAT_STATUSES) : undefined,
      )).orderBy(asc(programEnrollments.enrolledAt), programEnrollments.id);
  }

  async exportEnrollmentRows(adminId: string, cohortId: string, approvedOnly: boolean) {
    const rows = await this.enrollmentRows(cohortId, approvedOnly);
    await this.audit.record({ actorAdminId: adminId, action: 'COURSE_PARTICIPANTS_EXPORTED',
      targetType: 'PROGRAM_COHORT', targetId: cohortId, metadata: { approvedOnly, count: rows.length } });
    return [
      ['Name', 'Email', 'Course', 'Cohort', 'Status'],
      ...rows.map(row => [row.name ?? '', row.email, row.program, row.cohort, row.status]),
    ];
  }

  async decideEnrollment(actor: { adminId: string } | { userId: string }, id: string, input: DecideEnrollmentDto) {
    return this.database.db.transaction(async (tx) => {
      const [request] = await tx.select().from(programEnrollments)
        .where(and(eq(programEnrollments.id, id),
          'userId' in actor ? eq(programEnrollments.userId, actor.userId) : undefined)).for('update');
      if (!request) throw new NotFoundException('Enrollment request not found');
      if ('userId' in actor && input.status !== 'WITHDRAWN') throw new ForbiddenException();
      if (!canChangeEnrollment(request.status, input.status)) {
        throw new ConflictException('This enrollment cannot transition to the requested status');
      }
      if (input.status === 'REJECTED' && !input.reason?.trim()) {
        throw new BadRequestException('A reason is required when rejecting enrollment');
      }

      if (input.status === 'ENROLLED') {
        const [cohort] = await tx.select().from(programCohorts).where(eq(programCohorts.id, request.cohortId)).for('update');
        if (!cohort || cohort.status === 'COMPLETED') throw new ConflictException('This cohort cannot accept participants');
        const [seats] = await tx.select({ reserved: count() }).from(programEnrollments)
          .where(and(eq(programEnrollments.cohortId, cohort.id), inArray(programEnrollments.status, SEAT_STATUSES)));
        if (seats.reserved >= cohort.capacity) throw new ConflictException('No seats are available');
      }

      const [updated] = await tx.update(programEnrollments).set({
        status: input.status,
        decisionReason: input.reason?.trim() || null,
        attendanceInstructions: input.attendanceInstructions?.trim() || request.attendanceInstructions,
        externalLink: input.externalLink || request.externalLink,
        ...(input.status === 'ENROLLED' && { enrolledAt: new Date() }),
        ...(input.status === 'COMPLETED' && { completedAt: new Date() }),
      }).where(eq(programEnrollments.id, id)).returning();
      await this.audit.record({
        ...('adminId' in actor ? { actorAdminId: actor.adminId } : { actorUserId: actor.userId }),
        action: 'COURSE_ENROLLMENT_STATUS_CHANGED', targetType: 'PROGRAM_ENROLLMENT', targetId: id,
        metadata: { before: request.status, after: updated.status, internalNotes: input.internalNotes?.trim() || undefined },
      }, tx);
      await tx.insert(workflowNotifications).values({
        userId: request.userId, resource: 'COURSE_ENROLLMENT', resourceId: id, status: updated.status,
        message: updated.decisionReason,
      });
      return updated;
    });
  }
}
