// A stand-in for the NestJS API, used only by tests/forms. It answers the endpoints the frontend's
// forms call with the same shapes and status codes, from memory, so every form flow can be driven
// in a real browser without a database or email delivery. Behaviour is chosen by the email address:
//   mfa…        sign-in asks for an emailed code (123456)      fresh…    account type not chosen yet
//   org…        organization account                           ready…    talent with a complete profile
//   throttled…  sign-in answers 429                            secured…  email codes already on
//   taken…      sign-up answers 409
import { createServer } from 'node:http';

const PORT = Number(process.env.MOCK_API_PORT || 3001);
export const PASSWORD = 'correct-horse-battery';
const STATES = [
  { code: 'AN', name: 'Anambra', lgas: ['Awka North', 'Awka South'] },
  { code: 'FC', name: 'Federal Capital Territory', lgas: ['Bwari'] },
  { code: 'LA', name: 'Lagos', lgas: ['Epe', 'Ikeja'] },
];

const users = new Map();
const orgs = new Map();
const log = [];
let nextOrg = 1;

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const local = (email) => email.split('@')[0];
const typeFor = (email) => (local(email).startsWith('org') ? 'ORGANIZATION_REPRESENTATIVE' : 'TALENT');

function user(email) {
  if (!users.has(email)) {
    const ready = local(email).startsWith('ready');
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

function route(method, path, body, request) {
  const input = body ?? {};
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

  if (path === '/organizations' && method === 'GET') return [200, mine(account).map((org) => orgView(org, account))];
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
  return [404, { message: `Cannot ${method} ${path}` }];
}

createServer(async (request, response) => {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  const url = new URL(request.url, 'http://mock');
  const send = (status, data) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(data)); };
  // What the tests ask the mock about the requests it received (never part of the real API).
  if (url.pathname === '/__log') return send(200, log);
  let body;
  try { body = raw ? JSON.parse(raw) : undefined; } catch { return send(400, { message: 'Body is not JSON' }); }
  const path = url.pathname.replace(/^\/api\/v1/, '');
  log.push({ method: request.method, path, bearer: Boolean(request.headers.authorization), cookie: Boolean(request.headers.cookie),
    contentType: request.headers['content-type'] ?? null, email: bearer(request)?.email ?? body?.email ?? null });
  const [status, data] = route(request.method, path, body, request);
  send(status, data);
}).listen(PORT, '127.0.0.1', () => console.log(`mock API on http://127.0.0.1:${PORT}`));
