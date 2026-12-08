import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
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
  sponsorships,
} from '../schema';
import { CreateProgramDto, EnrollCourseDto, InitialCohortDto } from './programs.dto';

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
      this.database.db.select().from(programs).where(includeInactive ? undefined : eq(programs.isActive, true)).orderBy(asc(programs.title)),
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

  private validateCohortDates(input: InitialCohortDto) {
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
      }).returning();
      await this.audit.record({ actorAdminId: adminId, action: 'COHORT_CREATED', targetType: 'PROGRAM_COHORT', targetId: cohort.id }, tx);
      return cohort;
    });
  }

  async getMyCourses(userId: string) {
    await this.ensureSeeded();
    const enrollments = await this.database.db
      .select({
        enrollmentId: programEnrollments.id,
        enrollmentStatus: programEnrollments.status,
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
      coursesTaken: enrollments.map((e) => ({
        enrollmentId: e.enrollmentId,
        status: e.enrollmentStatus,
        enrolledAt: e.enrolledAt,
        completedAt: e.completedAt,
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
    await this.ensureSeeded();
    const [cohort] = await this.database.db
      .select()
      .from(programCohorts)
      .where(eq(programCohorts.id, cohortId))
      .limit(1);
    if (!cohort) throw new NotFoundException('Cohort not found');

    const [enrollment] = await this.database.db
      .insert(programEnrollments)
      .values({
        cohortId,
        userId,
        status: 'ENROLLED',
        ageBand: input.ageBand ?? null,
      })
      .onConflictDoNothing({ target: [programEnrollments.cohortId, programEnrollments.userId] })
      .returning();

    if (enrollment) return enrollment;
    const [existing] = await this.database.db
      .select()
      .from(programEnrollments)
      .where(and(eq(programEnrollments.cohortId, cohortId), eq(programEnrollments.userId, userId)))
      .limit(1);
    return existing;
  }
}
