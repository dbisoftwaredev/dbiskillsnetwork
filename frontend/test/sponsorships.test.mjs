import { createRequire } from 'node:module';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
require('ts-node').register({ skipProject: true, transpileOnly: true, compilerOptions: { module: 'commonjs', moduleResolution: 'node' } });

const { formatNgn, asSponsorshipList, filterSponsorships, SPONSORSHIP_STATUS_LABELS } = require('../lib/sponsorships.ts');
const { asOpportunityList, canApply, canWithdraw } = require('../lib/opportunities.ts');
const { asEntryList } = require('../lib/entries.ts');
const { withOrg } = require('../lib/partner.ts');
const { canPledgeForOrganization } = require('../lib/rules.ts');

test('NGN amounts are labelled and grouped', () => {
  assert.equal(formatNgn(250000), 'NGN 250,000');
  assert.equal(formatNgn(1500000), 'NGN 1,500,000');
});

test('sponsorship lists accept a bare array or an items wrapper', () => {
  assert.equal(asSponsorshipList([{ id: '1' }]).length, 1);
  assert.equal(asSponsorshipList({ items: [{ id: '1' }, { id: '2' }] }).length, 2);
  assert.equal(asSponsorshipList(null).length, 0);
});

test('withOrg keeps the selected organization on hash targets', () => {
  assert.equal(withOrg('/organization', 'org-1'), '/organization?org=org-1');
  assert.equal(withOrg('/organization#profile', 'org-2'), '/organization?org=org-2#profile');
  assert.equal(withOrg('/organization/sponsorships/new', undefined), '/organization/sponsorships/new');
});

test('sponsorship list filters default to the selected organization', () => {
  const items = [
    { id: 'p', organizationId: null },
    { id: 'n', organizationId: 'org-north' },
    { id: 's', organizationId: 'org-south' },
  ];
  assert.deepEqual(filterSponsorships(items, undefined, 'org-north').map((item) => item.id), ['n']);
  assert.deepEqual(filterSponsorships(items, 'all', 'org-north').map((item) => item.id), ['p', 'n', 's']);
  assert.deepEqual(filterSponsorships(items, 'personal').map((item) => item.id), ['p']);
});

test('private profile entries unwrap an array or an items wrapper', () => {
  assert.equal(asEntryList([{ id: '1' }]).length, 1);
  assert.equal(asEntryList({ items: [{ id: '1' }, { id: '2' }] }).length, 2);
});

test('opportunity lists unwrap items and gate apply or withdraw', () => {
  assert.equal(asOpportunityList({ items: [{ id: '1' }] }).length, 1);
  assert.equal(canApply({ allowReapplication: false }, undefined), true);
  assert.equal(canApply({ allowReapplication: false }, { status: 'SUBMITTED' }), false);
  assert.equal(canApply({ allowReapplication: true }, { status: 'WITHDRAWN' }), true);
  assert.equal(canWithdraw('SUBMITTED'), true);
  assert.equal(canWithdraw('ACCEPTED'), false);
});

test('only owners and admins may pledge for an organization', () => {
  assert.equal(canPledgeForOrganization('OWNER'), true);
  assert.equal(canPledgeForOrganization('ADMIN'), true);
  assert.equal(canPledgeForOrganization('RECRUITER'), false);
  assert.equal(canPledgeForOrganization('REVIEWER'), false);
  assert.equal(SPONSORSHIP_STATUS_LABELS.PLEDGED, 'Pledged');
});
