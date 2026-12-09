import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import { readConfig } from '../config';
import { DatabaseService } from '../database';
import {
  communicationPreferences,
  consentRecords,
  organizationMembers,
  organizations,
  userProfiles,
  users,
  workflowNotifications,
} from '../schema';
import { UpdateCommunicationPreferencesDto, UpdateMeDto } from './users.dto';
import { canCompleteOnboarding, DEFAULT_COMMUNICATION_PREFERENCES } from './users.policy';
import { validateNigerianStateAndLga } from '../locations/data/nigeria-states-lgas.data';

@Injectable()
export class UsersService {
  listNotifications(userId: string, offset: number, limit: number) {
    return this.database.db.select({
      id: workflowNotifications.id, resource: workflowNotifications.resource, resourceId: workflowNotifications.resourceId,
      status: workflowNotifications.status, message: workflowNotifications.message, createdAt: workflowNotifications.createdAt,
    }).from(workflowNotifications).where(eq(workflowNotifications.userId, userId))
      .orderBy(desc(workflowNotifications.createdAt), workflowNotifications.id).limit(limit).offset(offset);
  }

  constructor(private readonly database: DatabaseService, private readonly audit: AuditService) {}

  async getMe(userId: string) {
    const db = this.database.db;
    const [user] = await db.select({
      id: users.id,
      email: users.email,
      accountType: users.accountType,
      emailVerified: users.emailVerifiedAt,
      mfaEnabled: users.mfaEnabled,
      createdAt: users.createdAt,
    }).from(users).where(eq(users.id, userId)).limit(1);
    if (!user) throw new NotFoundException('User not found');

    const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
    const memberships = await db.select({
      organizationId: organizations.id,
      name: organizations.name,
      verificationStatus: organizations.verificationStatus,
      role: organizationMembers.role,
    }).from(organizationMembers)
      .innerJoin(organizations, eq(organizationMembers.organizationId, organizations.id))
      .where(eq(organizationMembers.userId, userId));

    return {
      id: user.id,
      email: user.email,
      accountType: user.accountType,
      emailVerified: user.emailVerified !== null,
      mfaEnabled: user.mfaEnabled,
      createdAt: user.createdAt,
      profile: {
        displayName: profile?.displayName ?? null,
        firstName: profile?.firstName ?? null,
        otherNames: profile?.otherNames ?? null,
        surname: profile?.surname ?? null,
        dateOfBirth: profile?.dateOfBirth ?? null,
        gender: profile?.gender ?? null,
        maritalStatus: profile?.maritalStatus ?? null,
        stateOfOrigin: profile?.stateOfOrigin ?? null,
        lgaOfOrigin: profile?.lgaOfOrigin ?? null,
        stateOfResidence: profile?.stateOfResidence ?? profile?.state ?? null,
        location: profile?.location ?? null,
        state: profile?.state ?? null,
        lga: profile?.lga ?? null,
        ageBand: profile?.ageBand ?? null,
        complete: Boolean(
          (profile?.displayName || profile?.firstName) &&
            profile?.primaryGoal &&
            profile?.targetOccupation,
        ),
      },
      onboarding: {
        primaryGoal: profile?.primaryGoal ?? null,
        persona: profile?.persona ?? null,
        targetOccupation: profile?.targetOccupation ?? null,
        step: profile?.onboardingStep ?? 'GOAL',
        completedAt: profile?.onboardingCompletedAt ?? null,
      },
      memberships,
    };
  }

  async updateMe(userId: string, input: UpdateMeDto) {
    const db = this.database.db;
    const [existing] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);
    const goal = input.primaryGoal ?? existing?.primaryGoal ?? null;
    const completing = input.onboardingStep === 'COMPLETED';
    if (completing && !canCompleteOnboarding(goal)) {
      throw new BadRequestException('Choose a primary goal before completing onboarding');
    }

    let resolvedState = existing?.state ?? null;
    let resolvedLga = existing?.lga ?? null;
    let derivedLocation: string | undefined;

    if (input.state !== undefined || input.lga !== undefined) {
      const nextState = input.state !== undefined ? input.state : existing?.state;
      const nextLga = input.lga !== undefined
        ? input.lga
        : (input.state !== undefined && input.state !== existing?.state ? null : existing?.lga);
      const checked = validateNigerianStateAndLga(nextState, nextLga);
      if (checked.error) throw new BadRequestException(checked.error);
      resolvedState = checked.state;
      resolvedLga = checked.lga;
      if (input.location === undefined && resolvedState) {
        derivedLocation = resolvedLga ? `${resolvedLga}, ${resolvedState}` : resolvedState;
      }
    }

    let resolvedStateOfOrigin = existing?.stateOfOrigin ?? null;
    let resolvedLgaOfOrigin = existing?.lgaOfOrigin ?? null;
    if (input.stateOfOrigin !== undefined || input.lgaOfOrigin !== undefined) {
      const nextOriginState = input.stateOfOrigin !== undefined ? input.stateOfOrigin : existing?.stateOfOrigin;
      const nextOriginLga = input.lgaOfOrigin !== undefined
        ? input.lgaOfOrigin
        : (input.stateOfOrigin !== undefined && input.stateOfOrigin !== existing?.stateOfOrigin
            ? null
            : existing?.lgaOfOrigin);
      const checkedOrigin = validateNigerianStateAndLga(nextOriginState, nextOriginLga);
      if (checkedOrigin.error) throw new BadRequestException(checkedOrigin.error);
      resolvedStateOfOrigin = checkedOrigin.state;
      resolvedLgaOfOrigin = checkedOrigin.lga;
    }

    let resolvedStateOfResidence = existing?.stateOfResidence ?? null;
    if (input.stateOfResidence !== undefined) {
      const checkedResidence = validateNigerianStateAndLga(input.stateOfResidence, null);
      if (checkedResidence.error) throw new BadRequestException(checkedResidence.error);
      resolvedStateOfResidence = checkedResidence.state;
      if (input.state === undefined && resolvedStateOfResidence) {
        resolvedState = resolvedStateOfResidence;
      }
      if (input.location === undefined && derivedLocation === undefined && resolvedStateOfResidence) {
        derivedLocation = resolvedStateOfResidence;
      }
    }

    const nextFirstName = input.firstName !== undefined ? input.firstName.trim() : existing?.firstName ?? null;
    const nextOtherNames = input.otherNames !== undefined ? input.otherNames.trim() || null : existing?.otherNames ?? null;
    const nextSurname = input.surname !== undefined ? input.surname.trim() : existing?.surname ?? null;
    const hasNamePartUpdate =
      input.firstName !== undefined || input.otherNames !== undefined || input.surname !== undefined;
    const derivedDisplayName =
      input.displayName !== undefined
        ? input.displayName
        : hasNamePartUpdate
          ? [nextFirstName, nextOtherNames, nextSurname].filter(Boolean).join(' ') || undefined
          : undefined;

    const values = {
      ...(derivedDisplayName !== undefined && { displayName: derivedDisplayName }),
      ...(input.firstName !== undefined && { firstName: nextFirstName }),
      ...(input.otherNames !== undefined && { otherNames: nextOtherNames }),
      ...(input.surname !== undefined && { surname: nextSurname }),
      ...(input.dateOfBirth !== undefined && { dateOfBirth: input.dateOfBirth }),
      ...(input.gender !== undefined && { gender: input.gender }),
      ...(input.maritalStatus !== undefined && { maritalStatus: input.maritalStatus }),
      ...((input.stateOfOrigin !== undefined || input.lgaOfOrigin !== undefined) && {
        stateOfOrigin: resolvedStateOfOrigin,
        lgaOfOrigin: resolvedLgaOfOrigin,
      }),
      ...(input.stateOfResidence !== undefined && { stateOfResidence: resolvedStateOfResidence }),
      ...(input.location !== undefined
        ? { location: input.location }
        : (derivedLocation !== undefined ? { location: derivedLocation } : {})),
      ...((input.state !== undefined || input.lga !== undefined || input.stateOfResidence !== undefined) && {
        state: resolvedState,
        lga: resolvedLga,
      }),
      ...(input.ageBand !== undefined && { ageBand: input.ageBand }),
      ...(input.primaryGoal !== undefined && { primaryGoal: input.primaryGoal }),
      ...(input.persona !== undefined && { persona: input.persona }),
      ...(input.targetOccupation !== undefined && { targetOccupation: input.targetOccupation }),
      ...(input.onboardingStep !== undefined && { onboardingStep: input.onboardingStep }),
      ...(completing && !existing?.onboardingCompletedAt && { onboardingCompletedAt: new Date() }),
      updatedAt: new Date(),
    };

    await db.insert(userProfiles)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: userProfiles.userId, set: values });
    return this.getMe(userId);
  }

  async getCommunicationPreferences(userId: string) {
    const db = this.database.db;
    const [prefs] = await db.select().from(communicationPreferences)
      .where(eq(communicationPreferences.userId, userId)).limit(1);
    const [marketing] = await db.select({ granted: consentRecords.granted, version: consentRecords.version, at: consentRecords.createdAt })
      .from(consentRecords)
      .where(and(eq(consentRecords.userId, userId), eq(consentRecords.type, 'MARKETING')))
      .orderBy(desc(consentRecords.createdAt))
      .limit(1);

    const channels = prefs ?? DEFAULT_COMMUNICATION_PREFERENCES;
    return {
      transactional: {
        description: 'Account, security and requested service messages are always sent and are not marketing.',
        email: true,
      },
      channels: {
        email: channels.emailEnabled,
        sms: channels.smsEnabled,
        inApp: channels.inAppEnabled,
        whatsapp: channels.whatsappEnabled,
      },
      frequency: channels.frequency,
      marketing: {
        optedIn: marketing?.granted ?? false,
        version: marketing?.version ?? null,
        updatedAt: marketing?.at ?? null,
      },
    };
  }

  async updateCommunicationPreferences(userId: string, input: UpdateCommunicationPreferencesDto) {
    const { marketingOptIn, ...channelInput } = input;
    const values = {
      ...Object.fromEntries(Object.entries(channelInput).filter(([, v]) => v !== undefined)),
      updatedAt: new Date(),
    };

    await this.database.db.transaction(async (tx) => {
      await tx.insert(communicationPreferences)
        .values({ userId, ...DEFAULT_COMMUNICATION_PREFERENCES, ...values })
        .onConflictDoUpdate({ target: communicationPreferences.userId, set: values });

      if (marketingOptIn !== undefined) {
        await tx.insert(consentRecords).values({
          userId,
          type: 'MARKETING',
          granted: marketingOptIn,
          version: readConfig().privacyVersion,
        });
      }

      await this.audit.record({
        actorUserId: userId,
        action: 'USER_COMMUNICATION_PREFERENCES_UPDATED',
        targetType: 'USER',
        targetId: userId,
        metadata: { changed: Object.keys(channelInput).filter((k) => (channelInput as Record<string, unknown>)[k] !== undefined), marketingOptIn },
      }, tx);
    });

    return this.getCommunicationPreferences(userId);
  }
}

