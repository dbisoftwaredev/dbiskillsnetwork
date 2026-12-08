import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../database';
import { categories } from '../schema';
import { CreateCategoryDto, UpdateCategoryDto } from './categories.dto';
import { CategorySector, INITIAL_CATEGORIES } from './categories.seed';

function toSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90);
}

@Injectable()
export class CategoriesService {
  private seeded = false;

  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  async ensureSeeded() {
    if (this.seeded) return;
    const existing = await this.database.db.select({ id: categories.id }).from(categories).limit(1);
    if (existing.length > 0) {
      this.seeded = true;
      return;
    }

    for (const item of INITIAL_CATEGORIES) {
      await this.database.db.insert(categories).values(item).onConflictDoNothing({ target: categories.slug });
    }
    this.seeded = true;
  }

  async list(sector?: CategorySector, includeInactive = false) {
    await this.ensureSeeded();
    const rows = await this.database.db
      .select()
      .from(categories)
      .orderBy(asc(categories.sector), asc(categories.name));

    const filtered = rows.filter((row) => {
      if (!includeInactive && !row.isActive) return false;
      if (sector && row.sector !== sector) return false;
      return true;
    });

    return { total: filtered.length, categories: filtered };
  }

  async create(adminId: string, input: CreateCategoryDto) {
    await this.ensureSeeded();
    const slug = toSlug(input.name);
    return this.database.db.transaction(async (tx) => {
      const [created] = await tx.insert(categories).values({
        slug, name: input.name.trim(), sector: input.sector, description: input.description.trim(),
        createdByAdminId: adminId,
      }).onConflictDoNothing({ target: categories.slug }).returning();
      if (!created) throw new ConflictException('A category with this name already exists');
      await this.audit.record({
        actorAdminId: adminId, action: 'CATEGORY_CREATED', targetType: 'CATEGORY', targetId: created.id,
        metadata: { slug: created.slug, sector: created.sector },
      }, tx);
      return created;
    });
  }

  async update(adminId: string, categoryId: string, input: UpdateCategoryDto) {
    await this.ensureSeeded();
    return this.database.db.transaction(async (tx) => {
      const [existing] = await tx.select().from(categories).where(eq(categories.id, categoryId)).for('update');
      if (!existing) throw new NotFoundException('Category not found');
      const fields = {
        ...(input.name !== undefined && { name: input.name.trim() }),
        ...(input.sector !== undefined && { sector: input.sector }),
        ...(input.description !== undefined && { description: input.description.trim() }),
        ...(input.isActive !== undefined && { isActive: input.isActive }),
      };
      if (!Object.keys(fields).length) return existing;
      const [updated] = await tx.update(categories).set(fields).where(eq(categories.id, categoryId)).returning();
      await this.audit.record({
        actorAdminId: adminId, action: 'CATEGORY_UPDATED', targetType: 'CATEGORY', targetId: categoryId,
        metadata: { ...fields },
      }, tx);
      return updated;
    });
  }
}
