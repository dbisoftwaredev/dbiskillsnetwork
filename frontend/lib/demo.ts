// Local demo sign-in (development only).
//
// When the app runs under `next dev`, any email and password signs in and every page works
// against this in-memory stand-in for the API, so screens can be reviewed without a configured
// backend (database, email delivery). Production builds never enable it: DEMO_ENABLED is false
// there, demo tokens are ignored and every request goes to the real API.

import { PROGRAMS, TAXONOMY } from './demo-catalog';
import { DEMO_ENABLED, demoClaims as claimsOf, isDemoToken } from './demo-gate';
import { STATES, lgasFor, stateSlug } from './nigeria';
import type { CredentialItem, PassportSkillView, Visibility } from './talent';

type AccountType = 'TALENT' | 'ORGANIZATION_REPRESENTATIVE';
type Role = 'OWNER' | 'ADMIN' | 'RECRUITER' | 'REVIEWER';

export { DEMO_ENABLED, isDemoPath } from './demo-gate';

type DemoOrg = { id: string; name: string; cacRegistrationNumber: string | null; sector: string | null; verificationStatus: 'UNVERIFIED' | 'PENDING_REVIEW' | 'VERIFIED' | 'REJECTED'; createdAt: string; members: { userId: string; email: string; role: Role; joinedAt: string }[] };
type DemoPledge = {
  id: string; ownerUserId: string; sponsorName: string; sponsorType: 'INDIVIDUAL' | 'ORGANIZATION';
  organizationId: string | null; status: 'PLEDGED' | 'ACTIVE' | 'COMPLETED'; amountNgn: number;
  invoiceNumber: string | null; receiptNumber: string | null; paymentReference: string | null;
  confirmedAt: string | null; targetState: string | null; targetLga: string | null; targetBeneficiaries: number;
  sponsorVisibilityEnabled: boolean; createdAt: string; programs: { id: string; slug: string; title: string }[];
};
type DemoAccount = {
  id: string; email: string; accountType: AccountType; mfaEnabled: boolean; createdAt: string;
  profile: { displayName: string | null; location: string | null } & Partial<Record<(typeof PERSONAL)[number], string | null>>;
  onboarding: { primaryGoal: string | null; persona: string | null; targetOccupation: string | null; step: string; completedAt: string | null };
  passport: { handle: string; visibility: Visibility; skills: PassportSkillView[]; credentials: CredentialItem[] };
  enrolled: string[];
  applications: { id: string; opportunityId: string; status: string; attempt: number; response: string | null; applicantReply: string | null; appliedAt: string }[];
  entries: { id: string; kind: 'QUALIFICATION' | 'CERTIFICATION' | 'EXPERIENCE'; title: string; organization: string | null; description: string | null; createdAt: string }[];
};

const PERSONAL = ['firstName', 'otherNames', 'surname', 'dateOfBirth', 'gender', 'maritalStatus', 'stateOfOrigin', 'lgaOfOrigin', 'stateOfResidence'] as const;

// Survives dev hot reloads; resets when the dev server restarts.
type DemoStore = { accounts: Map<string, DemoAccount>; orgs: Map<string, DemoOrg>; pledges: Map<string, DemoPledge> };
const holder = globalThis as { __dbiDemo?: DemoStore };
const store: DemoStore = holder.__dbiDemo ?? (holder.__dbiDemo = { accounts: new Map(), orgs: new Map(), pledges: new Map() });
if (!store.pledges) store.pledges = new Map();

const b64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const idFor = (email: string) => `demo-${Buffer.from(email).toString('hex').slice(0, 24)}`;

/** Creates (or reuses) a demo account and returns tokens shaped like the API's. */
export function demoTokens(email: string, accountType?: AccountType) {
  const existing = store.accounts.get(email);
  const type = accountType ?? existing?.accountType ?? 'TALENT';
  if (!existing || existing.accountType !== type) {
    store.accounts.set(email, {
      id: idFor(`${email}:${type}`), email, accountType: type, mfaEnabled: false, createdAt: new Date().toISOString(),
      profile: { displayName: null, location: null },
      onboarding: { primaryGoal: null, persona: null, targetOccupation: null, step: 'GOAL', completedAt: null },
      passport: { handle: `${email.split('@')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}-${Math.random().toString(36).slice(2, 6)}`, visibility: 'PUBLIC', skills: [], credentials: [] },
      enrolled: [], applications: [], entries: [],
    });
  }
  const account = store.accounts.get(email)!;
  const token = (ttl: number) => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: account.id, email, accountType: account.accountType, exp: Math.floor(Date.now() / 1000) + ttl, demo: true })}.demo`;
  return { accessToken: token(8 * 3600), refreshToken: token(30 * 24 * 3600), expiresIn: 8 * 3600 };
}

/** True when this request belongs to a demo session and should be answered locally. */
export function isDemoRequest(token: string | undefined, body: unknown, path = ''): boolean {
  if (!DEMO_ENABLED) return false;
  if (path.startsWith('/passport/public/')) return [...store.accounts.values()].some((a) => path.endsWith(`/${a.passport.handle}`));
  const refresh = body && typeof body === 'object' ? (body as { refreshToken?: unknown }).refreshToken : undefined;
  return isDemoToken(token) || isDemoToken(refresh);
}

type Result = { ok: true; status: number; data: unknown } | { ok: false; status: number; message: string };
const ok = (data: unknown = {}, status = 200): Result => ({ ok: true, status, data });
const fail = (status: number, message: string): Result => ({ ok: false, status, message });

function me(account: DemoAccount) {
  const { passport: _passport, enrolled: _enrolled, applications: _applications, entries: _entries, ...rest } = account;
  const memberships = [...store.orgs.values()].flatMap((org) => org.members.filter((m) => m.userId === account.id)
    .map((m) => ({ organizationId: org.id, name: org.name, verificationStatus: org.verificationStatus, role: m.role })));
  const complete = Boolean((account.profile.displayName || account.profile.firstName) && account.onboarding.primaryGoal && account.onboarding.targetOccupation);
  return { ...rest, profile: { ...account.profile, complete }, emailVerified: true, memberships };
}

const orgView = (org: DemoOrg, userId: string) => {
  const { members, ...rest } = org;
  return { ...rest, role: members.find((m) => m.userId === userId)?.role };
};

/** Answers an API call for a demo session. Mirrors the shapes the real endpoints return. */
export function demoResponse(path: string, method: string, body: unknown, token: string | undefined): Result {
  const input = (body ?? {}) as Record<string, unknown>;
  const now = new Date().toISOString();

  if (path === '/auth/refresh') {
    const c = claimsOf(input.refreshToken);
    return c ? ok(demoTokens(c.email, c.accountType)) : fail(401, 'Session expired.');
  }
  if (path === '/auth/signout') return ok();
  // Any email and password signs in; a new account skips email confirmation.
  if (path === '/auth/signin' || path === '/auth/signup') {
    const email = String(input.email ?? '').trim().toLowerCase();
    if (!email) return fail(400, 'Enter your email address.');
    return path === '/auth/signup' ? ok(demoTokens(email, 'TALENT'), 201) : ok(demoTokens(email));
  }

  if (path.startsWith('/passport/public/')) {
    const owner = [...store.accounts.values()].find((a) => path.endsWith(`/${a.passport.handle}`));
    if (!owner) return fail(404, 'Digital Skills Passport not found');
    if (owner.passport.visibility !== 'PUBLIC' && claimsOf(token)?.email !== owner.email) return fail(403, 'This Digital Skills Passport is restricted');
    return ok({ handle: owner.passport.handle, displayName: owner.profile.displayName, headline: null, location: owner.profile.location,
      targetOccupation: owner.onboarding.targetOccupation, visibility: owner.passport.visibility,
      skills: owner.passport.skills.map(({ id: _id, selfRating: _s, evidenceNote: _e, ...rest }) => rest) });
  }
  if (path === '/programs' && method === 'GET') return ok({ total: PROGRAMS.length, programs: PROGRAMS });
  if (path === '/opportunities' && method === 'GET') {
    return ok({ total: 1, items: [{
      id: '55555555-5555-4555-8555-555555555551', title: 'Junior Fibre Technician',
      description: 'Field splicing and OTDR support in Lagos.', type: 'JOB', state: 'Lagos', lga: 'Ikeja', remote: false,
      eligibility: 'Fibre course or equivalent.', allowReapplication: false,
      organization: { id: 'org-demo', name: 'Demo Fibre', verificationStatus: 'VERIFIED' },
      categories: [{ id: 'cat-fibre', slug: 'fibre-optics-transmission', name: 'Fibre Optics & Transmission', sector: 'TELECOMMS' }],
    }] });
  }
  if (path.startsWith('/taxonomy/skills')) return ok({ version: 'v1', skills: TAXONOMY });

  if (path === '/locations/states' && method === 'GET') {
    return ok({ total: STATES.length, states: STATES.map((name) => ({ code: stateSlug(name), name, lgaCount: lgasFor(name).length, lgas: [...lgasFor(name)] })) });
  }

  const c = claimsOf(token);
  const account = c ? store.accounts.get(c.email) : undefined;
  if (!c || !account) return fail(401, 'Your demo session has ended. Sign in again.');

  if (path === '/auth/complete-account-setup') {
    const type = input.accountType;
    if (type !== 'TALENT' && type !== 'ORGANIZATION_REPRESENTATIVE') return fail(400, 'Choose Learner or Partner to continue.');
    return ok(demoTokens(account.email, type));
  }

  if (path === '/users/me' && method === 'GET') return ok(me(account));
  if (path === '/users/me' && method === 'PATCH') {
    for (const key of ['displayName', 'location', ...PERSONAL] as const) if (typeof input[key] === 'string') account.profile[key] = (input[key] as string) || null;
    // Like the API: the display name follows the name parts, and where someone lives follows their state of residence.
    if (typeof input.displayName !== 'string' && PERSONAL.slice(0, 3).some((key) => typeof input[key] === 'string')) {
      account.profile.displayName = [account.profile.firstName, account.profile.otherNames, account.profile.surname].filter(Boolean).join(' ') || account.profile.displayName;
    }
    if (typeof input.location !== 'string' && typeof input.stateOfResidence === 'string' && input.stateOfResidence) account.profile.location = input.stateOfResidence;
    for (const key of ['primaryGoal', 'persona', 'targetOccupation'] as const) if (typeof input[key] === 'string') account.onboarding[key] = input[key] as string;
    if (typeof input.onboardingStep === 'string') account.onboarding.step = input.onboardingStep;
    return ok(me(account));
  }

  if (path === '/auth/mfa/setup') {
    if (account.mfaEnabled) return fail(409, 'Already enabled.');
    return ok({ mfaRequired: true, challengeToken: `demo-challenge-${account.id}`, expiresIn: 300 });
  }
  if (path === '/auth/mfa/verify') { account.mfaEnabled = true; return ok({ enabled: true }); } // any 6-digit code works in the demo

  // Passport and skills (PLAN-0002)
  const passportOf = (a: DemoAccount) => ({ handle: a.passport.handle, displayName: a.profile.displayName, headline: null, location: a.profile.location,
    targetOccupation: a.onboarding.targetOccupation, passportVisibility: a.passport.visibility, completionPercent: 50,
    skills: a.passport.skills, credentials: a.passport.credentials, qrVerificationPath: `/p/${a.passport.handle}` });
  if (path === '/passport/me' && method === 'GET') return ok(passportOf(account));
  if (path === '/passport/visibility' && method === 'PATCH') {
    if (!['PRIVATE', 'EMPLOYERS_ONLY', 'PUBLIC'].includes(String(input.visibility))) return fail(400, 'visibility must be one of the following values: PUBLIC, EMPLOYERS_ONLY, PRIVATE');
    account.passport.visibility = input.visibility as Visibility;
    return ok({ visibility: account.passport.visibility });
  }
  if (path === '/passport/skills' && method === 'POST') {
    const skill = TAXONOMY.find((t) => t.id === input.skillId);
    if (!skill) return fail(404, 'Taxonomy skill not found');
    const evidenceNote = typeof input.evidenceNote === 'string' && input.evidenceNote.trim() ? input.evidenceNote.trim() : null;
    const existing = account.passport.skills.find((s) => s.skillId === skill.id);
    if (existing) { existing.evidenceNote = evidenceNote; return ok(existing, 201); }
    const added: PassportSkillView = { id: `20000000-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`, skillId: skill.id, skillSlug: skill.slug,
      skillName: skill.name, domainName: skill.domainName, safetyCritical: false, evidenceTier: 'DECLARED', confidence: 'INSUFFICIENT_EVIDENCE', proficiency: null,
      selfRating: null, verificationSource: 'NONE', verifiedLabel: null, evidenceNote };
    account.passport.skills.push(added);
    return ok(added, 201);
  }
  const skillMatch = path.match(/^\/passport\/skills\/([^/]+)$/);
  if (skillMatch && method === 'DELETE') {
    const id = decodeURIComponent(skillMatch[1]);
    if (!account.passport.skills.some((s) => s.id === id)) return fail(404, 'Passport skill not found');
    account.passport.skills = account.passport.skills.filter((s) => s.id !== id);
    return ok({ deleted: true, id });
  }
  if (path === '/passport/credentials' && method === 'GET') return ok(account.passport.credentials);
  if (path === '/passport/credentials' && method === 'POST') {
    const ids = Array.isArray(input.mappedSkillIds) ? input.mappedSkillIds.map(String) : [];
    if (!ids.length || ids.some((id) => !TAXONOMY.some((t) => t.id === id))) return fail(400, 'One or more mappedSkillIds do not exist in the taxonomy');
    if (!/^[a-f0-9]{64}$/.test(String(input.documentSha256))) return fail(400, 'documentSha256 must match /^[a-f0-9]{64}$/ regular expression');
    const item: CredentialItem = { id: `30000000-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`, title: String(input.title ?? '').trim(),
      qualificationCode: (input.qualificationCode as string) || null, issuer: String(input.issuer ?? '').trim(), documentName: String(input.documentName ?? ''),
      issueDate: (input.issueDate as string) || null, expiryDate: null, mappedSkillIds: ids, rplStatus: 'PENDING', decisionReason: null, createdAt: now, publicVisible: false };
    account.passport.credentials.unshift(item);
    return ok(item, 201);
  }
  const credentialVis = path.match(/^\/passport\/credentials\/([^/]+)\/visibility$/);
  if (credentialVis && method === 'PATCH') {
    const item = account.passport.credentials.find((c) => c.id === decodeURIComponent(credentialVis[1]));
    if (!item || (input.publicVisible && item.rplStatus !== 'APPROVED')) return fail(404, 'Eligible credential not found');
    item.publicVisible = Boolean(input.publicVisible);
    return ok({ id: item.id, publicVisible: item.publicVisible });
  }
  const credentialMatch = path.match(/^\/passport\/credentials\/([^/]+)$/);
  if (credentialMatch && method === 'DELETE') {
    const id = decodeURIComponent(credentialMatch[1]);
    if (!account.passport.credentials.some((c) => c.id === id)) return fail(404, 'Credential wallet item not found');
    account.passport.credentials = account.passport.credentials.filter((c) => c.id !== id);
    return ok({ deleted: true, id });
  }
  // The demo has no object storage, like an API without it configured.
  if (path === '/storage/presign-upload') return fail(503, 'Object storage is not configured');

  // Courses (programs and cohorts)
  if (path === '/talent/courses/me' && method === 'GET') {
    const cohorts = PROGRAMS.flatMap((p) => p.cohorts.map((c) => ({ program: p, cohort: c })));
    return ok({
      coursesTaken: [],
      enrollmentRequests: cohorts.filter(({ cohort }) => account.enrolled.includes(cohort.id)).map(({ program, cohort }) => ({
        id: `enr-${cohort.id}`, status: 'PENDING_APPROVAL', cohortId: cohort.id, cohortTitle: cohort.title, programTitle: program.title,
      })),
      upcomingCourses: PROGRAMS.filter((p) => p.cohorts.some((c) => c.status === 'UPCOMING')),
    });
  }
  const enrolMatch = path.match(/^\/talent\/courses\/([^/]+)\/enroll$/);
  if (enrolMatch && method === 'POST') {
    const id = decodeURIComponent(enrolMatch[1]);
    if (!PROGRAMS.some((p) => p.cohorts.some((c) => c.id === id))) return fail(404, 'Cohort not found');
    if (!account.enrolled.includes(id)) account.enrolled.push(id);
    return ok({ id: `enr-${id}`, cohortId: id, userId: account.id, status: 'PENDING_APPROVAL' });
  }
  const withdrawMatch = path.match(/^\/talent\/courses\/enrollment-requests\/([^/]+)\/withdraw$/);
  if (withdrawMatch && method === 'PATCH') {
    const enrollmentId = decodeURIComponent(withdrawMatch[1]);
    const cohortId = enrollmentId.replace(/^enr-/, '');
    account.enrolled = account.enrolled.filter((item) => item !== cohortId);
    return ok({ id: enrollmentId, status: 'WITHDRAWN' });
  }
  if (path === '/users/me/notifications' && method === 'GET') return ok([]);
  account.entries ??= [];
  if (path === '/talent/profile/me/entries' && method === 'GET') return ok(account.entries);
  if (path === '/talent/profile/me/entries' && method === 'POST') {
    const kind = String(input.kind ?? '');
    if (!['QUALIFICATION', 'CERTIFICATION', 'EXPERIENCE'].includes(kind)) return fail(400, 'kind must be one of the following values: QUALIFICATION, CERTIFICATION, EXPERIENCE');
    const title = String(input.title ?? '').trim();
    if (title.length < 2) return fail(400, 'Title is required');
    const item = {
      id: `60000000-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`,
      kind: kind as 'QUALIFICATION' | 'CERTIFICATION' | 'EXPERIENCE', title,
      organization: String(input.organization ?? '').trim() || null,
      description: String(input.description ?? '').trim() || null, createdAt: now,
    };
    account.entries.unshift(item);
    return ok(item, 201);
  }
  const entryMatch = path.match(/^\/talent\/profile\/me\/entries\/([^/]+)$/);
  if (entryMatch && method === 'PATCH') {
    const item = account.entries.find((entry) => entry.id === decodeURIComponent(entryMatch[1]));
    if (!item) return fail(404, 'Private profile entry not found');
    if (typeof input.kind === 'string' && ['QUALIFICATION', 'CERTIFICATION', 'EXPERIENCE'].includes(input.kind)) {
      item.kind = input.kind as 'QUALIFICATION' | 'CERTIFICATION' | 'EXPERIENCE';
    }
    if (typeof input.title === 'string') item.title = input.title.trim();
    if (typeof input.organization === 'string') item.organization = input.organization.trim() || null;
    if (typeof input.description === 'string') item.description = input.description.trim() || null;
    return ok(item);
  }
  if (entryMatch && method === 'DELETE') {
    const id = decodeURIComponent(entryMatch[1]);
    if (!account.entries.some((entry) => entry.id === id)) return fail(404, 'Private profile entry not found');
    account.entries = account.entries.filter((entry) => entry.id !== id);
    return ok({ id, deleted: true });
  }
  account.applications ??= [];
  if (path === '/opportunities/applications/me' && method === 'GET') return ok(account.applications);
  const applyMatch = path.match(/^\/opportunities\/([^/]+)\/apply$/);
  if (applyMatch && method === 'POST') {
    if (input.disclosureConsent !== true) return fail(400, 'Explicit disclosureConsent is required before applying');
    const opportunityId = decodeURIComponent(applyMatch[1]);
    const application = {
      id: `40000000-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`,
      opportunityId, status: 'SUBMITTED', attempt: 1, response: null, applicantReply: null, appliedAt: now,
    };
    account.applications.unshift(application);
    return ok({ application, feeChargedNgn: 0 });
  }
  const applicationAction = path.match(/^\/opportunities\/applications\/me\/([^/]+)\/(withdraw|reply)$/);
  if (applicationAction && method === 'PATCH') {
    const application = account.applications.find((item) => item.id === decodeURIComponent(applicationAction[1]));
    if (!application) return fail(404, 'Application not found');
    if (applicationAction[2] === 'withdraw') {
      application.status = 'WITHDRAWN';
      return ok({ id: application.id, status: 'WITHDRAWN' });
    }
    if (application.status !== 'ADDITIONAL_INFORMATION_REQUIRED') return fail(409, 'This application cannot be updated');
    application.status = 'UNDER_REVIEW';
    application.applicantReply = String(input.reply ?? '').trim();
    return ok({ id: application.id, status: 'UNDER_REVIEW' });
  }

  const mine = () => [...store.orgs.values()].filter((org) => org.members.some((m) => m.userId === account.id));

  if (path === '/organizations' && method === 'GET') return ok(mine().map((org) => orgView(org, account.id)));
  if (path === '/organizations' && method === 'POST') {
    const org: DemoOrg = {
      id: `org-${Math.random().toString(36).slice(2, 10)}`, name: String(input.name ?? 'My organization'),
      cacRegistrationNumber: (input.cacRegistrationNumber as string) ?? null, sector: (input.sector as string) ?? null,
      verificationStatus: input.cacRegistrationNumber ? 'PENDING_REVIEW' : 'UNVERIFIED', createdAt: now,
      members: [{ userId: account.id, email: account.email, role: 'OWNER', joinedAt: now }],
    };
    store.orgs.set(org.id, org);
    return ok(orgView(org, account.id), 201);
  }
  if (path === '/organizations/invitations/accept') {
    const first = mine()[0];
    return first ? ok({ organizationId: first.id }) : fail(404, 'This invitation has expired.');
  }

  const match = path.match(/^\/organizations\/([^/]+)(\/members(?:\/invite|\/([^/]+))?)?$/);
  const org = match ? store.orgs.get(decodeURIComponent(match[1])) : undefined;
  if (match && (!org || !org.members.some((m) => m.userId === account.id))) return fail(404, 'Workspace not found.');
  if (org && match) {
    const [, , sub, userId] = match;
    if (!sub && method === 'GET') return ok(orgView(org, account.id));
    if (!sub && method === 'PATCH') {
      if (typeof input.name === 'string') org.name = input.name;
      if ('cacRegistrationNumber' in input) org.cacRegistrationNumber = (input.cacRegistrationNumber as string) || null;
      if ('sector' in input) org.sector = (input.sector as string) || null;
      if (org.cacRegistrationNumber && org.verificationStatus === 'UNVERIFIED') org.verificationStatus = 'PENDING_REVIEW';
      return ok(orgView(org, account.id));
    }
    if (sub === '/members' && method === 'GET') return ok(org.members.map(({ userId: id, email, role, joinedAt }) => ({ userId: id, email, role, joinedAt })));
    if (sub === '/members/invite') {
      const email = String(input.email ?? '');
      if (org.members.some((m) => m.email === email)) return fail(409, 'Already a member.');
      // The demo adds invitees straight away so the members list can be reviewed.
      org.members.push({ userId: idFor(`${email}:member`), email, role: (input.role as Role) ?? 'RECRUITER', joinedAt: now });
      return ok({ invited: true }, 201);
    }
    if (userId && method === 'DELETE') {
      org.members = org.members.filter((m) => m.userId !== decodeURIComponent(userId) || m.role === 'OWNER');
      return ok();
    }
  }

  const billingOrgIds = () => mine().filter((org) => {
    const role = org.members.find((m) => m.userId === account.id)?.role;
    return role === 'OWNER' || role === 'ADMIN';
  }).map((org) => org.id);
  const canSeePledge = (pledge: DemoPledge) => (
    (!pledge.organizationId && pledge.ownerUserId === account.id)
    || Boolean(pledge.organizationId && billingOrgIds().includes(pledge.organizationId))
  );
  const pledgeView = (pledge: DemoPledge) => ({
    id: pledge.id, sponsorName: pledge.sponsorName, sponsorType: pledge.sponsorType, organizationId: pledge.organizationId,
    status: pledge.status, amountNgn: pledge.amountNgn, invoiceNumber: pledge.invoiceNumber, receiptNumber: pledge.receiptNumber,
    paymentReference: pledge.paymentReference, confirmedAt: pledge.confirmedAt, targetState: pledge.targetState, targetLga: pledge.targetLga,
    targetBeneficiaries: pledge.targetBeneficiaries, sponsorVisibilityEnabled: pledge.sponsorVisibilityEnabled, programs: pledge.programs,
  });

  if (path === '/sponsorships/me' && method === 'GET') {
    return ok([...store.pledges.values()].filter(canSeePledge).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(pledgeView));
  }
  if (path === '/sponsorships' && method === 'POST') {
    const programIds = Array.isArray(input.programIds) ? input.programIds.map(String) : [];
    const linked = PROGRAMS.filter((program) => programIds.includes(program.id)).map((program) => ({ id: program.id, slug: program.slug, title: program.title }));
    if (!linked.length) return fail(400, 'Choose at least one programme.');
    const sponsorType = input.sponsorType === 'ORGANIZATION' ? 'ORGANIZATION' : 'INDIVIDUAL';
    const organizationId = sponsorType === 'ORGANIZATION' ? String(input.organizationId ?? '') : '';
    if (sponsorType === 'ORGANIZATION' && !billingOrgIds().includes(organizationId)) return fail(403, 'You do not have access to this sponsorship');
    const amountNgn = Number(input.amountNgn);
    if (!Number.isFinite(amountNgn) || amountNgn < 1000) return fail(400, 'Enter an amount of at least NGN 1,000.');
    const id = `20000000-0000-4000-8000-${Math.random().toString(16).slice(2, 14).padEnd(12, '0')}`;
    const pledge: DemoPledge = {
      id, ownerUserId: account.id, sponsorName: String(input.sponsorName ?? '').trim() || account.email, sponsorType,
      organizationId: organizationId || null, status: 'PLEDGED', amountNgn, invoiceNumber: `DBI-INV-2026-${id.replace(/-/g, '')}`,
      receiptNumber: null, paymentReference: null, confirmedAt: null,
      targetState: typeof input.targetState === 'string' ? input.targetState : null,
      targetLga: typeof input.targetLga === 'string' ? input.targetLga : null,
      targetBeneficiaries: Number(input.targetBeneficiaries) || 1,
      sponsorVisibilityEnabled: input.sponsorVisibilityEnabled !== false, createdAt: now, programs: linked,
    };
    store.pledges.set(id, pledge);
    return ok(pledgeView(pledge), 201);
  }
  const billingMatch = path.match(/^\/sponsorships\/([^/]+)\/(invoice|impact-report|visibility)$/);
  if (billingMatch) {
    const pledge = store.pledges.get(decodeURIComponent(billingMatch[1]));
    if (!pledge) return fail(404, 'Sponsorship not found');
    if (!canSeePledge(pledge)) return fail(403, 'You do not have access to this sponsorship');
    if (billingMatch[2] === 'visibility' && method === 'PATCH') {
      pledge.sponsorVisibilityEnabled = Boolean(input.sponsorVisibilityEnabled);
      return ok({ sponsorVisibilityEnabled: pledge.sponsorVisibilityEnabled });
    }
    if (billingMatch[2] === 'invoice' && method === 'GET') {
      const base = { id: pledge.id, sponsorName: pledge.sponsorName, amountNgn: pledge.amountNgn, currency: 'NGN', status: pledge.status,
        invoiceNumber: pledge.invoiceNumber, receiptNumber: pledge.receiptNumber };
      if (pledge.status === 'PLEDGED' && pledge.invoiceNumber) {
        return ok({ ...base, documentType: 'INVOICE', issuedAt: pledge.createdAt, paymentInstructions: 'Contact DBI for payment instructions.' });
      }
      if ((pledge.status === 'ACTIVE' || pledge.status === 'COMPLETED') && pledge.receiptNumber) {
        return ok({ ...base, documentType: 'RECEIPT', issuedAt: pledge.confirmedAt ?? pledge.createdAt, confirmedAt: pledge.confirmedAt, paymentReference: pledge.paymentReference });
      }
      return fail(404, 'No billing document is available for this sponsorship');
    }
    if (billingMatch[2] === 'impact-report' && method === 'GET') {
      return ok({
        ...pledgeView(pledge),
        metrics: { enrolledCount: null, completedCount: null, ageBandBreakdown: {} },
      });
    }
  }

  return fail(501, 'This action isn’t available in the local demo.');
}
