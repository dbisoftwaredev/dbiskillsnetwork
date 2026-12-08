import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
require('ts-node').register({ skipProject: true, transpileOnly: true, compilerOptions: { module: 'commonjs', moduleResolution: 'node' } });
const j = require('../lib/journey.ts');

test('a target role maps to its pathway, and unknown or missing roles have no roadmap', () => {
  assert.equal(j.pathwayFor('Data Analyst'), 'data');
  assert.equal(j.pathwayFor('NOC Engineer'), 'networks');
  assert.equal(j.pathwayFor('Cybersecurity Analyst'), 'cloud');
  assert.equal(j.pathwayFor('UI/UX Designer'), 'design');
  assert.equal(j.pathwayFor('Chef'), null);
  assert.equal(j.roadmapFor(null), null);
  assert.equal(j.roadmapFor('  '), null);
});

test('a Data Analyst roadmap starts with the foundations course and ends with verification and sharing', () => {
  const roadmap = j.roadmapFor('Data Analyst');
  assert.equal(roadmap.stages.length, 5);
  assert.equal(roadmap.stages[0].name, 'Start here');
  assert.equal(j.recommendedCourse(roadmap, []).id, 'da-1');
  assert.deepEqual(roadmap.stages.slice(3).map((s) => s.id), ['verify', 'share']);
  assert.deepEqual(j.stageStates(roadmap, [], 0), ['current', 'next', 'next', 'next', 'next']);
  // Starting the first course moves the journey on and recommends the next one.
  assert.deepEqual(j.stageStates(roadmap, ['da-1'], 0).slice(0, 2), ['done', 'current']);
  assert.equal(j.recommendedCourse(roadmap, ['da-1']).id, 'da-2');
  for (const stage of roadmap.stages) if (stage.courseId) assert.ok(j.COURSES.some((c) => c.id === stage.courseId));
});

test('every pathway has a roadmap with no repeated course', () => {
  for (const id of Object.keys(j.PATHWAYS)) {
    const roadmap = j.roadmapFor(j.PATHWAYS[id].role);
    assert.equal(roadmap.pathway, id);
    const ids = roadmap.stages.map((s) => s.courseId).filter(Boolean);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(ids.length >= 1);
  }
});

const input = (over = {}) => ({ type: 'SKILL', title: 'Python', issuer: '', year: '', evidenceUrl: '', route: 'TEST', fileName: '', ...over });

test('only verified credentials are ever public', () => {
  const shown = j.publicClaims(j.SAMPLE_CLAIMS);
  assert.ok(shown.length > 0 && shown.length < j.SAMPLE_CLAIMS.length);
  assert.ok(shown.every((c) => c.status === 'VERIFIED'));
  const added = j.newClaim(input({ type: 'CERTIFICATION', title: ' Cloud Practitioner ', route: 'CERTIFICATE', fileName: 'cert.pdf' }), 'c-1');
  assert.equal(added.status, 'TEST_DUE');
  assert.equal(added.title, 'Cloud Practitioner');
  assert.equal(added.fileName, 'cert.pdf');
  assert.equal(j.publicClaims([added]).length, 0);
  assert.equal(j.newClaim(input({ fileName: 'ignored.pdf' }), 'c-2').fileName, undefined);
  assert.deepEqual(j.claimCounts([...j.SAMPLE_CLAIMS, added]), { VERIFIED: 3, IN_REVIEW: 1, TEST_DUE: 2 });
});

test('new credentials are validated before they can be submitted', () => {
  assert.deepEqual(j.validateClaim(input()), {});
  assert.ok(j.validateClaim(input({ title: ' ' })).title);
  assert.ok(j.validateClaim(input({ type: 'OTHER' })).type);
  assert.ok(j.validateClaim(input({ year: '26' })).year);
  assert.ok(j.validateClaim(input({ evidenceUrl: 'javascript:alert(1)' })).evidenceUrl);
  assert.ok(j.validateClaim(input({ evidenceUrl: 'http://example.com' })).evidenceUrl);
  assert.ok(j.validateClaim(input({ route: '' })).route);
  // The certificate route needs the certificate; the test route needs nothing more.
  assert.ok(j.validateClaim(input({ route: 'CERTIFICATE' })).proof);
  assert.deepEqual(j.validateClaim(input({ route: 'CERTIFICATE', fileName: 'cert.pdf' })), {});
  assert.deepEqual(j.validateClaim(input({ route: 'CERTIFICATE', evidenceUrl: 'https://example.com/cert' })), {});
});

test('no certificate: passing the skills test verifies, failing keeps it hidden', () => {
  const claim = j.newClaim(input({ title: 'SQL for analysis' }), 'c-1');
  const test_ = j.assessmentFor(claim);
  assert.equal(test_.kind, 'Skills test');
  assert.equal(test_.questions.length, 5);
  const right = test_.questions.map((q) => q.answer);
  const failed = j.applyResult(claim, j.gradeQuiz(test_, right.map(() => null)));
  assert.equal(failed.status, 'TEST_DUE');
  assert.equal(j.publicClaims([failed]).length, 0);
  assert.deepEqual(j.verificationSteps(failed).map((s) => s.state), ['done', 'current', 'todo']);
  const oneWrong = j.gradeQuiz(test_, right.map((a, i) => (i === 0 ? (a + 1) % 4 : a)));
  assert.deepEqual(oneWrong, { score: 4, total: 5, passed: true });
  const passed = j.applyResult(failed, oneWrong);
  assert.equal(passed.status, 'VERIFIED');
  assert.equal(passed.note, undefined);
  assert.deepEqual(j.verificationSteps(passed).map((s) => s.state), ['done', 'done', 'done']);
});

test('with a certificate: the quiz is shorter, and passing it still waits for the certificate check', () => {
  const claim = j.newClaim(input({ type: 'CERTIFICATION', title: 'Project Management', route: 'CERTIFICATE', fileName: 'cert.pdf' }), 'c-1');
  const quiz = j.assessmentFor(claim);
  assert.equal(quiz.kind, 'Short quiz');
  assert.equal(quiz.questions.length, 3);
  assert.deepEqual(j.verificationSteps(claim).map((s) => s.state), ['done', 'current', 'todo', 'todo']);
  const passed = j.applyResult(claim, j.gradeQuiz(quiz, quiz.questions.map((q) => q.answer)));
  assert.equal(passed.status, 'IN_REVIEW');
  assert.equal(j.publicClaims([passed]).length, 0);
  assert.deepEqual(j.verificationSteps(passed).map((s) => s.state), ['done', 'done', 'current', 'todo']);
  // Every sample answer index points at a real option.
  for (const route of ['CERTIFICATE', 'TEST']) for (const title of ['SQL', 'Welding']) for (const q of j.assessmentFor({ route, title }).questions) assert.ok(q.options[q.answer]);
});

test('share handles are URL-safe and read back as a name', () => {
  assert.equal(j.handleFor('Ada  Okafor', 'ada@example.com'), 'ada-okafor');
  assert.equal(j.handleFor(null, 'Tunde.B@example.com'), 'tunde-b');
  assert.equal(j.handleFor('!!!', '@x'), 'profile');
  assert.equal(j.nameFromHandle('ada-okafor'), 'Ada Okafor');
});
