import { StorageService } from '../storage/storage.service';
import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNotNull, ne, or, sql } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../database';
import {
  credentialWalletItems,
  explorerSnapshots,
  organizationMembers,
  organizations,
  passportSkills,
  programEnrollments,
  skills,
  talentProfiles,
  talentProfileEntries,
  taxonomyDomains,
  userProfiles,
  users,
  workflowNotifications,
} from '../schema';
import {
  AddPassportSkillDto,
  DecideRplDto,
  IssueCertificateDto,
  PrivateProfileEntryDto,
  SubmitCredentialDto,
  UpdateCredentialEvidenceDto,
  UpdatePassportVisibilityDto,
  UpdateTalentProfileDto,
} from './passport.dto';
import {
  buildDefaultHandle,
  buildRplVerifiedLabel,
  canAccessPassport,
  formatPublicPassport,
  isCurrentCredential,
  validateRplDecision,
} from './passport.policy';

@Injectable()
export class PassportService {
  constructor(
    private readonly database: DatabaseService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  private async ensureTalentProfile(userId: string) {
    const [existing] = await this.database.db
      .select()
      .from(talentProfiles)
      .where(eq(talentProfiles.userId, userId))
      .limit(1);
    if (existing) return existing;

    const [profile] = await this.database.db
      .select({ displayName: userProfiles.displayName })
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);

    const handle = buildDefaultHandle(profile?.displayName, userId);
    const [created] = await this.database.db
      .insert(talentProfiles)
      .values({ userId, handle })
      .onConflictDoNothing({ target: talentProfiles.userId })
      .returning();

    if (created) return created;
    const [reloaded] = await this.database.db
      .select()
      .from(talentProfiles)
      .where(eq(talentProfiles.userId, userId))
      .limit(1);
    return reloaded;
  }

  private async fetchSkillViews(userId: string) {
    return this.database.db
      .select({
        id: passportSkills.id,
        skillId: skills.id,
        skillSlug: skills.slug,
        skillName: skills.name,
        domainName: taxonomyDomains.name,
        safetyCritical: skills.safetyCritical,
        evidenceTier: passportSkills.evidenceTier,
        confidence: passportSkills.confidence,
        proficiency: passportSkills.proficiency,
        selfRating: passportSkills.selfRating,
        verificationSource: passportSkills.verificationSource,
        verifiedLabel: passportSkills.verifiedLabel,
        verifiedCredentialId: passportSkills.verifiedCredentialId,
        evidenceNote: passportSkills.evidenceNote,
      })
      .from(passportSkills)
      .innerJoin(skills, eq(passportSkills.skillId, skills.id))
      .innerJoin(taxonomyDomains, eq(skills.domainId, taxonomyDomains.id))
      .where(eq(passportSkills.userId, userId))
      .orderBy(asc(taxonomyDomains.displayOrder), asc(skills.name));
  }

  listPrivateEntries(userId: string, offset: number, limit: number) {
    return this.database.db.select().from(talentProfileEntries).where(eq(talentProfileEntries.userId, userId))
      .orderBy(desc(talentProfileEntries.createdAt), talentProfileEntries.id).limit(limit).offset(offset);
  }

  async savePrivateEntry(userId: string, input: PrivateProfileEntryDto, id?: string) {
    const values = { kind: input.kind, title: input.title.trim(), organization: input.organization?.trim() || null,
      description: input.description?.trim() || null };
    if (values.title.length < 2) throw new BadRequestException('Title is required');
    const [item] = id
      ? await this.database.db.update(talentProfileEntries).set(values)
        .where(and(eq(talentProfileEntries.id, id), eq(talentProfileEntries.userId, userId))).returning()
      : await this.database.db.insert(talentProfileEntries).values({ ...values, userId }).returning();
    if (!item) throw new NotFoundException('Private profile entry not found');
    return item;
  }

  async deletePrivateEntry(userId: string, id: string) {
    const [deleted] = await this.database.db.delete(talentProfileEntries)
      .where(and(eq(talentProfileEntries.id, id), eq(talentProfileEntries.userId, userId)))
      .returning({ id: talentProfileEntries.id });
    if (!deleted) throw new NotFoundException('Private profile entry not found');
    return { id, deleted: true };
  }

  async getMyProfile(userId: string) {
    const tp = await this.ensureTalentProfile(userId);
    const [userProfile] = await this.database.db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, userId))
      .limit(1);
    const mySkills = await this.fetchSkillViews(userId);

    const completionFields = [
      Boolean(userProfile?.displayName),
      Boolean(userProfile?.location),
      Boolean(userProfile?.primaryGoal),
      Boolean(tp.headline),
      Boolean(tp.bio),
      mySkills.length > 0,
    ];
    const completionPercent = Math.round((completionFields.filter(Boolean).length / completionFields.length) * 100);

    return {
      userId,
      handle: tp.handle,
      displayName: userProfile?.displayName ?? null,
      location: userProfile?.location ?? null,
      state: userProfile?.state ?? null,
      lga: userProfile?.lga ?? null,
      primaryGoal: userProfile?.primaryGoal ?? null,
      targetOccupation: userProfile?.targetOccupation ?? null,
      headline: tp.headline,
      bio: tp.bio,
      availabilityStatus: tp.availabilityStatus,
      workPreferences: tp.workPreferences ?? null,
      passportVisibility: tp.passportVisibility,
      completionPercent,
      skillsCount: mySkills.length,
    };
  }

  async updateMyProfile(userId: string, input: UpdateTalentProfileDto) {
    await this.ensureTalentProfile(userId);

    return this.database.db.transaction(async (tx) => {
      if (input.handle) {
        const [taken] = await tx
          .select({ userId: talentProfiles.userId })
          .from(talentProfiles)
          .where(eq(talentProfiles.handle, input.handle))
          .limit(1);
        if (taken && taken.userId !== userId) {
          throw new ConflictException('Passport handle is already taken');
        }
      }

      const updates: Partial<typeof talentProfiles.$inferInsert> = { updatedAt: new Date() };
      if (input.handle !== undefined) updates.handle = input.handle;
      if (input.headline !== undefined) updates.headline = input.headline;
      if (input.bio !== undefined) updates.bio = input.bio;
      if (input.availabilityStatus !== undefined) updates.availabilityStatus = input.availabilityStatus;
      if (input.workPreferences !== undefined) updates.workPreferences = input.workPreferences;

      await tx.update(talentProfiles).set(updates).where(eq(talentProfiles.userId, userId));

      let redeemedSnapshot: { snapshotId: string; roleSlug: string; readinessBand: string; readinessScore: number } | null = null;
      if (input.explorerHandoffToken) {
        if (!input.confirmExplorerSnapshot) {
          throw new BadRequestException('confirmExplorerSnapshot must be true to redeem an Explorer snapshot');
        }
        const tokenHash = createHash('sha256').update(input.explorerHandoffToken).digest('hex');
        const [snapshot] = await tx
          .select()
          .from(explorerSnapshots)
          .where(eq(explorerSnapshots.tokenHash, tokenHash))
          .limit(1)
          .for('update');

        if (!snapshot) throw new NotFoundException('Explorer snapshot token not found');
        if (snapshot.redeemedAt) throw new ConflictException('Explorer snapshot token has already been redeemed');
        if (snapshot.expiresAt <= new Date()) throw new BadRequestException('Explorer snapshot token has expired');

        await tx
          .update(explorerSnapshots)
          .set({ redeemedAt: new Date(), redeemedByUserId: userId })
          .where(eq(explorerSnapshots.id, snapshot.id));

        if (snapshot.matchedSkillSlugs.length > 0) {
          const matchedSkills = await tx
            .select({ id: skills.id })
            .from(skills)
            .where(inArray(skills.slug, snapshot.matchedSkillSlugs));
          for (const skill of matchedSkills) {
            await tx.insert(passportSkills).values({
              userId,
              skillId: skill.id,
              evidenceTier: 'DECLARED',
              confidence: 'INSUFFICIENT_EVIDENCE',
              proficiency: null,
              verificationSource: 'NONE',
              evidenceNote: 'Imported from Career Readiness Explorer',
            }).onConflictDoNothing({ target: [passportSkills.userId, passportSkills.skillId] });
          }
        }

        redeemedSnapshot = {
          snapshotId: snapshot.id,
          roleSlug: snapshot.roleSlug,
          readinessBand: snapshot.readinessBand,
          readinessScore: snapshot.readinessScore,
        };
      }

      return { updated: true, redeemedSnapshot };
    }).then(async (res) => ({
      ...(await this.getMyProfile(userId)),
      redeemedSnapshot: res.redeemedSnapshot,
    }));
  }

  async addPassportSkill(userId: string, input: AddPassportSkillDto) {
    await this.ensureTalentProfile(userId);
    const [skill] = await this.database.db
      .select({ id: skills.id, name: skills.name })
      .from(skills)
      .where(eq(skills.id, input.skillId))
      .limit(1);
    if (!skill) throw new NotFoundException('Taxonomy skill not found');

    const [created] = await this.database.db
      .insert(passportSkills)
      .values({
        userId,
        skillId: input.skillId,
        evidenceTier: 'DECLARED',
        confidence: 'INSUFFICIENT_EVIDENCE',
        proficiency: null,
        selfRating: input.selfRating ?? null,
        verificationSource: 'NONE',
        verifiedLabel: null,
        evidenceNote: input.evidenceNote?.trim() || null,
      })
      .onConflictDoUpdate({
        target: [passportSkills.userId, passportSkills.skillId],
        set: {
          selfRating: input.selfRating ?? null,
          evidenceNote: input.evidenceNote?.trim() || null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return created;
  }

  async removePassportSkill(userId: string, passportSkillId: string) {
    const deleted = await this.database.db
      .delete(passportSkills)
      .where(and(eq(passportSkills.id, passportSkillId), eq(passportSkills.userId, userId)))
      .returning({ id: passportSkills.id });
    if (deleted.length === 0) throw new NotFoundException('Passport skill not found');
    return { deleted: true, id: passportSkillId };
  }

  async getMyPassport(userId: string) {
    const profile = await this.getMyProfile(userId);
    const mySkills = await this.fetchSkillViews(userId);
    const credentials = await this.listMyCredentials(userId);

    return {
      ...profile,
      skills: mySkills.map((s) => ({
        ...s,
        proficiency: s.proficiency ? Number(s.proficiency) : null,
      })),
      credentials,
      qrVerificationPath: `/p/${profile.handle}`,
    };
  }

  async updateVisibility(userId: string, input: UpdatePassportVisibilityDto) {
    await this.ensureTalentProfile(userId);
    await this.database.db
      .update(talentProfiles)
      .set({ passportVisibility: input.visibility, updatedAt: new Date() })
      .where(eq(talentProfiles.userId, userId));
    return { visibility: input.visibility };
  }

  async getPublicPassport(handle: string, viewerUserId?: string) {
    const [tp] = await this.database.db
      .select()
      .from(talentProfiles)
      .where(eq(talentProfiles.handle, handle))
      .limit(1);
    if (!tp) throw new NotFoundException('Digital Skills Passport not found');

    const isOwner = Boolean(viewerUserId && viewerUserId === tp.userId);
    let isVerifiedEmployerMember = false;
    if (!isOwner && viewerUserId && tp.passportVisibility === 'EMPLOYERS_ONLY') {
      const verifiedMembership = await this.database.db
        .select({ id: organizations.id })
        .from(organizationMembers)
        .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
        .where(and(
          eq(organizationMembers.userId, viewerUserId),
          eq(organizations.verificationStatus, 'VERIFIED'),
        ))
        .limit(1);
      isVerifiedEmployerMember = verifiedMembership.length > 0;
    }

    if (!canAccessPassport(tp.passportVisibility, { isOwner, isVerifiedEmployerMember })) {
      throw new ForbiddenException('This Digital Skills Passport is restricted');
    }

    const [userProfile] = await this.database.db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, tp.userId))
      .limit(1);
    const skillViews = await this.fetchSkillViews(tp.userId);
    const published = await this.database.db.select({
      id: credentialWalletItems.id, title: credentialWalletItems.title, issuer: credentialWalletItems.issuer,
      certificateNumber: credentialWalletItems.certificateNumber,
      certificateTitle: credentialWalletItems.certificateTitle,
      locationLabel: credentialWalletItems.locationLabel,
      dateRangeLabel: credentialWalletItems.dateRangeLabel,
      issueDate: credentialWalletItems.issueDate, expiryDate: credentialWalletItems.expiryDate,
      verifiedAt: credentialWalletItems.decidedAt, mappedSkillIds: credentialWalletItems.mappedSkillIds,
    }).from(credentialWalletItems).where(and(eq(credentialWalletItems.userId, tp.userId),
      eq(credentialWalletItems.rplStatus, 'APPROVED'), eq(credentialWalletItems.publicVisible, true)));
    const credentials = published.filter(item => isCurrentCredential(item.expiryDate));
    const publicSkills = skillViews.filter(skill => skill.evidenceTier === 'VERIFIED' && skill.confidence === 'VERIFIED'
      && (skill.verificationSource !== 'RPL_CERTIFICATION'
        || credentials.some(credential => credential.id === skill.verifiedCredentialId)));

    return {
      ...formatPublicPassport({
      handle: tp.handle,
      displayName: userProfile?.displayName ?? null,
      headline: tp.headline,
      bio: tp.bio,
      location: userProfile?.location ?? null,
      state: userProfile?.state ?? null,
      lga: userProfile?.lga ?? null,
      primaryGoal: userProfile?.primaryGoal ?? null,
      targetOccupation: userProfile?.targetOccupation ?? null,
      availabilityStatus: tp.availabilityStatus,
        visibility: tp.passportVisibility,
        skills: publicSkills,
      }),
      credentials: credentials.map(({ mappedSkillIds, ...credential }) => ({
        ...credential,
        status: 'VERIFIED',
        verificationMethod: 'RPL',
        competencies: publicSkills.filter(skill => mappedSkillIds.includes(skill.skillId))
          .map(skill => ({ id: skill.skillId, name: skill.skillName })),
      })),
    };
  }


  private async requireCredentialEvidence(userId: string, key: string) {
    if (!key?.startsWith('rpl-credential/' + userId + '/')) throw new BadRequestException('Upload credential evidence first');
    await this.storage.requireUploadedObject(userId, key);
  }

  async updateCredentialVisibility(userId: string, credentialId: string, publicVisible: boolean) {
    const [item] = await this.database.db.update(credentialWalletItems).set({ publicVisible, updatedAt: new Date() })
      .where(and(eq(credentialWalletItems.id, credentialId), eq(credentialWalletItems.userId, userId),
        publicVisible ? eq(credentialWalletItems.rplStatus, 'APPROVED') : undefined))
      .returning({ id: credentialWalletItems.id, publicVisible: credentialWalletItems.publicVisible });
    if (!item) throw new NotFoundException('Eligible credential not found');
    return item;
  }

  async resubmitEvidence(userId: string, id: string, input: UpdateCredentialEvidenceDto) {
    const objectKey = input.objectKey.trim();
    await this.requireCredentialEvidence(userId, objectKey);
    return this.database.db.transaction(async (tx) => {
      const [item] = await tx.update(credentialWalletItems).set({
        objectKey, documentName: input.documentName.trim(), documentSha256: input.documentSha256,
        rplStatus: 'PENDING', updatedAt: new Date(),
      }).where(and(eq(credentialWalletItems.id, id), eq(credentialWalletItems.userId, userId),
        eq(credentialWalletItems.rplStatus, 'EVIDENCE_REQUIRED'))).returning();
      if (!item) throw new NotFoundException('Credential awaiting evidence not found');
      await this.audit.record({ actorUserId: userId, action: 'RPL_EVIDENCE_RESUBMITTED',
        targetType: 'CREDENTIAL_WALLET_ITEM', targetId: id }, tx);
      return item;
    });
  }

  async submitCredential(userId: string, input: SubmitCredentialDto) {
    if (input.issueDate && input.expiryDate && input.issueDate > input.expiryDate) {
      throw new BadRequestException('Expiry date must be on or after issue date');
    }
    await this.requireCredentialEvidence(userId, input.objectKey.trim());
    await this.ensureTalentProfile(userId);
    const validSkills = await this.database.db
      .select({ id: skills.id })
      .from(skills)
      .where(inArray(skills.id, input.mappedSkillIds));
    if (validSkills.length !== input.mappedSkillIds.length) {
      throw new BadRequestException('One or more mappedSkillIds do not exist in the taxonomy');
    }

    const [item] = await this.database.db
      .insert(credentialWalletItems)
      .values({
        userId,
        title: input.title.trim(),
        qualificationCode: input.qualificationCode?.trim() || null,
        issuer: input.issuer.trim(),
        documentName: input.documentName.trim(),
        documentSha256: input.documentSha256,
        objectKey: input.objectKey.trim(),
        issueDate: input.issueDate?.trim() || null,
        expiryDate: input.expiryDate?.trim() || null,
        mappedSkillIds: input.mappedSkillIds,
        rplRequested: true,
        rplStatus: 'PENDING',
        notes: input.notes?.trim() || null,
      })
      .returning();

    await this.audit.record({
      actorUserId: userId,
      action: 'RPL_CREDENTIAL_SUBMITTED',
      targetType: 'CREDENTIAL_WALLET_ITEM',
      targetId: item.id,
      metadata: {
        qualificationCode: item.qualificationCode,
        issuer: item.issuer,
        mappedSkillIds: item.mappedSkillIds,
      },
    });

    return item;
  }

  listMyCredentials(userId: string) {
    return this.database.db
      .select()
      .from(credentialWalletItems)
      .where(eq(credentialWalletItems.userId, userId))
      .orderBy(desc(credentialWalletItems.createdAt));
  }

  async deleteMyCredential(userId: string, credentialId: string) {
    const [deleted] = await this.database.db
      .delete(credentialWalletItems)
      .where(and(eq(credentialWalletItems.id, credentialId), eq(credentialWalletItems.userId, userId)))
      .returning();
    if (!deleted) {
      throw new NotFoundException('Credential wallet item not found');
    }

    await this.audit.record({
      actorUserId: userId,
      action: 'RPL_CREDENTIAL_DELETED',
      targetType: 'CREDENTIAL_WALLET_ITEM',
      targetId: credentialId,
      metadata: { title: deleted.title, issuer: deleted.issuer },
    });

    return { deleted: true, id: credentialId };
  }

  async listPendingRplVerifications(offset = 0, limit = 100, status: 'PENDING' | 'APPROVED' | 'EVIDENCE_REQUIRED' = 'PENDING') {
    const items = await this.database.db
      .select({
        rplStatus: credentialWalletItems.rplStatus,
        credentialId: credentialWalletItems.id,
        userId: credentialWalletItems.userId,
        talentEmail: users.email,
        title: credentialWalletItems.title,
        qualificationCode: credentialWalletItems.qualificationCode,
        issuer: credentialWalletItems.issuer,
        documentName: credentialWalletItems.documentName,
        documentSha256: credentialWalletItems.documentSha256,
        issueDate: credentialWalletItems.issueDate,
        expiryDate: credentialWalletItems.expiryDate,
        mappedSkillIds: credentialWalletItems.mappedSkillIds,
        notes: credentialWalletItems.notes,
        submittedAt: credentialWalletItems.createdAt,
      })
      .from(credentialWalletItems)
      .innerJoin(users, eq(credentialWalletItems.userId, users.id))
      .where(eq(credentialWalletItems.rplStatus, status))
      .orderBy(asc(credentialWalletItems.createdAt), credentialWalletItems.id).limit(limit).offset(offset);
    const ids = [...new Set(items.flatMap(item => item.mappedSkillIds))];
    const taxonomy = ids.length ? await this.database.db.select({ id: skills.id, name: skills.name })
      .from(skills).where(inArray(skills.id, ids)) : [];
    return items.map(item => ({ ...item, competencies: taxonomy.filter(skill => item.mappedSkillIds.includes(skill.id)) }));

  }

  async getReviewEvidence(credentialId: string, adminId: string) {
    const [item] = await this.database.db.select({ userId: credentialWalletItems.userId, objectKey: credentialWalletItems.objectKey })
      .from(credentialWalletItems).where(eq(credentialWalletItems.id, credentialId));
    if (!item?.objectKey?.startsWith('rpl-credential/' + item.userId + '/')) throw new NotFoundException('Review evidence not found');
    await this.audit.record({ actorAdminId: adminId, action: 'RPL_EVIDENCE_VIEWED', targetType: 'CREDENTIAL_WALLET_ITEM', targetId: credentialId });
    return { userId: item.userId, objectKey: item.objectKey };
  }

  async decideRplVerification(credentialId: string, adminId: string, input: DecideRplDto) {
    const error = validateRplDecision(input.decision, input.reason);
    if (error) throw new BadRequestException(error);

    return this.database.db.transaction(async (tx) => {
      const [item] = await tx
        .select()
        .from(credentialWalletItems)
        .where(eq(credentialWalletItems.id, credentialId))
        .limit(1)
        .for('update');
      if (!item) throw new NotFoundException('Credential not found');
      if (input.decision === 'REVOKE' ? item.rplStatus !== 'APPROVED' : item.rplStatus !== 'PENDING') {
        throw new ConflictException('This credential is not eligible for that decision');
      }
      const selectedSkillIds = [...new Set(input.verifiedSkillIds ?? [])];
      if (input.decision === 'APPROVE') {
        if (input.reviewConfirmed !== true || !input.reason?.trim()) {
          throw new BadRequestException('Approval requires a review reason and completed credential checks');
        }
        if (!item.objectKey || !isCurrentCredential(item.expiryDate)) {
          throw new BadRequestException('Current credential evidence is required for approval');
        }
        if (selectedSkillIds.length > 0) {
          const known = await tx.select({ id: skills.id }).from(skills).where(inArray(skills.id, selectedSkillIds));
          if (known.length !== selectedSkillIds.length) throw new BadRequestException('Unknown verified competency');
        }
      }

      const now = new Date();
      const statuses = { APPROVE: 'APPROVED', REJECT: 'REJECTED', REQUEST_EVIDENCE: 'EVIDENCE_REQUIRED', REVOKE: 'REVOKED' } as const;
      const status = statuses[input.decision];
      await tx
        .update(credentialWalletItems)
        .set({
          rplStatus: status,
          ...(status === 'APPROVED' && { mappedSkillIds: selectedSkillIds }),
          ...(status === 'REVOKED' && { publicVisible: false }),
          decidedByAdminId: adminId,
          decisionReason: input.reason?.trim() || null,
          decidedAt: now,
          updatedAt: now,
        })
        .where(eq(credentialWalletItems.id, credentialId));

      let verifiedLabel: string | null = null;
      if (input.decision === 'APPROVE') {
        verifiedLabel = buildRplVerifiedLabel(item.qualificationCode, item.title);
        for (const skillId of selectedSkillIds) {
          await tx
            .insert(passportSkills)
            .values({
              userId: item.userId,
              skillId,
              evidenceTier: 'VERIFIED',
              confidence: 'VERIFIED',
              proficiency: null,
              verificationSource: 'RPL_CERTIFICATION',
              verifiedLabel,
              verifiedCredentialId: item.id,
            })
            .onConflictDoUpdate({
              target: [passportSkills.userId, passportSkills.skillId],
              setWhere: ne(passportSkills.verificationSource, 'SKILLVERIFY_ASSESSMENT'),
              set: {
                evidenceTier: 'VERIFIED',
                confidence: 'VERIFIED',
                verificationSource: 'RPL_CERTIFICATION',
                verifiedLabel,
                verifiedCredentialId: item.id,
                updatedAt: now,
              },
            });
        }
      }

      await this.audit.record({
        actorAdminId: adminId,
        action: 'RPL_VERIFICATION_' + status,
        targetType: 'CREDENTIAL_WALLET_ITEM',
        targetId: credentialId,
        metadata: {
          talentUserId: item.userId,
          reviewConfirmed: input.reviewConfirmed ?? undefined,
          internalNotes: input.internalNotes?.trim() || undefined,
          mappedSkillIds: item.mappedSkillIds,
          verifiedLabel,
          reason: input.reason?.trim() || null,
        },
      }, tx);

      await tx.insert(workflowNotifications).values({
        userId: item.userId, resource: 'CREDENTIAL', resourceId: credentialId,
        status, message: input.reason?.trim() || null,
      });
      return {
        credentialId,
        rplStatus: status,
        verifiedLabel,
        promotedSkillIds: input.decision === 'APPROVE' ? selectedSkillIds : [],
      };
    });
  }

  async listAdminCertificates(q?: string, offset = 0, limit = 25) {
    const conditions = [
      eq(credentialWalletItems.rplStatus, 'APPROVED'),
      or(isNotNull(credentialWalletItems.certificateNumber), isNotNull(credentialWalletItems.decidedByAdminId))!,
    ];
    if (q?.trim()) {
      const pattern = `%${q.trim().toLowerCase()}%`;
      conditions.push(
        or(
          sql`lower(${credentialWalletItems.title}) like ${pattern}`,
          sql`lower(coalesce(${credentialWalletItems.certificateNumber}, '')) like ${pattern}`,
          sql`lower(${users.email}) like ${pattern}`,
          sql`lower(coalesce(${userProfiles.displayName}, '')) like ${pattern}`,
        )!,
      );
    }

    return this.database.db
      .select({
        id: credentialWalletItems.id,
        userId: credentialWalletItems.userId,
        displayName: userProfiles.displayName,
        email: users.email,
        handle: talentProfiles.handle,
        title: credentialWalletItems.title,
        certificateNumber: credentialWalletItems.certificateNumber,
        certificateTitle: credentialWalletItems.certificateTitle,
        issuer: credentialWalletItems.issuer,
        locationLabel: credentialWalletItems.locationLabel,
        dateRangeLabel: credentialWalletItems.dateRangeLabel,
        issueDate: credentialWalletItems.issueDate,
        rplStatus: credentialWalletItems.rplStatus,
        publicVisible: credentialWalletItems.publicVisible,
        createdAt: credentialWalletItems.createdAt,
      })
      .from(credentialWalletItems)
      .innerJoin(users, eq(credentialWalletItems.userId, users.id))
      .leftJoin(userProfiles, eq(users.id, userProfiles.userId))
      .leftJoin(talentProfiles, eq(users.id, talentProfiles.userId))
      .where(and(...conditions))
      .orderBy(desc(credentialWalletItems.createdAt))
      .offset(offset)
      .limit(limit);
  }

  async issueCertificates(adminId: string, input: IssueCertificateDto) {
    const title = input.title.trim();
    const locationLabel = input.locationLabel.trim();
    const dateRangeLabel = input.dateRangeLabel.trim();
    const issueDate = input.issueDate.trim();
    const issuer = input.issuer?.trim() || 'Digital Bridge Institute';
    const certificateTitle = input.certificateTitle?.trim() || 'Certificate of Attendance';
    const mappedSkillIds = Array.from(new Set(input.mappedSkillIds ?? []));

    if (mappedSkillIds.length > 0) {
      const validSkills = await this.database.db
        .select({ id: skills.id })
        .from(skills)
        .where(inArray(skills.id, mappedSkillIds));
      if (validSkills.length !== mappedSkillIds.length) {
        throw new BadRequestException('One or more mappedSkillIds do not exist');
      }
    }

    const userIdSet = new Set(input.userIds ?? []);
    if (input.cohortId) {
      const enrolledRows = await this.database.db
        .select({ userId: programEnrollments.userId })
        .from(programEnrollments)
        .where(
          and(
            eq(programEnrollments.cohortId, input.cohortId),
            inArray(programEnrollments.status, ['ENROLLED', 'IN_PROGRESS', 'COMPLETED']),
          ),
        );
      for (const row of enrolledRows) {
        userIdSet.add(row.userId);
      }
    }

    const targetUserIds = Array.from(userIdSet);
    if (targetUserIds.length === 0) {
      throw new BadRequestException('No eligible enrolled trainees or selected users found to issue certificates to');
    }

    const existingRows = await this.database.db
      .select({ userId: credentialWalletItems.userId })
      .from(credentialWalletItems)
      .where(
        and(
          inArray(credentialWalletItems.userId, targetUserIds),
          sql`lower(${credentialWalletItems.title}) = ${title.toLowerCase()}`,
          eq(credentialWalletItems.issueDate, issueDate),
          eq(credentialWalletItems.rplStatus, 'APPROVED'),
        ),
      );
    const alreadyIssuedSet = new Set(existingRows.map((row) => row.userId));

    const year = /^\d{4}/.test(issueDate) ? issueDate.slice(0, 4) : String(new Date().getUTCFullYear());
    let issuedCount = 0;
    let skippedCount = 0;
    const certificates: Array<{ id: string; userId: string; certificateNumber: string }> = [];

    await this.database.db.transaction(async (tx) => {
      const now = new Date();
      for (const userId of targetUserIds) {
        if (alreadyIssuedSet.has(userId)) {
          skippedCount += 1;
          continue;
        }
        const certificateNumber = `DBI-CERT-${year}-${randomBytes(3).toString('hex').toUpperCase()}`;
        const [created] = await tx
          .insert(credentialWalletItems)
          .values({
            userId,
            title,
            certificateNumber,
            certificateTitle,
            locationLabel,
            dateRangeLabel,
            qualificationCode: input.qualificationCode?.trim() || null,
            issuer,
            documentName: `${certificateNumber}.pdf`,
            documentSha256: createHash('sha256').update(certificateNumber).digest('hex'),
            issueDate,
            mappedSkillIds,
            rplRequested: false,
            publicVisible: true,
            rplStatus: 'APPROVED',
            decidedByAdminId: adminId,
            decidedAt: now,
          })
          .returning({ id: credentialWalletItems.id });

        for (const skillId of mappedSkillIds) {
          await tx
            .insert(passportSkills)
            .values({
              userId,
              skillId,
              evidenceTier: 'VERIFIED',
              confidence: 'VERIFIED',
              proficiency: '4.0',
              verificationSource: 'RPL_CERTIFICATION',
              verifiedLabel: `Verified via ${certificateNumber}`,
              verifiedCredentialId: created.id,
              evidenceNote: `Verified by Digital Bridge Institute (${certificateNumber})`,
            })
            .onConflictDoUpdate({
              target: [passportSkills.userId, passportSkills.skillId],
              set: {
                evidenceTier: 'VERIFIED',
                confidence: 'VERIFIED',
                verificationSource: 'RPL_CERTIFICATION',
                verifiedLabel: `Verified via ${certificateNumber}`,
                verifiedCredentialId: created.id,
                updatedAt: now,
              },
            });
        }

        issuedCount += 1;
        certificates.push({ id: created.id, userId, certificateNumber });
      }

      await this.audit.record(
        {
          actorAdminId: adminId,
          action: 'CERTIFICATES_ISSUED_BY_ADMIN',
          targetType: 'CREDENTIAL_WALLET_ITEM',
          targetId: certificates[0]?.id ?? input.cohortId ?? adminId,
          metadata: { title, issuedCount, skippedCount, cohortId: input.cohortId ?? null },
        },
        tx,
      );
    });

    return { issuedCount, skippedCount, certificates };
  }

  async revokeIssuedCertificate(adminId: string, credentialId: string) {
    const [existing] = await this.database.db
      .select({ id: credentialWalletItems.id, certificateNumber: credentialWalletItems.certificateNumber, userId: credentialWalletItems.userId })
      .from(credentialWalletItems)
      .where(eq(credentialWalletItems.id, credentialId))
      .limit(1);
    if (!existing) {
      throw new NotFoundException('Certificate not found');
    }

    await this.database.db
      .update(credentialWalletItems)
      .set({ rplStatus: 'REVOKED', publicVisible: false, decidedByAdminId: adminId, decidedAt: new Date(), updatedAt: new Date() })
      .where(eq(credentialWalletItems.id, credentialId));

    await this.audit.record({
      actorAdminId: adminId,
      action: 'CERTIFICATE_REVOKED_BY_ADMIN',
      targetType: 'CREDENTIAL_WALLET_ITEM',
      targetId: credentialId,
      metadata: { certificateNumber: existing.certificateNumber, userId: existing.userId },
    });

    return { revoked: true, id: credentialId };
  }
}
