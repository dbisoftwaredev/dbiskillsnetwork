import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
require('ts-node').register({ skipProject: true, transpileOnly: true, compilerOptions: { module: 'commonjs', moduleResolution: 'node' } });
const { checklist, progress, nextStep, greeting, firstName, initials, profileComplete } = require('../lib/talent.ts');

const me = (over = {}) => ({
  id: 'u1', email: 'ada@example.com', accountType: 'TALENT', emailVerified: true, mfaEnabled: false, createdAt: '2026-11-20T00:00:00Z',
  profile: { displayName: null, location: null },
  onboarding: { primaryGoal: null, persona: null, targetOccupation: null, step: 'GOAL', completedAt: null },
  ...over,
});

test('next step follows goal, role, email, two-step order', () => {
  assert.equal(nextStep(me()).id, 'goal');
  const withGoal = me({ onboarding: { ...me().onboarding, primaryGoal: 'FIND_JOB' } });
  assert.equal(nextStep(withGoal).id, 'role');
  const withRole = me({ onboarding: { ...withGoal.onboarding, targetOccupation: 'NOC Engineer' } });
  assert.equal(nextStep(withRole).id, 'mfa');
  assert.equal(nextStep({ ...withRole, emailVerified: false }).id, 'email');
  assert.equal(nextStep({ ...withRole, mfaEnabled: true }).id, 'ready');
});

test('progress ignores features that are not live yet', () => {
  const steps = checklist(me());
  assert.ok(steps.some((s) => s.state === 'soon'));
  assert.equal(progress(steps), 40); // account + email done out of 5 live steps
  const done = me({ mfaEnabled: true, onboarding: { ...me().onboarding, primaryGoal: 'FIND_JOB', targetOccupation: 'Data Analyst' } });
  assert.equal(progress(checklist(done)), 100);
});

test('names and greeting', () => {
  assert.equal(firstName(me()), null);
  assert.equal(initials(me()), 'A');
  const named = me({ profile: { displayName: 'Ada  Okafor', location: null } });
  assert.equal(firstName(named), 'Ada');
  assert.equal(initials(named), 'AO');
  assert.equal(greeting(new Date('2026-11-22T07:00:00Z')), 'Good morning'); // 08:00 in Lagos
  assert.equal(greeting(new Date('2026-11-22T19:00:00Z')), 'Good evening');
});

test('the dashboard opens only when name, goal and target role are all set', () => {
  assert.equal(profileComplete(me()), false);
  const full = me({ profile: { displayName: 'Ada Okafor', location: null }, onboarding: { ...me().onboarding, primaryGoal: 'FIND_JOB', targetOccupation: 'Data Analyst' } });
  assert.equal(profileComplete(full), true);
  assert.equal(profileComplete({ ...full, profile: { displayName: '  ', location: null } }), false);
  assert.equal(profileComplete({ ...full, onboarding: { ...full.onboarding, targetOccupation: null } }), false);
  assert.equal(profileComplete({ ...full, onboarding: { ...full.onboarding, primaryGoal: null } }), false);
});

test('the API decides whether the profile is complete when it says so', () => {
  const blank = me();
  assert.equal(profileComplete({ ...blank, profile: { ...blank.profile, complete: true } }), true);
  const full = me({ profile: { displayName: 'Ada Okafor', location: null, complete: false }, onboarding: { ...blank.onboarding, primaryGoal: 'FIND_JOB', targetOccupation: 'Data Analyst' } });
  assert.equal(profileComplete(full), false);
});

// --- Complete your profile: states, local governments and the form's rules ---
const { STATES, lgasFor, stateSlug, stateFromSlug } = require('../lib/nigeria.ts');
const { validateProfile, fullName, splitName, ageOn, emptyProfile, profileFromMe, profileBody } = require('../lib/profile.ts');

test('Nigeria has 37 states (with the FCT) and 774 local governments', () => {
  assert.equal(STATES.length, 37);
  assert.equal(STATES.reduce((n, s) => n + lgasFor(s).length, 0), 774);
  assert.ok(lgasFor('Lagos').includes('Ikeja'));
  assert.equal(stateFromSlug(stateSlug('Akwa Ibom')), 'Akwa Ibom');
  assert.equal(stateFromSlug('atlantis'), null);
  assert.deepEqual(lgasFor('Atlantis'), []);
});

test('names join as first, other names, surname and split back again', () => {
  assert.equal(fullName({ firstName: ' Ada ', otherNames: '', surname: 'Obi' }), 'Ada Obi');
  assert.equal(fullName({ firstName: 'Ada', otherNames: 'Ngozi', surname: 'Obi' }), 'Ada Ngozi Obi');
  assert.deepEqual(splitName('Ada Ngozi Obi'), { firstName: 'Ada', otherNames: 'Ngozi', surname: 'Obi' });
  assert.deepEqual(splitName(null), { firstName: '', otherNames: '', surname: '' });
});

test('the profile form needs every required answer and a local government inside the state of origin', () => {
  const today = new Date('2026-12-07T12:00:00Z');
  const good = { ...emptyProfile(), firstName: 'Ada', surname: 'Obi', dateOfBirth: '2000-05-01', gender: 'FEMALE', maritalStatus: 'SINGLE',
    stateOfOrigin: 'Anambra', lgaOfOrigin: 'Awka South', stateOfResidence: 'Lagos', primaryGoal: 'FIND_JOB', targetOccupation: 'Data Analyst' };
  assert.deepEqual(validateProfile(good, today), {});
  assert.deepEqual(Object.keys(validateProfile(emptyProfile(), today)).sort(),
    ['dateOfBirth', 'firstName', 'gender', 'lgaOfOrigin', 'maritalStatus', 'primaryGoal', 'stateOfOrigin', 'stateOfResidence', 'surname', 'targetOccupation']);
  assert.ok(validateProfile({ ...good, lgaOfOrigin: 'Ikeja' }, today, lgasFor('Anambra')).lgaOfOrigin);
  assert.deepEqual(validateProfile(good, today, lgasFor('Anambra')), {});
  assert.ok(validateProfile({ ...good, dateOfBirth: '2015-01-01' }, today).dateOfBirth);
  assert.ok(validateProfile({ ...good, dateOfBirth: '2000-02-30' }, today).dateOfBirth);
  assert.equal(ageOn('2000-12-08', today), 25);
  assert.equal(ageOn('2000-12-07', today), 26);
});

test('the profile form reads what the API holds and sends every answer back', () => {
  const saved = me({
    profile: { displayName: 'Ada Ngozi Obi', location: 'Lagos', firstName: 'Ada', otherNames: 'Ngozi', surname: 'Obi', dateOfBirth: '2000-05-01', gender: 'FEMALE',
      maritalStatus: 'SINGLE', stateOfOrigin: 'Anambra', lgaOfOrigin: 'Awka South', stateOfResidence: 'Lagos' },
    onboarding: { ...me().onboarding, primaryGoal: 'FIND_JOB', targetOccupation: 'Data Analyst' },
  });
  const values = profileFromMe(saved);
  assert.equal(values.dateOfBirth, '2000-05-01');
  assert.equal(values.lgaOfOrigin, 'Awka South');
  assert.deepEqual(profileBody({ ...values, firstName: ' Ada ', otherNames: '' }), {
    firstName: 'Ada', otherNames: '', surname: 'Obi', dateOfBirth: '2000-05-01', gender: 'FEMALE', maritalStatus: 'SINGLE',
    stateOfOrigin: 'Anambra', lgaOfOrigin: 'Awka South', stateOfResidence: 'Lagos', primaryGoal: 'FIND_JOB', targetOccupation: 'Data Analyst', onboardingStep: 'SKILLS',
  });
  // A name saved before the parts existed is split; nobody signed in gives an empty form.
  assert.equal(profileFromMe(me({ profile: { displayName: 'Ada Obi', location: null } })).surname, 'Obi');
  assert.deepEqual(profileFromMe(null), emptyProfile());
});
