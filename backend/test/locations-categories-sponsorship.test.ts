import assert from 'node:assert/strict';
import test from 'node:test';
import { INITIAL_CATEGORIES } from '../src/categories/categories.seed';
import {
  findNigerianState,
  listNigerianStates,
  validateNigerianStateAndLga,
} from '../src/locations/data/nigeria-states-lgas.data';
import { formatSponsorAttribution } from '../src/sponsorships/sponsorships.service';

test('Locations dataset provides all 37 Nigerian states/FCT and validates LGAs', () => {
  const all = listNigerianStates();
  assert.equal(all.total, 37);
  assert.equal(all.states.length, 37);

  const delta = findNigerianState('delta');
  assert.ok(delta);
  assert.equal(delta.name, 'Delta');
  assert.ok(delta.lgas.includes('Warri North'));

  const validated = validateNigerianStateAndLga('lagos', 'ikeja');
  assert.deepEqual(validated, { state: 'Lagos', lga: 'Ikeja' });

  const stateOnly = validateNigerianStateAndLga('Delta', undefined);
  assert.deepEqual(stateOnly, { state: 'Delta', lga: null });

  const missingState = validateNigerianStateAndLga(undefined, 'Ikeja');
  assert.match(missingState.error ?? '', /Select a Nigerian state/);

  const unknownState = validateNigerianStateAndLga('Atlantis', undefined);
  assert.match(unknownState.error ?? '', /Unknown Nigerian state/);

  const mismatch = validateNigerianStateAndLga('Delta', 'Ikeja');
  assert.match(mismatch.error ?? '', /does not belong to Delta State/);
});

test('Seeded categories cover Telecomms, Tech, and ICT with 12 distinct slugs', () => {
  assert.equal(INITIAL_CATEGORIES.length, 12);
  const sectors = new Set(INITIAL_CATEGORIES.map((c) => c.sector));
  assert.deepEqual(Array.from(sectors).sort(), ['ICT', 'TECH', 'TELECOMMS']);
  const slugs = new Set(INITIAL_CATEGORIES.map((c) => c.slug));
  assert.equal(slugs.size, 12);
});

test('Sponsor attribution shows sponsor name by default and hides it when sponsorVisibilityEnabled is false', () => {
  const visible = formatSponsorAttribution({
    id: 'sp-1',
    sponsorName: 'Legacy of Traditions',
    sponsorType: 'ORGANIZATION',
    sponsorVisibilityEnabled: true,
  });
  assert.equal(visible.visible, true);
  assert.equal(visible.sponsorName, 'Legacy of Traditions');

  const hidden = formatSponsorAttribution({
    id: 'sp-2',
    sponsorName: 'Chevron Nigeria',
    sponsorType: 'ORGANIZATION',
    sponsorVisibilityEnabled: false,
  });
  assert.equal(hidden.visible, false);
  assert.equal(hidden.sponsorName, 'Sponsored (Private)');
  assert.equal(hidden.sponsorType, 'PRIVATE');
});
