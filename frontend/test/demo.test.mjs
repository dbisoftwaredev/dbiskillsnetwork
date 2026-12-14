import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
require('ts-node').register({ skipProject: true, transpileOnly: true, compilerOptions: { module: 'commonjs', moduleResolution: 'node' } });

function load(env) {
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = env;
  const path = require.resolve('../lib/demo.ts');
  delete require.cache[path];
  delete require.cache[require.resolve('../lib/demo-gate.ts')];
  try { return require(path); } finally { process.env.NODE_ENV = before; }
}

test('demo sign-in is off in production and real tokens are never intercepted', () => {
  const prod = load('production');
  assert.equal(prod.DEMO_ENABLED, false);
  const dev = load('development');
  const { accessToken } = dev.demoTokens('a@example.com', 'TALENT');
  assert.equal(prod.isDemoRequest(accessToken, undefined), false);
  assert.equal(dev.isDemoRequest(accessToken, undefined), true);
  assert.equal(dev.isDemoRequest('real.eyJzdWIiOiJ4In0.sig', undefined), false);
  assert.equal(dev.isDemoRequest(undefined, undefined), false);
});

test('demo talent profile saves and reads back', () => {
  const dev = load('development');
  const { accessToken } = dev.demoTokens('talent@example.com', 'TALENT');
  const saved = dev.demoResponse('/users/me', 'PATCH', { primaryGoal: 'FIND_JOB', targetOccupation: 'NOC Engineer' }, accessToken);
  assert.equal(saved.ok, true);
  const me = dev.demoResponse('/users/me', 'GET', undefined, accessToken);
  assert.equal(me.data.onboarding.targetOccupation, 'NOC Engineer');
  assert.equal(me.data.emailVerified, true);
});

test('demo organization workspace: create, invite, list, remove', () => {
  const dev = load('development');
  const { accessToken } = dev.demoTokens('owner@example.com', 'ORGANIZATION_REPRESENTATIVE');
  const created = dev.demoResponse('/organizations', 'POST', { name: 'Fibrelink Ltd' }, accessToken);
  assert.equal(created.data.role, 'OWNER');
  const id = created.data.id;
  assert.equal(dev.demoResponse(`/organizations/${id}/members/invite`, 'POST', { email: 'rec@example.com', role: 'RECRUITER' }, accessToken).ok, true);
  assert.equal(dev.demoResponse(`/organizations/${id}/members/invite`, 'POST', { email: 'rec@example.com', role: 'RECRUITER' }, accessToken).status, 409);
  const members = dev.demoResponse(`/organizations/${id}/members`, 'GET', undefined, accessToken).data;
  assert.equal(members.length, 2);
  const recruiter = members.find((m) => m.role === 'RECRUITER');
  dev.demoResponse(`/organizations/${id}/members/${recruiter.userId}`, 'DELETE', undefined, accessToken);
  assert.equal(dev.demoResponse(`/organizations/${id}/members`, 'GET', undefined, accessToken).data.length, 1);
});

test('demo answers sign-in, sign-up and account setup the way the browser now calls them', () => {
  const dev = load('development');
  assert.equal(dev.isDemoPath('/auth/signin'), true);
  assert.equal(dev.isDemoPath('/auth/forgot-password'), false);
  assert.equal(load('production').isDemoPath('/auth/signin'), false);

  const created = dev.demoResponse('/auth/signup', 'POST', { email: 'New@Example.com', password: 'x' }, undefined);
  assert.equal(created.status, 201);
  assert.equal(dev.isDemoRequest(created.data.accessToken, undefined), true);
  assert.equal(dev.demoResponse('/auth/signin', 'POST', {}, undefined).status, 400);

  const setup = dev.demoResponse('/auth/complete-account-setup', 'POST', { accountType: 'ORGANIZATION_REPRESENTATIVE' }, created.data.accessToken);
  assert.equal(dev.demoResponse('/users/me', 'GET', undefined, setup.data.accessToken).data.accountType, 'ORGANIZATION_REPRESENTATIVE');
  assert.equal(dev.demoResponse('/auth/complete-account-setup', 'POST', { accountType: 'ADMIN' }, created.data.accessToken).status, 400);
  assert.equal(dev.demoResponse('/auth/complete-account-setup', 'POST', { accountType: 'TALENT' }, undefined).status, 401);
});

test('demo keeps the full profile and serves the states list in the API shape', () => {
  const dev = load('development');
  const { accessToken } = dev.demoTokens('profile@example.com', 'TALENT');
  const places = dev.demoResponse('/locations/states', 'GET', undefined, accessToken).data;
  assert.equal(places.states.length, 37);
  assert.ok(places.states.find((s) => s.name === 'Lagos').lgas.includes('Ikeja'));
  const saved = dev.demoResponse('/users/me', 'PATCH', { firstName: 'Ada', otherNames: '', surname: 'Obi', dateOfBirth: '2000-05-01', stateOfResidence: 'Lagos',
    primaryGoal: 'FIND_JOB', targetOccupation: 'Data Analyst' }, accessToken).data;
  assert.equal(saved.profile.displayName, 'Ada Obi');
  assert.equal(saved.profile.dateOfBirth, '2000-05-01');
  assert.equal(saved.profile.location, 'Lagos');
  assert.equal(saved.profile.complete, true);
});

test('demo partner can pledge personally and read the invoice', () => {
  const dev = load('development');
  const { accessToken } = dev.demoTokens('sponsor@example.com', 'ORGANIZATION_REPRESENTATIVE');
  const programs = dev.demoResponse('/programs', 'GET', undefined, accessToken).data.programs;
  const created = dev.demoResponse('/sponsorships', 'POST', {
    sponsorName: 'Ada Sponsor', sponsorType: 'INDIVIDUAL', amountNgn: 250000, programIds: [programs[0].id], targetBeneficiaries: 20, sponsorVisibilityEnabled: true,
  }, accessToken);
  assert.equal(created.status, 201);
  assert.equal(created.data.status, 'PLEDGED');
  assert.match(created.data.invoiceNumber, /^DBI-INV-2026-/);
  const mine = dev.demoResponse('/sponsorships/me', 'GET', undefined, accessToken);
  assert.equal(mine.data.length, 1);
  const invoice = dev.demoResponse(`/sponsorships/${created.data.id}/invoice`, 'GET', undefined, accessToken);
  assert.equal(invoice.data.documentType, 'INVOICE');
  const impact = dev.demoResponse(`/sponsorships/${created.data.id}/impact-report`, 'GET', undefined, accessToken);
  assert.equal(impact.data.metrics.enrolledCount, null);
});
