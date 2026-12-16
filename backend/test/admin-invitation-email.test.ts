import assert from 'node:assert/strict';
import { test } from 'node:test';
import { platformAdminInvitationEmail } from '../src/auth/admin-invitation-email';
import { BRAND_NAME } from '../src/brand';

test('admin invitation email includes the role, single-use setup link and plain-text fallback', () => {
  const link = 'https://example.test/platform-admin/setup#token=synthetic';
  const email = platformAdminInvitationEmail('Ada <example>', 'SUPER_ADMIN', link);
  assert.match(email.subject, /invitation to DBI Platform Admin/);
  assert.ok(email.textContent.includes(BRAND_NAME));
  assert.ok(email.htmlContent.includes(BRAND_NAME));
  assert.match(email.textContent, /Super Admin/);
  assert.match(email.textContent, /expires in one hour/);
  assert.ok(email.textContent.includes(link));
  assert.ok(email.htmlContent.includes('Ada &lt;example&gt;'));
  assert.ok(email.htmlContent.includes('href="' + link + '"'));
  assert.match(email.htmlContent, /Accept invitation/);
});
