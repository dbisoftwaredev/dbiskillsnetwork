// A stand-in for the NestJS API, used only by tests/forms. It answers the endpoints the frontend's
// forms call with the same shapes and status codes, from memory, so every form flow can be driven
// in a real browser without a database or email delivery. Behaviour is chosen by the email address:
//   mfa…        sign-in asks for an emailed code (123456)      fresh…    account type not chosen yet
//   org…        organization account                           ready…    talent with a complete profile
//   throttled…  sign-in answers 429                            secured…  email codes already on
//   taken…      sign-up answers 409                            nostore…  storage not configured (presign 503)
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const PORT = Number(process.env.MOCK_API_PORT || 3001);
export const PASSWORD = 'correct-horse-battery';
const STATES = [
  { code: 'AN', name: 'Anambra', lgas: ['Awka North', 'Awka South'] },
  { code: 'FC', name: 'Federal Capital Territory', lgas: ['Bwari'] },
  { code: 'LA', name: 'Lagos', lgas: ['Epe', 'Ikeja'] },
];

// Shaped like GET /programs and GET /taxonomy/skills.
const category = (slug, name, sector) => ({ id: `cat-${slug}`, slug, name, sector });
const cohort = (id, programId, status, startDate, endDate) => ({ id, programId, title: `${programId} cohort`, status, startDate, endDate, state: 'Lagos', lga: 'Ikeja', venue: 'DBI Lagos', capacity: 40, createdAt: '2026-11-01T00:00:00Z' });
const PROGRAMS = [
  { id: 'p-data', slug: 'data', title: 'Data Analytics Bootcamp', description: 'SQL, dashboards and data storytelling.', level: 'FOUNDATION', isActive: true,
    categories: [category('data-analytics-applied-ai', 'Data Analytics & Applied AI', 'TECH')],
    cohorts: [cohort('11111111-1111-4111-8111-111111111111', 'p-data', 'ACTIVE', '2026-12-01', '2027-01-26')] },
  { id: 'p-fibre', slug: 'fibre', title: 'Fibre Optics Lab', description: 'Splicing and OTDR testing.', level: 'INTERMEDIATE', isActive: true,
    categories: [category('fibre-optics-transmission', 'Fibre Optics & Transmission', 'TELECOMMS')],
    cohorts: [cohort('22222222-2222-4222-8222-222222222222', 'p-fibre', 'UPCOMING', '2027-02-01', null)] },
];
const OPPORTUNITIES = [
  { id: '55555555-5555-4555-8555-555555555551', title: 'Junior Fibre Technician', description: 'Field splicing and OTDR support in Lagos.', type: 'JOB',
    state: 'Lagos', lga: 'Ikeja', remote: false, eligibility: 'Fibre Optics Lab or equivalent experience.', allowReapplication: false,
    organization: { id: 'org-verified', name: 'Verified Co', verificationStatus: 'VERIFIED' },
    categories: [category('fibre-optics-transmission', 'Fibre Optics & Transmission', 'TELECOMMS')] },
];
const TAXONOMY = [
  ['33333333-3333-4333-8333-000000000001', 'SQL for analysis', 'data-analytics', 'Data Analytics'],
  ['33333333-3333-4333-8333-000000000002', 'Data dashboards', 'data-analytics', 'Data Analytics'],
  ['33333333-3333-4333-8333-000000000003', 'Fusion splicing', 'fibre', 'Fibre & Transmission'],
].map(([id, name, domainSlug, domainName]) => ({ id, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, description: name, domainSlug, domainName }));
const uploads = new Map();
const now = () => new Date().toISOString();
let nextId = 1;
const uuid = () => `44444444-4444-4444-8444-${String(nextId++).padStart(12, '0')}`;

const users = new Map();
const orgs = new Map();
const pledges = new Map();
const log = [];
let nextOrg = 1;

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const local = (email) => email.split('@')[0];
const typeFor = (email) => (local(email).startsWith('org') ? 'ORGANIZATION_REPRESENTATIVE' : 'TALENT');

function user(email) {
  if (!users.has(email)) {
    const ready = /^(nostore-)?ready/.test(local(email));
    users.set(email, {
      id: `u-${email}`, email, accountType: typeFor(email), mfaEnabled: local(email).startsWith('secured'), createdAt: new Date().toISOString(),
      profile: ready
        ? { displayName: 'Ada Obi', firstName: 'Ada', otherNames: null, surname: 'Obi', dateOfBirth: '2000-05-01', gender: 'FEMALE', maritalStatus: 'SINGLE',
          stateOfOrigin: 'Anambra', lgaOfOrigin: 'Awka South', stateOfResidence: 'Lagos', location: 'Lagos', state: 'Lagos', lga: null, ageBand: null }
        : { displayName: null, firstName: null, otherNames: null, surname: null, dateOfBirth: null, gender: null, maritalStatus: null,
          stateOfOrigin: null, lgaOfOrigin: null, stateOfResidence: null, location: null, state: null, lga: null, ageBand: null },
      onboarding: ready
        ? { primaryGoal: 'FIND_JOB', persona: null, targetOccupation: 'Data Analyst', step: 'SKILLS', completedAt: null }
        : { primaryGoal: null, persona: null, targetOccupation: null, step: 'GOAL', completedAt: null },
      handle: `${local(email).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`, visibility: 'PUBLIC', skills: [], credentials: [], enrolled: [], applications: [], entries: [],
    });
  }
  return users.get(email);
}

function tokens(email, accountType = user(email).accountType, expiresIn = 900) {
  user(email).accountType = accountType;
  const accessToken = `${b64({ alg: 'none' })}.${b64({ sub: user(email).id, email, accountType, exp: Math.floor(Date.now() / 1000) + expiresIn })}.mock`;
  return { accessToken, refreshToken: `refresh:${email}`, expiresIn };
}

function bearer(request) {
  const header = request.headers.authorization ?? '';
  try {
    const claims = JSON.parse(Buffer.from(header.replace(/^Bearer\s+/i, '').split('.')[1] ?? '', 'base64url').toString('utf8'));
    return claims.exp * 1000 > Date.now() && users.has(claims.email) ? users.get(claims.email) : null;
  } catch { return null; }
}

function me(account) {
  const p = account.profile;
  const o = account.onboarding;
  return {
    id: account.id, email: account.email, accountType: account.accountType, emailVerified: true, mfaEnabled: account.mfaEnabled, createdAt: account.createdAt,
    profile: { ...p, complete: Boolean((p.displayName || p.firstName) && o.primaryGoal && o.targetOccupation) },
    onboarding: o,
    memberships: [],
  };
}

function place(state, lga) {
  const match = STATES.find((s) => s.name === state);
  if (!match) return `Unknown Nigerian state "${state}"`;
  if (lga && !match.lgas.includes(lga)) return `LGA "${lga}" does not belong to ${match.name} State`;
  return null;
}

const orgView = (org, account) => ({ id: org.id, name: org.name, cacRegistrationNumber: org.cacRegistrationNumber, sector: org.sector,
  verificationStatus: org.verificationStatus, createdAt: org.createdAt, role: org.members.find((m) => m.userId === account.id)?.role });
const mine = (account) => [...orgs.values()].filter((org) => org.members.some((m) => m.userId === account.id));
const billingOrgIds = (account) => mine(account).filter((org) => ['OWNER', 'ADMIN'].includes(orgView(org, account).role)).map((org) => org.id);
function seedPartnerOrgs(account) {
  const name = local(account.email);
  if (mine(account).length) return;
  const add = (orgName, status, role) => {
    const createdAt = now();
    const members = role === 'RECRUITER'
      ? [{ userId: 'u-boss', email: 'boss@example.com', role: 'OWNER', joinedAt: createdAt }, { userId: account.id, email: account.email, role: 'RECRUITER', joinedAt: createdAt }]
      : [{ userId: account.id, email: account.email, role, joinedAt: createdAt }, { userId: 'u-teammate', email: 'teammate@example.com', role: 'RECRUITER', joinedAt: createdAt }];
    const org = { id: `org-${nextOrg++}`, name: orgName, cacRegistrationNumber: status === 'VERIFIED' ? 'RC100001' : null, sector: 'Telecommunications',
      verificationStatus: status, createdAt, members };
    orgs.set(org.id, org);
  };
  if (name.startsWith('orgmulti')) { add('North Hub', 'UNVERIFIED', 'OWNER'); add('South Hub', 'PENDING_REVIEW', 'OWNER'); }
  else if (name.startsWith('orgrecruiter')) {
    add('Verified Co', 'VERIFIED', 'RECRUITER');
    const org = mine(account)[0];
    pledges.set('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', {
      id: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', ownerUserId: 'u-boss', sponsorName: 'Verified Co',
      sponsorType: 'ORGANIZATION', organizationId: org.id, status: 'PLEDGED', amountNgn: 900000,
      invoiceNumber: 'DBI-INV-2026-AAAAAAAA', receiptNumber: null, paymentReference: null, confirmedAt: null,
      targetState: null, targetLga: null, targetBeneficiaries: 10, sponsorVisibilityEnabled: true,
      programs: [{ id: PROGRAMS[0].id, slug: PROGRAMS[0].slug, title: PROGRAMS[0].title }],
    });
  }
  else if (name.startsWith('orgverified')) {
    add('Verified Co', 'VERIFIED', 'OWNER');
    const org = mine(account)[0];
    const id = uuid();
    pledges.set(id, {
      id, ownerUserId: account.id, sponsorName: 'Verified Co', sponsorType: 'ORGANIZATION', organizationId: org.id,
      status: 'ACTIVE', amountNgn: 2000000, invoiceNumber: `DBI-INV-2026-${id.replace(/-/g, '')}`,
      receiptNumber: `DBI-RCT-2026-${id.replace(/-/g, '')}`, paymentReference: 'DBI-PAY-SEED', confirmedAt: now(),
      targetState: 'Lagos', targetLga: 'Ikeja', targetBeneficiaries: 50, sponsorVisibilityEnabled: true,
      programs: [{ id: PROGRAMS[0].id, slug: PROGRAMS[0].slug, title: PROGRAMS[0].title }],
    });
  }
}
const canSeePledge = (account, pledge) => (!pledge.organizationId && pledge.ownerUserId === account.id)
  || Boolean(pledge.organizationId && billingOrgIds(account).includes(pledge.organizationId));
const pledgeView = (pledge) => ({
  id: pledge.id, sponsorName: pledge.sponsorName, sponsorType: pledge.sponsorType, organizationId: pledge.organizationId,
  status: pledge.status, amountNgn: pledge.amountNgn, invoiceNumber: pledge.invoiceNumber, receiptNumber: pledge.receiptNumber,
  paymentReference: pledge.paymentReference, confirmedAt: pledge.confirmedAt, targetState: pledge.targetState, targetLga: pledge.targetLga,
  targetBeneficiaries: pledge.targetBeneficiaries, sponsorVisibilityEnabled: pledge.sponsorVisibilityEnabled, programs: pledge.programs,
});

const skillView = (t, extra = {}) => ({ id: uuid(), skillId: t.id, skillSlug: t.slug, skillName: t.name, domainName: t.domainName, safetyCritical: false,
  evidenceTier: 'DECLARED', confidence: 'INSUFFICIENT_EVIDENCE', proficiency: null, selfRating: null, verificationSource: 'NONE', verifiedLabel: null, evidenceNote: null, ...extra });
const passport = (a) => ({ userId: a.id, handle: a.handle, displayName: a.profile.displayName, location: a.profile.location, state: a.profile.state, lga: a.profile.lga,
  primaryGoal: a.onboarding.primaryGoal, targetOccupation: a.onboarding.targetOccupation, headline: null, bio: null, availabilityStatus: 'OPEN_TO_OPPORTUNITIES',
  workPreferences: null, passportVisibility: a.visibility, completionPercent: 50, skillsCount: a.skills.length, skills: a.skills, credentials: a.credentials, qrVerificationPath: `/p/${a.handle}` });

function route(method, path, body, request) {
  const input = body ?? {};

  // Public reads.
  if (path === '/programs' && method === 'GET') return [200, { total: PROGRAMS.length, programs: PROGRAMS }];
  if (path === '/opportunities' && method === 'GET') {
    return [200, { total: OPPORTUNITIES.length, items: OPPORTUNITIES }];
  }
  if (path === '/taxonomy/skills' && method === 'GET') return [200, { version: 'v1', skills: TAXONOMY }];
  const publicMatch = path.match(/^\/passport\/public\/([^/]+)$/);
  if (publicMatch && method === 'GET') {
    const owner = [...users.values()].find((u) => u.handle === decodeURIComponent(publicMatch[1]));
    if (!owner) return [404, { message: 'Digital Skills Passport not found' }];
    if (owner.visibility !== 'PUBLIC' && bearer(request)?.id !== owner.id) return [403, { message: 'This Digital Skills Passport is restricted' }];
    const p = passport(owner);
    return [200, { handle: p.handle, displayName: p.displayName, headline: null, bio: null, location: p.location, state: p.state, lga: p.lga, primaryGoal: p.primaryGoal,
      targetOccupation: p.targetOccupation, availabilityStatus: p.availabilityStatus, visibility: p.passportVisibility,
      skills: owner.skills.map(({ id: _i, selfRating: _s, evidenceNote: _e, ...rest }) => rest), qrVerificationPath: p.qrVerificationPath }];
  }
  if (path === '/health') return [200, { status: 'ok', service: 'mock-api' }];
  if (path === '/locations/states' && method === 'GET') return [200, { total: STATES.length, states: STATES.map((s) => ({ ...s, lgaCount: s.lgas.length })) }];

  if (path === '/auth/signup') {
    if (local(input.email).startsWith('taken')) return [409, { message: 'An account with this email already exists' }];
    return [202, { message: 'Check your email to confirm your account' }];
  }
  if (path === '/auth/verify-email') {
    return String(input.token).startsWith('verify:') ? [200, { verified: true, setupToken: `setup:${input.token.slice(7)}` }] : [401, { message: 'Invalid or expired token' }];
  }
  if (path === '/auth/complete-account-setup') {
    if (!String(input.setupToken).startsWith('setup:')) return [401, { message: 'Invalid or expired setup token' }];
    return [200, tokens(input.setupToken.slice(6), input.accountType)];
  }
  if (path === '/auth/signin') {
    const name = local(input.email);
    if (name.startsWith('throttled')) return [429, { message: 'ThrottlerException: Too Many Requests' }];
    if (input.password !== PASSWORD) return [401, { message: 'Invalid email or password' }];
    if (name.startsWith('mfa')) return [200, { mfaRequired: true, challengeToken: `challenge:${input.email}`, expiresIn: 300, email: input.email }];
    if (name.startsWith('fresh')) return [200, { accountSetupRequired: true, setupToken: `setup:${input.email}` }];
    return [200, tokens(input.email)];
  }
  if (path === '/auth/mfa/challenge') {
    if (input.code !== '123456' || !String(input.challengeToken).startsWith('challenge:')) return [401, { message: 'Invalid or expired code' }];
    return [200, tokens(input.challengeToken.slice(10))];
  }
  if (path === '/auth/forgot-password') return [202, { message: 'If the account exists, a reset link has been sent' }];
  if (path === '/auth/reset-password') return input.token === 'good-reset' ? [200, { reset: true }] : [401, { message: 'Invalid or expired token' }];
  if (path === '/auth/refresh') {
    return String(input.refreshToken).startsWith('refresh:') ? [200, tokens(input.refreshToken.slice(8))] : [401, { message: 'Invalid refresh token' }];
  }
  if (path === '/auth/signout') return [200, { signedOut: true }];

  const account = bearer(request);
  if (!account) return [401, { message: 'Unauthorized' }];

  if (path === '/auth/mfa/setup') {
    return account.mfaEnabled ? [409, { message: 'MFA is already enabled' }] : [200, { mfaRequired: true, challengeToken: `enable:${account.email}`, expiresIn: 300 }];
  }
  if (path === '/auth/mfa/verify') {
    if (input.code !== '123456') return [401, { message: 'Invalid or expired code' }];
    account.mfaEnabled = true;
    return [200, { enabled: true }];
  }

  if (path === '/users/me' && method === 'GET') return [200, me(account)];
  if (path === '/talent/profile/me/entries' && method === 'GET') return [200, account.entries];
  if (path === '/talent/profile/me/entries' && method === 'POST') {
    if (!['QUALIFICATION', 'CERTIFICATION', 'EXPERIENCE'].includes(input.kind)) return [400, { message: 'kind must be one of the following values: QUALIFICATION, CERTIFICATION, EXPERIENCE' }];
    if (String(input.title ?? '').trim().length < 2) return [400, { message: 'Title is required' }];
    const item = {
      id: uuid(), kind: input.kind, title: String(input.title).trim(),
      organization: String(input.organization ?? '').trim() || null,
      description: String(input.description ?? '').trim() || null, createdAt: now(),
    };
    account.entries.unshift(item);
    return [201, item];
  }
  const entryMatch = path.match(/^\/talent\/profile\/me\/entries\/([^/]+)$/);
  if (entryMatch && method === 'PATCH') {
    const item = account.entries.find((entry) => entry.id === decodeURIComponent(entryMatch[1]));
    if (!item) return [404, { message: 'Private profile entry not found' }];
    if (['QUALIFICATION', 'CERTIFICATION', 'EXPERIENCE'].includes(input.kind)) item.kind = input.kind;
    if (typeof input.title === 'string') item.title = input.title.trim();
    if (input.organization !== undefined) item.organization = String(input.organization ?? '').trim() || null;
    if (input.description !== undefined) item.description = String(input.description ?? '').trim() || null;
    return [200, item];
  }
  if (entryMatch && method === 'DELETE') {
    const id = decodeURIComponent(entryMatch[1]);
    if (!account.entries.some((entry) => entry.id === id)) return [404, { message: 'Private profile entry not found' }];
    account.entries = account.entries.filter((entry) => entry.id !== id);
    return [200, { id, deleted: true }];
  }

  // Courses
  if (path === '/talent/courses/me' && method === 'GET') {
    const pending = PROGRAMS.flatMap((p) => p.cohorts.filter((c) => account.enrolled.includes(c.id)).map((c) => ({
      id: 'e-' + c.id, status: 'PENDING_APPROVAL', cohortId: c.id, cohortTitle: c.title, programTitle: p.title,
    })));
    return [200, { coursesTaken: [], enrollmentRequests: pending, upcomingCourses: PROGRAMS.filter((p) => p.cohorts.some((c) => c.status === 'UPCOMING')) }];
  }
  const enrol = path.match(/^\/talent\/courses\/([^/]+)\/enroll$/);
  if (enrol && method === 'POST') {
    const id = decodeURIComponent(enrol[1]);
    if (!/^[0-9a-f-]{36}$/.test(id)) return [400, { message: 'Validation failed (uuid is expected)' }];
    if (!PROGRAMS.some((p) => p.cohorts.some((c) => c.id === id))) return [404, { message: 'Cohort not found' }];
    if (!account.enrolled.includes(id)) account.enrolled.push(id);
    return [200, { id: `e-${id}`, cohortId: id, userId: account.id, status: 'PENDING_APPROVAL' }];
  }
  const withdrawEnrol = path.match(/^\/talent\/courses\/enrollment-requests\/([^/]+)\/withdraw$/);
  if (withdrawEnrol && method === 'PATCH') {
    const enrollmentId = decodeURIComponent(withdrawEnrol[1]);
    const cohortId = enrollmentId.replace(/^e-/, '');
    account.enrolled = account.enrolled.filter((id) => id !== cohortId);
    return [200, { id: enrollmentId, status: 'WITHDRAWN' }];
  }
  if (path === '/users/me/notifications' && method === 'GET') return [200, []];
  if (path === '/opportunities/applications/me' && method === 'GET') return [200, account.applications];
  const apply = path.match(/^\/opportunities\/([^/]+)\/apply$/);
  if (apply && method === 'POST') {
    if (input.disclosureConsent !== true) return [400, { message: 'Explicit disclosureConsent is required before applying' }];
    const opportunityId = decodeURIComponent(apply[1]);
    if (!OPPORTUNITIES.some((item) => item.id === opportunityId)) return [404, { message: 'Opportunity not found' }];
    if (account.applications.some((item) => item.opportunityId === opportunityId && !['REJECTED', 'WITHDRAWN'].includes(item.status))) {
      return [409, { message: 'You have already applied to this opportunity' }];
    }
    const application = {
      id: uuid(), opportunityId, status: 'SUBMITTED', attempt: account.applications.filter((item) => item.opportunityId === opportunityId).length + 1,
      response: null, applicantReply: null, appliedAt: now(),
    };
    account.applications.unshift(application);
    return [200, { application, feeChargedNgn: 0 }];
  }
  const applicationAction = path.match(/^\/opportunities\/applications\/me\/([^/]+)\/(withdraw|reply)$/);
  if (applicationAction && method === 'PATCH') {
    const application = account.applications.find((item) => item.id === decodeURIComponent(applicationAction[1]));
    if (!application) return [404, { message: 'Application not found' }];
    if (applicationAction[2] === 'withdraw') {
      if (['ACCEPTED', 'REJECTED', 'WITHDRAWN'].includes(application.status)) return [409, { message: 'This application cannot be updated' }];
      application.status = 'WITHDRAWN';
      return [200, { id: application.id, status: 'WITHDRAWN' }];
    }
    if (application.status !== 'ADDITIONAL_INFORMATION_REQUIRED') return [409, { message: 'This application cannot be updated' }];
    if (!String(input.reply ?? '').trim()) return [400, { message: 'A reply is required' }];
    application.status = 'UNDER_REVIEW';
    application.applicantReply = String(input.reply).trim();
    return [200, { id: application.id, status: 'UNDER_REVIEW' }];
  }

  // Passport, skills and certificates
  if (path === '/passport/me' && method === 'GET') return [200, passport(account)];
  if (path === '/passport/visibility' && method === 'PATCH') {
    if (!['PUBLIC', 'EMPLOYERS_ONLY', 'PRIVATE'].includes(input.visibility)) return [400, { message: ['visibility must be one of the following values: PUBLIC, EMPLOYERS_ONLY, PRIVATE'] }];
    account.visibility = input.visibility;
    return [200, { visibility: input.visibility }];
  }
  if (path === '/passport/skills' && method === 'POST') {
    const t = TAXONOMY.find((x) => x.id === input.skillId);
    if (!t) return [404, { message: 'Taxonomy skill not found' }];
    const existing = account.skills.find((s) => s.skillId === t.id);
    if (existing) { existing.evidenceNote = input.evidenceNote ?? null; return [201, existing]; }
    const added = skillView(t, { evidenceNote: input.evidenceNote ?? null });
    account.skills.push(added);
    return [201, added];
  }
  const skillDel = path.match(/^\/passport\/skills\/([^/]+)$/);
  if (skillDel && method === 'DELETE') {
    const id = decodeURIComponent(skillDel[1]);
    if (!account.skills.some((s) => s.id === id)) return [404, { message: 'Passport skill not found' }];
    account.skills = account.skills.filter((s) => s.id !== id);
    return [200, { deleted: true, id }];
  }
  if (path === '/storage/presign-upload' && method === 'POST') {
    if (local(account.email).startsWith('nostore')) return [503, { message: 'Object storage is not configured' }];
    if (!['application/pdf', 'image/png', 'image/jpeg'].includes(input.contentType) || !(input.sizeBytes > 0 && input.sizeBytes <= 10 * 1024 * 1024)) return [400, { message: ['contentType must be one of the following values'] }];
    const objectKey = `rpl-credential/${account.id}/${uuid()}-${String(input.filename).replace(/[^a-zA-Z0-9._-]/g, '-')}`;
    return [200, { bucket: 'uploads', objectKey, uploadUrl: `http://127.0.0.1:${PORT}/__upload/${encodeURIComponent(objectKey)}`, contentType: input.contentType, expiresInSeconds: 300 }];
  }
  if (path === '/passport/credentials' && method === 'GET') return [200, account.credentials];
  if (path === '/passport/credentials' && method === 'POST') {
    const ids = Array.isArray(input.mappedSkillIds) ? input.mappedSkillIds : [];
    if (!ids.length || ids.some((id) => !TAXONOMY.some((t) => t.id === id))) return [400, { message: 'One or more mappedSkillIds do not exist in the taxonomy' }];
    if (!/^[a-f0-9]{64}$/.test(input.documentSha256 ?? '')) return [400, { message: ['documentSha256 must match /^[a-f0-9]{64}$/ regular expression'] }];
    if (input.objectKey && uploads.get(input.objectKey)?.sha256 !== input.documentSha256) return [400, { message: 'The uploaded file does not match its fingerprint' }];
    const item = { id: uuid(), userId: account.id, title: input.title, qualificationCode: input.qualificationCode ?? null, issuer: input.issuer, documentName: input.documentName,
      documentSha256: input.documentSha256, objectKey: input.objectKey ?? null, issueDate: input.issueDate ?? null, expiryDate: null, mappedSkillIds: ids, rplRequested: true,
      rplStatus: 'PENDING', publicVisible: false, decidedByUserId: null, decisionReason: null, decidedAt: null, notes: null, createdAt: now(), updatedAt: now() };
    account.credentials.unshift(item);
    return [201, item];
  }
  const credVis = path.match(/^\/passport\/credentials\/([^/]+)\/visibility$/);
  if (credVis && method === 'PATCH') {
    const item = account.credentials.find((c) => c.id === decodeURIComponent(credVis[1]));
    if (!item || (input.publicVisible && item.rplStatus !== 'APPROVED')) return [404, { message: 'Eligible credential not found' }];
    item.publicVisible = Boolean(input.publicVisible);
    return [200, { id: item.id, publicVisible: item.publicVisible }];
  }
  const credDel = path.match(/^\/passport\/credentials\/([^/]+)$/);
  if (credDel && method === 'DELETE') {
    const id = decodeURIComponent(credDel[1]);
    if (!account.credentials.some((c) => c.id === id)) return [404, { message: 'Credential wallet item not found' }];
    account.credentials = account.credentials.filter((c) => c.id !== id);
    return [200, { deleted: true, id }];
  }
  // Test-only: a reviewer's decision, so the verified state can be checked (the real API does this in the admin console).
  const decide = path.match(/^\/__decide\/([^/]+)$/);
  if (decide && method === 'POST') {
    const item = account.credentials.find((c) => c.id === decodeURIComponent(decide[1]));
    if (!item) return [404, { message: 'not found' }];
    item.rplStatus = input.decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    item.decisionReason = input.reason ?? null;
    if (item.rplStatus === 'APPROVED') {
      for (const skillId of item.mappedSkillIds) {
        const t = TAXONOMY.find((x) => x.id === skillId);
        const label = `RPL verified: ${item.qualificationCode ?? item.title}`;
        const s = account.skills.find((x) => x.skillId === skillId);
        if (s) Object.assign(s, { evidenceTier: 'VERIFIED', verifiedLabel: label, verificationSource: 'RPL' });
        else account.skills.push(skillView(t, { evidenceTier: 'VERIFIED', verifiedLabel: label, verificationSource: 'RPL' }));
      }
    }
    return [200, item];
  }
  if (path === '/users/me' && method === 'PATCH') {
    if (input.targetOccupation === 'Reject Me') return [400, { message: ['targetOccupation is not allowed'] }];
    if (input.stateOfOrigin !== undefined || input.lgaOfOrigin !== undefined) {
      const problem = place(input.stateOfOrigin ?? account.profile.stateOfOrigin, input.lgaOfOrigin ?? null);
      if (problem) return [400, { message: problem }];
    }
    if (input.stateOfResidence !== undefined && place(input.stateOfResidence)) return [400, { message: place(input.stateOfResidence) }];
    const p = account.profile;
    for (const key of ['firstName', 'otherNames', 'surname', 'dateOfBirth', 'gender', 'maritalStatus', 'stateOfOrigin', 'lgaOfOrigin', 'stateOfResidence', 'displayName', 'location']) {
      if (input[key] !== undefined) p[key] = input[key] || null;
    }
    if (input.displayName === undefined && ['firstName', 'otherNames', 'surname'].some((k) => input[k] !== undefined)) p.displayName = [p.firstName, p.otherNames, p.surname].filter(Boolean).join(' ');
    if (input.stateOfResidence !== undefined) { p.state = p.stateOfResidence; if (input.location === undefined) p.location = p.stateOfResidence; }
    for (const key of ['primaryGoal', 'persona', 'targetOccupation']) if (input[key] !== undefined) account.onboarding[key] = input[key];
    if (input.onboardingStep !== undefined) account.onboarding.step = input.onboardingStep;
    return [200, me(account)];
  }

  if (path === '/organizations' && method === 'GET') {
    seedPartnerOrgs(account);
    return [200, mine(account).map((org) => orgView(org, account))];
  }
  if (path === '/organizations' && method === 'POST') {
    if (input.name === 'Reject Me Ltd') return [400, { message: 'name is not allowed' }];
    const now = new Date().toISOString();
    const org = { id: `org-${nextOrg++}`, name: input.name, cacRegistrationNumber: input.cacRegistrationNumber ?? null, sector: input.sector ?? null,
      verificationStatus: input.cacRegistrationNumber ? 'PENDING_REVIEW' : 'UNVERIFIED', createdAt: now,
      members: [{ userId: account.id, email: account.email, role: 'OWNER', joinedAt: now }, { userId: 'u-teammate', email: 'teammate@example.com', role: 'RECRUITER', joinedAt: now }] };
    orgs.set(org.id, org);
    return [201, orgView(org, account)];
  }
  if (path === '/organizations/invitations/accept') {
    if (input.token !== 'good-invite') return [400, { message: 'This invitation has expired or was already used' }];
    const now = new Date().toISOString();
    const org = { id: `org-${nextOrg++}`, name: 'Invited Co', cacRegistrationNumber: null, sector: null, verificationStatus: 'VERIFIED', createdAt: now,
      members: [{ userId: 'u-boss', email: 'boss@example.com', role: 'OWNER', joinedAt: now }, { userId: account.id, email: account.email, role: 'RECRUITER', joinedAt: now }] };
    orgs.set(org.id, org);
    return [200, { organizationId: org.id }];
  }
  const match = path.match(/^\/organizations\/([^/]+)(\/members(?:\/invite|\/([^/]+))?)?$/);
  const org = match ? orgs.get(decodeURIComponent(match[1])) : undefined;
  if (match && (!org || !org.members.some((m) => m.userId === account.id))) return [404, { message: 'Organization not found' }];
  if (org) {
    const [, , sub, memberId] = match;
    if (!sub && method === 'GET') return [200, orgView(org, account)];
    if (!sub && method === 'PATCH') {
      if (input.name !== undefined) org.name = input.name;
      if ('cacRegistrationNumber' in input) org.cacRegistrationNumber = input.cacRegistrationNumber;
      if ('sector' in input) org.sector = input.sector;
      return [200, orgView(org, account)];
    }
    if (sub === '/members' && method === 'GET') return [200, org.members];
    if (sub === '/members/invite' && method === 'POST') {
      return org.members.some((m) => m.email === input.email) ? [409, { message: 'Already a member' }] : [201, { invited: true }];
    }
    if (memberId && method === 'DELETE') {
      org.members = org.members.filter((m) => m.userId !== decodeURIComponent(memberId));
      return [200, { removed: true }];
    }
  }

  if (path === '/sponsorships/me' && method === 'GET') {
    return [200, [...pledges.values()].filter((pledge) => canSeePledge(account, pledge)).map(pledgeView)];
  }
  if (path === '/sponsorships' && method === 'POST') {
    const programIds = Array.isArray(input.programIds) ? input.programIds : [];
    const linked = PROGRAMS.filter((program) => programIds.includes(program.id)).map((program) => ({ id: program.id, slug: program.slug, title: program.title }));
    if (!linked.length) return [400, { message: 'Choose at least one programme.' }];
    const sponsorType = input.sponsorType === 'ORGANIZATION' ? 'ORGANIZATION' : 'INDIVIDUAL';
    if (sponsorType === 'ORGANIZATION') {
      const orgId = String(input.organizationId ?? '');
      if (!billingOrgIds(account).includes(orgId)) return [403, { message: 'You do not have access to this sponsorship' }];
    }
    const amountNgn = Number(input.amountNgn);
    if (!Number.isFinite(amountNgn) || amountNgn < 1000) return [400, { message: 'Enter an amount of at least NGN 1,000.' }];
    const id = uuid();
    const pledge = {
      id, ownerUserId: account.id, sponsorName: String(input.sponsorName ?? '').trim() || account.email, sponsorType,
      organizationId: sponsorType === 'ORGANIZATION' ? input.organizationId : null, status: 'PLEDGED', amountNgn,
      invoiceNumber: `DBI-INV-2026-${id.replace(/-/g, '')}`, receiptNumber: null, paymentReference: null, confirmedAt: null,
      targetState: input.targetState ?? null, targetLga: input.targetLga ?? null, targetBeneficiaries: Number(input.targetBeneficiaries) || 1,
      sponsorVisibilityEnabled: input.sponsorVisibilityEnabled !== false, programs: linked,
    };
    pledges.set(id, pledge);
    return [201, pledgeView(pledge)];
  }
  const billing = path.match(/^\/sponsorships\/([^/]+)\/(invoice|impact-report|visibility)$/);
  if (billing) {
    const pledge = pledges.get(decodeURIComponent(billing[1]));
    if (!pledge) return [404, { message: 'Sponsorship not found' }];
    if (!canSeePledge(account, pledge)) return [403, { message: 'You do not have access to this sponsorship' }];
    if (billing[2] === 'visibility' && method === 'PATCH') {
      pledge.sponsorVisibilityEnabled = Boolean(input.sponsorVisibilityEnabled);
      return [200, { sponsorVisibilityEnabled: pledge.sponsorVisibilityEnabled }];
    }
    if (billing[2] === 'invoice' && method === 'GET') {
      const document = { id: pledge.id, sponsorName: pledge.sponsorName, amountNgn: pledge.amountNgn, currency: 'NGN', status: pledge.status,
        invoiceNumber: pledge.invoiceNumber, receiptNumber: pledge.receiptNumber };
      if (pledge.status === 'PLEDGED' && pledge.invoiceNumber) {
        return [200, { ...document, documentType: 'INVOICE', issuedAt: now(), paymentInstructions: 'Contact DBI for payment instructions.' }];
      }
      if (['ACTIVE', 'COMPLETED'].includes(pledge.status) && pledge.receiptNumber) {
        return [200, { ...document, documentType: 'RECEIPT', issuedAt: pledge.confirmedAt, confirmedAt: pledge.confirmedAt, paymentReference: pledge.paymentReference }];
      }
      return [404, { message: 'No billing document is available for this sponsorship' }];
    }
    if (billing[2] === 'impact-report' && method === 'GET') {
      return [200, { ...pledgeView(pledge), metrics: { enrolledCount: null, completedCount: null, ageBandBreakdown: {} } }];
    }
  }

  return [404, { message: `Cannot ${method} ${path}` }];
}

createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  const url = new URL(request.url, 'http://mock');
  const send = (status, data) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(data)); };
  // What the tests ask the mock about the requests it received (never part of the real API).
  if (url.pathname === '/__log') return send(200, log);
  // Stands in for the storage bucket's presigned upload URL (a different origin from the site).
  if (url.pathname.startsWith('/__upload/')) {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'PUT', 'access-control-allow-headers': 'content-type' };
    if (request.method === 'OPTIONS') { response.writeHead(204, cors); return response.end(); }
    if (request.method !== 'PUT') { response.writeHead(405, cors); return response.end(); }
    const bytes = Buffer.concat(chunks);
    uploads.set(decodeURIComponent(url.pathname.slice('/__upload/'.length)), { size: bytes.length, type: request.headers['content-type'], sha256: createHash('sha256').update(bytes).digest('hex') });
    response.writeHead(200, cors);
    return response.end();
  }
  let body;
  try { body = raw ? JSON.parse(raw) : undefined; } catch { return send(400, { message: 'Body is not JSON' }); }
  const path = url.pathname.replace(/^\/api\/v1/, '');
  log.push({ method: request.method, path, bearer: Boolean(request.headers.authorization), cookie: Boolean(request.headers.cookie),
    contentType: request.headers['content-type'] ?? null, email: bearer(request)?.email ?? body?.email ?? null });
  const [status, data] = route(request.method, path, body, request);
  send(status, data);
}).listen(PORT, '127.0.0.1', () => console.log(`mock API on http://127.0.0.1:${PORT}`));
