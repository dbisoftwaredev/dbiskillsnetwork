import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
require('ts-node').register({ skipProject: true, transpileOnly: true, compilerOptions: { module: 'commonjs', moduleResolution: 'node' } });
const j = require('../lib/journey.ts');
const p = require('../lib/programs.ts');

// Shaped like GET /programs.
const cat = (slug, name, sector) => ({ id: `c-${slug}`, slug, name, sector });
const cohort = (id, status, startDate, endDate = null) => ({ id, programId: 'x', title: id, status, startDate, endDate, state: 'Delta', lga: 'Warri North', venue: 'Hub', capacity: 50 });
const FIBRE = { id: 'p-fibre', slug: 'fibre', title: 'Fibre', description: '', level: 'FOUNDATION', categories: [cat('fibre-optics-transmission', 'Fibre Optics & Transmission', 'TELECOMMS'), cat('ip-networking-noc', 'IP Networking & NOC', 'ICT')],
  cohorts: [cohort('c-old', 'COMPLETED', '2026-01-01', '2026-03-01'), cohort('c-next', 'UPCOMING', '2027-02-01', '2027-03-29'), cohort('c-now', 'ACTIVE', '2026-12-01', '2027-01-30')] };
const CLOUD = { id: 'p-cloud', slug: 'cloud', title: 'Cloud', description: '', level: 'INTERMEDIATE', categories: [cat('cloud-devops', 'Cloud & DevOps', 'TECH')], cohorts: [cohort('c-cloud', 'UPCOMING', '2027-01-15')] };
const DONE = { id: 'p-done', slug: 'done', title: 'Done', description: '', level: 'FOUNDATION', categories: [cat('satellite-microwave-backhaul', 'Satellite & Microwave Backhaul', 'TELECOMMS')], cohorts: [cohort('c-done', 'COMPLETED', '2026-01-01')] };
const PROGRAMS = [CLOUD, FIBRE, DONE];
const fits = (program, pathway) => p.programFits(program, pathway);

test('a target role maps to its pathway, and unknown or missing roles have no roadmap', () => {
  assert.equal(j.pathwayFor('Data Analyst'), 'data');
  assert.equal(j.pathwayFor('NOC Engineer'), 'networks');
  assert.equal(j.pathwayFor('Cybersecurity Analyst'), 'cloud');
  assert.equal(j.pathwayFor('UI/UX Designer'), 'design');
  assert.equal(j.pathwayFor('Chef'), null);
  assert.equal(j.roadmapFor(null, PROGRAMS, fits), null);
  assert.equal(j.roadmapFor('  ', PROGRAMS, fits), null);
});

test('API categories map to pathways; the sector only picks a photo', () => {
  assert.equal(p.pathwayOfCategory(cat('fibre-optics-transmission', 'Fibre Optics & Transmission', 'TELECOMMS')), 'networks');
  assert.equal(p.pathwayOfCategory(cat('cybersecurity-soc', 'Cybersecurity & SOC', 'TECH')), 'cloud');
  assert.equal(p.pathwayOfCategory(cat('data-analytics-applied-ai', 'Data Analytics & Applied AI', 'TECH')), 'data');
  assert.equal(p.pathwayOfCategory(cat('satellite-microwave-backhaul', 'Satellite & Microwave Backhaul', 'TELECOMMS')), 'networks');
  assert.equal(p.pathwayOfCategory(cat('enterprise-systems-governance', 'Enterprise Systems & Governance', 'ICT')), 'networks');
  assert.equal(p.categoryPathway(cat('enterprise-systems-governance', 'Enterprise Systems & Governance', 'ICT')), null, 'a fallback photo is not a pathway match');
  assert.ok(!p.programFits({ ...CLOUD, categories: [cat('digital-literacy-workplace-ict', 'Digital Literacy & Workplace ICT', 'ICT')] }, 'networks'));
  assert.ok(p.programFits(FIBRE, 'networks'));
  assert.ok(!p.programFits(FIBRE, 'cloud'));
  assert.ok(!p.programFits(FIBRE, null));
});

test('the cohort to join is the one under way, else the next to start; completed ones never are', () => {
  assert.equal(p.openCohort(FIBRE).id, 'c-now');
  assert.equal(p.openCohort({ ...FIBRE, cohorts: FIBRE.cohorts.filter((c) => c.status !== 'ACTIVE') }).id, 'c-next');
  assert.equal(p.openCohort(DONE), null);
  assert.equal(p.enrolledCohort(FIBRE, ['c-next']).id, 'c-next');
  assert.equal(p.enrolledCohort(FIBRE, ['c-cloud']), null);
});

test('cohort dates, length and place read the way people say them', () => {
  assert.equal(p.cohortDates(cohort('a', 'ACTIVE', '2026-12-01', '2027-01-30')), '1 Dec 2026 – 30 Jan 2027');
  assert.equal(p.cohortDates(cohort('a', 'UPCOMING', '2027-01-15')), 'Starts 15 Jan 2027');
  assert.equal(p.cohortWeeks(cohort('a', 'ACTIVE', '2026-12-01', '2027-01-30')), 9);
  assert.equal(p.cohortWeeks(cohort('a', 'ACTIVE', '2026-12-01')), null);
  assert.equal(p.cohortPlace({ ...cohort('a', 'ACTIVE', '2026-12-01'), venue: null }), 'Warri North, Delta');
  assert.equal(p.levelLabel('INTERMEDIATE'), 'Intermediate');
});

test('the course filter lists each category once and puts courses that fit first', () => {
  assert.deepEqual(p.categoriesIn(PROGRAMS).map((c) => c.slug), ['cloud-devops', 'fibre-optics-transmission', 'ip-networking-noc', 'satellite-microwave-backhaul']);
  assert.deepEqual(p.programsShown(PROGRAMS, 'all', 'networks').map((x) => x.id), ['p-fibre', 'p-done', 'p-cloud']);
  assert.deepEqual(p.programsShown(PROGRAMS, 'cloud-devops', 'networks').map((x) => x.id), ['p-cloud']);
});

test('a roadmap is built from the courses that fit the pathway, then verification and sharing', () => {
  const roadmap = j.roadmapFor('Network Engineer', PROGRAMS, fits);
  assert.equal(roadmap.pathway, 'networks');
  assert.deepEqual(roadmap.stages.map((s) => s.programId ?? s.id), ['p-fibre', 'p-done', 'verify', 'share']);
  assert.equal(j.recommendedProgramId(roadmap, []), 'p-fibre');
  assert.equal(j.recommendedProgramId(roadmap, ['p-fibre']), 'p-done');
  assert.deepEqual(j.stageStates(roadmap, [], 0), ['current', 'next', 'next', 'next']);
  assert.deepEqual(j.stageStates(roadmap, ['p-fibre', 'p-done'], 1), ['done', 'done', 'done', 'current']);
});

test('a pathway with no course yet still has a roadmap that points to the catalogue', () => {
  const roadmap = j.roadmapFor('UI/UX Designer', PROGRAMS, fits);
  assert.equal(roadmap.stages[0].programId, undefined);
  assert.equal(roadmap.stages[0].action.href, '/talent/courses');
  assert.equal(j.recommendedProgramId(roadmap, []), null);
});

// Shaped like GET /passport/me.
const skill = (id, skillId, evidenceTier, verifiedLabel = null) => ({ id, skillId, skillSlug: skillId, skillName: `Skill ${skillId}`, domainName: 'Fibre', safetyCritical: false,
  evidenceTier, confidence: 'INSUFFICIENT_EVIDENCE', proficiency: null, selfRating: null, verificationSource: 'NONE', verifiedLabel, evidenceNote: null });
const credential = (id, rplStatus, mappedSkillIds, decisionReason = null) => ({ id, title: `Cert ${id}`, qualificationCode: null, issuer: 'Cisco', documentName: 'c.pdf',
  issueDate: '2025-04', expiryDate: null, mappedSkillIds, rplStatus, decisionReason, createdAt: '2026-12-01T00:00:00Z' });
const PASSPORT = {
  skills: [skill('s1', 'k1', 'VERIFIED', 'RPL: CCNA'), skill('s2', 'k2', 'DECLARED'), skill('s3', 'k3', 'DECLARED')],
  credentials: [credential('c1', 'APPROVED', ['k1']), credential('c2', 'PENDING', ['k2']), credential('c3', 'REJECTED', ['k3'], 'Document unreadable')],
};

test('the passport becomes one list: certificates by review state, skills by evidence tier', () => {
  const claims = j.claimsFromPassport(PASSPORT);
  const byId = Object.fromEntries(claims.map((c) => [`${c.source}:${c.id}`, c]));
  assert.equal(byId['credential:c1'].status, 'VERIFIED');
  assert.equal(byId['credential:c2'].status, 'IN_REVIEW');
  assert.equal(byId['credential:c3'].status, 'UNVERIFIED');
  assert.match(byId['credential:c3'].note, /Document unreadable/);
  assert.equal(byId['credential:c1'].year, '2025');
  assert.equal(byId['skill:s1'].status, 'VERIFIED');
  assert.equal(byId['skill:s1'].verifiedBy, 'RPL: CCNA');
  assert.equal(byId['skill:s2'].status, 'IN_REVIEW', 'a skill covered by a certificate in review is in review too');
  assert.equal(byId['skill:s3'].status, 'UNVERIFIED');
  assert.deepEqual(j.claimCounts(claims), { VERIFIED: 2, IN_REVIEW: 2, UNVERIFIED: 2 });
});

test('only verified credentials are ever public', () => {
  const shown = j.publicClaims(j.claimsFromPassport(PASSPORT));
  assert.ok(shown.length === 2 && shown.every((c) => c.status === 'VERIFIED'));
});

test('the tracker shows where each credential is waiting', () => {
  const [approved, pending] = j.claimsFromPassport(PASSPORT);
  assert.deepEqual(j.verificationSteps(approved).map((s) => s.state), ['done', 'done', 'done']);
  assert.deepEqual(j.verificationSteps(pending).map((s) => s.state), ['done', 'current', 'todo']);
  const declared = j.claimsFromPassport(PASSPORT).find((c) => c.id === 's3');
  assert.deepEqual(j.verificationSteps(declared).map((s) => s.label), ['Added', 'Certificate sent', 'Verified']);
  assert.deepEqual(j.verificationSteps(declared).map((s) => s.state), ['done', 'current', 'todo']);
});

test('a certificate is checked against the API limits before anything is uploaded', () => {
  const today = new Date('2026-12-09T12:00:00Z');
  const good = { title: 'CCNA', issuer: 'Cisco', qualificationCode: '', issueDate: '2025-04', skillIds: ['k1'], file: { name: 'c.pdf', size: 1000, type: 'application/pdf' } };
  assert.deepEqual(j.validateCertificate(good, today), {});
  const bad = j.validateCertificate({ title: ' ', issuer: '', qualificationCode: 'x'.repeat(41), issueDate: '2027-01', skillIds: [], file: null }, today);
  assert.deepEqual(Object.keys(bad).sort(), ['file', 'issueDate', 'issuer', 'qualificationCode', 'skills', 'title']);
  assert.ok(j.validateCertificate({ ...good, skillIds: Array.from({ length: 11 }, (_, i) => `k${i}`) }, today).skills);
  assert.ok(j.validateCertificate({ ...good, file: { name: 'c.docx', size: 10, type: 'application/msword' } }, today).file);
  assert.ok(j.validateCertificate({ ...good, file: { name: 'c.pdf', size: 11 * 1024 * 1024, type: 'application/pdf' } }, today).file);
});
