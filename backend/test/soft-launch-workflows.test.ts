import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canChangeEnrollment, SEAT_STATUSES } from '../src/programs/enrollment.policy';
import { canReviewApplication } from '../src/opportunities/opportunities.dto';
import { isCurrentCredential, validateRplDecision } from '../src/passport/passport.policy';

test('a pending, waitlisted, withdrawn or cancelled course request reserves no seat', () => {
  assert.deepEqual(SEAT_STATUSES, ['ENROLLED', 'IN_PROGRESS', 'COMPLETED']);
  assert.equal(canChangeEnrollment('PENDING_APPROVAL', 'ENROLLED'), true);
  assert.equal(canChangeEnrollment('PENDING_APPROVAL', 'COMPLETED'), false);
  assert.equal(canChangeEnrollment('WAITLISTED', 'ENROLLED'), true);
  assert.equal(canChangeEnrollment('CANCELLED', 'ENROLLED'), false);
  assert.equal(canChangeEnrollment('ENROLLED', 'WITHDRAWN'), true);
});

test('creator decisions do not reopen a terminal application', () => {
  for (const status of ['WITHDRAWN', 'ACCEPTED', 'REJECTED']) {
    assert.equal(canReviewApplication(status, 'SHORTLISTED'), false);
  }
  assert.equal(canReviewApplication('SUBMITTED', 'ADDITIONAL_INFORMATION_REQUIRED'), true);
});

test('expired credentials are ineligible and requests for evidence and revocation need a reason', () => {
  assert.equal(isCurrentCredential('2028-01-01', '2028-01-01'), true);
  assert.equal(isCurrentCredential('2028-01-01', '2028-01-02'), false);
  assert.equal(isCurrentCredential('unknown', '2028-01-02'), false);
  assert.ok(validateRplDecision('REQUEST_EVIDENCE'));
  assert.ok(validateRplDecision('REVOKE'));
});
