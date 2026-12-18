import { expect, test } from '@playwright/test';

const accessToken = 'test.' + Buffer.from(JSON.stringify({ exp: 4_000_000_000 })).toString('base64url') + '.test';
const operator = {
  id: 'admin-operator', email: 'operator@example.test', role: 'SUPER_ADMIN',
  firstName: 'Test', lastName: 'Operator', isActive: true,
};

test('admin completes MFA and requests password recovery', async ({ page }) => {
  test.setTimeout(60_000);
  await page.route('**/api/v1/admin/overview', (route) => route.fulfill({ json: {} }));
  await page.route('**/api/v1/admin/auth/**', async (route) => {
    const operation = new URL(route.request().url()).pathname.split('/auth/')[1];
    if (operation === 'signin') return route.fulfill({ json: { challengeToken: 'test-challenge' } });
    if (operation === 'mfa/challenge') {
      expect(route.request().postDataJSON()).toEqual({ challengeToken: 'test-challenge', code: '123456' });
      return route.fulfill({ json: { accessToken } });
    }
    if (operation === 'refresh') return route.fulfill({ json: { accessToken } });
    if (operation === 'me') return route.fulfill({ json: operator });
    if (operation === 'signout') return route.fulfill({ status: 204 });
    expect(operation).toBe('password-reset/request');
    expect(route.request().postDataJSON()).toEqual({ email: operator.email });
    return route.fulfill({ status: 202, json: {} });
  });

  await page.goto('/platform-admin/login');
  await page.getByLabel('Email', { exact: true }).fill(operator.email);
  await page.getByLabel('Password', { exact: true }).fill('a-test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Email verification code').fill('123456');
  await expect(page.getByText('Signed in as Test Operator.')).toBeVisible({ timeout: 15_000 });
  await Promise.all([
    page.waitForURL('**/platform-admin/login'),
    page.getByRole('button', { name: 'Sign out' }).click(),
  ]);
  await expect(async () => {
    const forgot = page.getByRole('button', { name: 'Forgot password' });
    if (await forgot.isVisible()) await forgot.click();
    await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await page.getByLabel('Email', { exact: true }).fill(operator.email);
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toHaveText('If an eligible account exists, a reset link will be sent.');
});

test('super admin invites an operator and sends a public user reset', async ({ page, isMobile }) => {
  const user = { id: 'public-user', email: 'talent@example.test', accountType: 'TALENT', createdAt: '2026-12-09T12:00:00Z', suspendedAt: null as string | null };
  await page.route('**/api/v1/admin/**', async (route) => {
    const url = new URL(route.request().url());
    const operation = url.pathname.split('/admin/')[1];
    if (operation === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    expect(route.request().headers().authorization).toBe('Bearer ' + accessToken);
    if (operation === 'auth/me') return route.fulfill({ json: operator });
    if (operation === 'overview') return route.fulfill({ json: {} });
    if (operation === 'admins' && route.request().method() === 'GET') return route.fulfill({ json: [operator] });
    if (operation === 'admins') {
      const input = route.request().postDataJSON();
      expect(input).toEqual({ firstName: 'New', lastName: 'Admin', email: 'admin@example.test', role: 'DBI_ADMIN' });
      return route.fulfill({ status: 201, json: { ...input, id: 'admin-invite', isActive: false } });
    }
    if (operation === 'users/directory') {
      const q = url.searchParams.get('q');
      if (q) expect(q).toBe(user.email);
      return route.fulfill({ json: { items: q ? [user] : [], hasMore: false } });
    }
    if (operation === 'users/public-user') return route.fulfill({ json: user });
    if (operation === 'users/public-user/status') {
      expect(route.request().method()).toBe('PATCH');
      const input = route.request().postDataJSON();
      expect(input).toEqual({ suspended: !user.suspendedAt, reason: 'Support case' });
      user.suspendedAt = input.suspended ? '2026-12-09T12:00:00Z' : null;
      return route.fulfill({ json: { suspendedAt: user.suspendedAt } });
    }
    expect(operation).toBe('users/public-user/password-reset');
    return route.fulfill({ status: 202 });
  });

  await page.goto('/platform-admin/admins');
  await page.getByLabel('First name').fill('New');
  await page.getByLabel('Last name').fill('Admin');
  await page.getByLabel('Email', { exact: true }).fill('admin@example.test');
  await page.getByRole('button', { name: 'Send invitation' }).click();
  await expect(page.getByText('Invitation sent.')).toBeVisible();
  const openNavigation = page.getByRole('button', { name: 'Open navigation' });
  if (await openNavigation.isVisible()) await openNavigation.click();
  await page.getByRole('link', { name: 'Users', exact: true }).click();
  await page.getByLabel('Name or email').fill(user.email);
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await page.getByRole('link', { name: user.email }).click();
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText('Password reset requested for ' + user.email + '.')).toBeVisible();
  for (const action of ['Suspend', 'Restore']) {
    await page.getByRole('button', { name: action + ' account' }).click();
    await page.getByLabel('Reason').fill('Support case');
    await page.getByRole('button', { name: 'Confirm ' + action.toLowerCase() }).click();
  }
  await expect(page.getByText('Account restored.')).toBeVisible();
});

test('super admin reviews signup numbers for a selected period', async ({ page }) => {
  await page.route('**/api/v1/admin/**', (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.split('/admin/')[1];
    if (endpoint === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    if (endpoint === 'auth/me') return route.fulfill({ json: operator });
    if (endpoint === 'overview') return route.fulfill({ json: {} });
    expect(endpoint).toBe('user-stats');
    const from = url.searchParams.get('from') ?? '2026-11-10';
    const through = url.searchParams.get('through') ?? '2026-12-09';
    return route.fulfill({ json: {
      total: 5, talent: 4, organizationRepresentatives: 1, verified: 4,
      pendingVerification: 1, suspended: 1, registrations: 2, from, through,
      daily: [{ date: through, count: 2 }],
    } });
  });

  await page.goto('/platform-admin');
  await expect(page.getByRole('heading', { name: 'User statistics' })).toBeVisible();
  await page.getByLabel('Registration start date').fill('2026-12-01');
  await page.getByLabel('Registration end date').fill('2026-12-03');
  await page.getByRole('button', { name: 'Update registration period' }).click();
  await expect(page.getByText('2 from 2026-12-01 through 2026-12-03 (Lagos time)')).toBeVisible();
  await page.getByText('Daily registrations').click();
  await expect(page.getByRole('rowheader', { name: '2026-12-03' })).toBeVisible();
});

test('admin redeems a reset link and returns to sign-in', async ({ page }) => {
  const token = 'a'.repeat(43);
  await page.route('**/api/v1/admin/auth/password-reset/confirm', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ token, password: 'new-test-password' });
    return route.fulfill({ status: 204 });
  });
  await page.goto('/platform-admin/reset-password#token=' + token);
  await page.getByLabel('New password', { exact: true }).fill('new-test-password');
  await page.getByLabel('Confirm password').fill('new-test-password');
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: 'Admin sign-in' })).toBeVisible();
});

test('super admin changes another admin role and active status', async ({ page }) => {
  let account = {
    ...operator, id: 'admin-managed', email: 'managed@example.test',
    firstName: 'Managed', role: 'DBI_ADMIN',
  };
  await page.route('**/api/v1/admin/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname.split('/admin/')[1];
    if (endpoint === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    if (endpoint === 'overview') return route.fulfill({ json: {} });
    if (endpoint === 'auth/me') return route.fulfill({ json: operator });
    if (endpoint === 'overview') return route.fulfill({ json: {} });
    if (endpoint === 'admins') return route.fulfill({ json: [account] });
    expect(endpoint).toBe('admins/admin-managed');
    expect(route.request().method()).toBe('PATCH');
    account = { ...account, ...route.request().postDataJSON() };
    return route.fulfill({ json: account });
  });

  await page.goto('/platform-admin/admins');
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Change role for managed@example.test' }).click();
  await expect(page.getByRole('row', { name: /managed@example.test/ })).toContainText('Super admin');
  await expect(page.getByRole('row', { name: /managed@example.test/ }).getByText('Active', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Deactivate managed@example.test' }).click();
  await expect(page.getByRole('row', { name: /managed@example.test/ }).getByText('Inactive', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Reactivate managed@example.test' }).click();
  await expect(page.getByRole('row', { name: /managed@example.test/ })).toContainText('Super admin');
  await expect(page.getByRole('row', { name: /managed@example.test/ }).getByText('Active', { exact: true })).toBeVisible();
});

test('admin reviews the selected organization submission', async ({ page }) => {
  let decided = false;
  const submission = {
    submissionId: 'submission-one', organizationId: 'organization-one', organizationName: 'DBI Pilot Partner',
    cacRegistrationNumber: 'RC123456', documentName: 'cac-certificate.pdf', submittedAt: '2026-12-01',
  };
  await page.route('**/api/v1/admin/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname.split('/admin/')[1];
    if (endpoint === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    if (endpoint === 'overview') return route.fulfill({ json: {} });
    if (endpoint === 'auth/me') return route.fulfill({ json: { ...operator, role: 'DBI_ADMIN' } });
    if (endpoint === 'overview') return route.fulfill({ json: {} });
    if (endpoint === 'organizations/verifications') return route.fulfill({ json: decided ? [] : [submission] });
    expect(endpoint).toBe('organizations/organization-one/verification/decide');
    expect(route.request().method()).toBe('PATCH');
    expect(route.request().postDataJSON()).toEqual({ decision: 'REJECT', reason: 'Certificate does not match.', submissionId: submission.submissionId });
    decided = true;
    return route.fulfill({ json: { verificationStatus: 'REJECTED' } });
  });
  await page.goto('/platform-admin/verifications');
  await page.getByRole('button', { name: 'Review DBI Pilot Partner' }).click();
  await page.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Enter a reason before rejecting.');
  await page.getByLabel('Decision notes').fill('Certificate does not match.');
  await page.getByRole('button', { name: 'Reject' }).click();
  await expect(page.getByText('No pending submissions.')).toBeVisible();
  await expect(page.getByText('Decision saved.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Audit log' })).toHaveCount(0);
});

test('review queue moves between bounded result pages', async ({ page }) => {
  const submissions = Array.from({ length: 27 }, (_, index) => ({
    submissionId: 'submission-' + index, organizationId: 'organization-' + index,
    organizationName: 'Review record ' + (index + 1), submittedAt: '2026-12-01',
  }));
  await page.route('**/api/v1/admin/**', async (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.split('/admin/')[1];
    if (endpoint === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    if (endpoint === 'overview') return route.fulfill({ json: {} });
    if (endpoint === 'auth/me') return route.fulfill({ json: operator });
    if (endpoint === 'overview') return route.fulfill({ json: {} });
    expect(endpoint).toBe('organizations/verifications');
    const offset = Number(url.searchParams.get('offset'));
    expect(url.searchParams.get('limit')).toBe('26');
    return route.fulfill({ json: submissions.slice(offset, offset + 26) });
  });

  await page.goto('/platform-admin/verifications');
  await expect(page.getByRole('button', { name: 'Review Review record 25', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review Review record 26', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('button', { name: 'Review Review record 26', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.getByRole('button', { name: 'Review Review record 1', exact: true })).toBeVisible();
});

test('frontend proxy forwards the admin refresh cookie on sign-out', async ({ context, request }) => {
  const path = '/api/v1/admin/auth/signout';
  const headers = { Origin: 'http://localhost:3000' };
  const withoutCookie = await request.post(path, { headers });
  expect(withoutCookie.status()).toBe(204);

  await context.addCookies([{
    name: 'dbi_admin_refresh', value: 'invalid-test-cookie',
    domain: 'localhost', path: '/api/v1/admin/auth',
  }]);
  const withCookie = await context.request.post(path, { headers });
  expect(withCookie.status()).toBe(401);
});

test('super admin can resend and delete expired invitations', async ({ page }) => {
  const invitee = {
    id: 'invitee', email: 'invitee@example.test', firstName: 'Test', lastName: 'Invitee',
    role: 'DBI_ADMIN', isActive: false, invitationPending: true, invitationExpired: true,
  };
  let state: 'expired' | 'pending' | 'deleted' = 'expired';
  await page.route('**/api/v1/admin/**', async (route) => {
    const path = new URL(route.request().url()).pathname.split('/admin/')[1];
    if (path === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    if (path === 'auth/me') return route.fulfill({ json: operator });
    if (path === 'overview') return route.fulfill({ json: {} });
    if (path === 'admins') return route.fulfill({
      json: state === 'deleted' ? [] : [{ ...invitee, invitationExpired: state === 'expired' }],
    });
    if (path === 'admins/invitee/invitation/resend') {
      expect(route.request().method()).toBe('POST');
      state = 'pending';
      return route.fulfill({ status: 204 });
    }
    expect(path).toBe('admins/invitee/invitation');
    expect(route.request().method()).toBe('DELETE');
    state = 'deleted';
    return route.fulfill({ status: 204 });
  });
  await page.goto('/platform-admin/admins');
  await expect(page.getByText('Invitation expired')).toBeVisible();
  await page.getByRole('button', { name: 'Resend invitation' }).click();
  await expect(page.getByText('Invitation pending')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete invitation' })).toHaveCount(0);
  state = 'expired';
  await page.reload();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete invitation' }).click();
  await expect(page.getByText('Invitation deleted.')).toBeVisible();
  await expect(page.getByText(invitee.email)).toHaveCount(0);
});

test('admin reviews a course request, reserves a seat and exports accepted participants', async ({ page }) => {
  let status = 'PENDING_APPROVAL';
  await page.route('**/api/v1/admin/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split('/admin/')[1];
    if (path === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    expect(request.headers().authorization).toBe('Bearer ' + accessToken);
    if (path === 'auth/me') return route.fulfill({ json: operator });
    if (path === 'overview') return route.fulfill({ json: {} });
    if (path === 'categories') return route.fulfill({ json: [] });
    if (path === 'programs') return route.fulfill({ json: [{
      id: 'p1', title: 'Fibre course', cohorts: [{ id: 'c1', title: 'Cohort one', startDate: '2027-01-01', status: 'UPCOMING' }],
    }] });
    if (path === 'programs/enrollment-requests') return route.fulfill({ json: [{
      id: 'r1', status, cohort: 'Cohort one', email: 'trainee@example.test', capacity: 1,
    }] });
    if (path === 'programs/enrollment-requests/r1') {
      expect(request.method()).toBe('PATCH');
      expect(request.postDataJSON()).toEqual({ status: 'ENROLLED', attendanceInstructions: 'Arrive at 9am' });
      status = 'ENROLLED';
      return route.fulfill({ json: { status } });
    }
    if (path === 'programs/cohorts/c1/seats') return route.fulfill({ json: { capacity: 1, available: 0 } });
    expect(path).toBe('programs/enrollment-requests/export/c1');
    expect(new URL(request.url()).searchParams.get('approvedOnly')).toBe('true');
    return route.fulfill({ headers: { 'content-type': 'text/csv', 'content-disposition': 'attachment; filename="participants.csv"' },
      body: 'Name,Status\nTest trainee,ENROLLED' });
  });
  await page.goto('/platform-admin/programs');
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await page.getByLabel('Decision').selectOption('ENROLLED');
  await page.getByLabel('Attendance instructions').fill('Arrive at 9am');
  await page.getByRole('button', { name: 'Save decision' }).click();
  await expect(page.getByText('Approved / Seat reserved')).toBeVisible();
  await page.getByLabel('Filter enrollment requests by cohort').selectOption('c1');
  await page.getByLabel('Export approved participants only').check();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  expect((await download).suggestedFilename()).toBe('participants.csv');
});

test('admin confirms a sponsorship payment and sees the issued receipt', async ({ page }) => {
  const id = '8a685ad9-998b-412f-89db-3b7a480e62cc';
  const invoiceNumber = 'DBI-INV-2026-TEST';
  const receiptNumber = 'DBI-RCT-2026-TEST';
  let confirmed = false;
  await page.route('**/api/v1/admin/**', async (route) => {
    const operation = new URL(route.request().url()).pathname.split('/admin/')[1];
    if (operation === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    if (operation === 'auth/me') return route.fulfill({ json: operator });
    if (operation === 'overview') return route.fulfill({ json: {} });
    if (operation === 'programs') return route.fulfill({ json: [] });
    if (operation === 'sponsorships/' + id + '/candidates') return route.fulfill({ json: { candidates: [] } });
    if (operation === 'sponsorships/' + id + '/confirm-payment') {
      expect(route.request().method()).toBe('PATCH');
      expect(route.request().postDataJSON()).toEqual({ paymentReference: 'BANK-REF-123' });
      confirmed = true;
      return route.fulfill({ json: { receiptNumber } });
    }
    expect(operation).toBe('sponsorships/' + id);
    return route.fulfill({ json: {
      id, sponsorName: 'Test Partner', amountNgn: 25000, status: confirmed ? 'ACTIVE' : 'PLEDGED',
      isShowcase: false, sponsorVisibilityEnabled: true, invoiceNumber, receiptNumber: confirmed ? receiptNumber : null,
      paymentReference: confirmed ? 'BANK-REF-123' : null, programs: [],
      metrics: { enrolledCount: null, completedCount: null },
    } });
  });

  await page.goto('/platform-admin/sponsorships/' + id);
  await expect(page.getByText(invoiceNumber)).toBeVisible();
  await page.getByLabel('Payment reference').fill('BANK-REF-123');
  await page.getByRole('button', { name: 'Confirm payment', exact: true }).click();
  await expect(page.getByText(receiptNumber)).toBeVisible();
  await expect(page.getByText('BANK-REF-123')).toBeVisible();
});

test('admin signs in directly when email OTP is disabled', async ({ page }) => {
  await page.route('**/api/v1/admin/overview', (route) => route.fulfill({ json: { signedUpTalents: 42, activePrograms: 5, pledgedSponsorships: 3 } }));
  await page.route('**/api/v1/admin/auth/**', (route) => {
    const operation = new URL(route.request().url()).pathname.split('/auth/')[1];
    if (operation === 'signin' || operation === 'refresh') return route.fulfill({ json: { accessToken } });
    expect(operation).toBe('me');
    return route.fulfill({ json: operator });
  });
  await page.goto('/platform-admin/login');
  await page.getByLabel('Email', { exact: true }).fill(operator.email);
  await page.getByLabel('Password', { exact: true }).fill('a-test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Signed in as Test Operator.')).toBeVisible({ timeout: 15_000 });
  const kpis = page.locator('.pa-kpi-grid .pa-kpi-card');
  await expect(kpis.nth(0)).toContainText('Signed-up talents');
  await expect(kpis.nth(0)).toContainText('42');
  await expect(kpis.nth(1)).toContainText('Active courses');
  await expect(kpis.nth(1)).toContainText('5');
  await expect(kpis.nth(2)).toContainText('Pledged sponsorships');
  await expect(kpis.nth(2)).toContainText('3');
});

test('super admin sets a user password and another admin password directly', async ({ page }) => {
  const managedAdmin = {
    ...operator, id: 'admin-managed', email: 'managed@example.test',
    firstName: 'Managed', role: 'DBI_ADMIN',
  };
  const user = {
    id: 'public-user', email: 'talent@example.test', displayName: 'Test Talent',
    accountType: 'TALENT', createdAt: '2026-12-01T00:00:00.000Z', emailVerifiedAt: '2026-12-01T00:00:00.000Z', suspendedAt: null,
  };
  const calls: Array<{ endpoint: string; body: unknown }> = [];

  await page.route('**/api/v1/admin/**', async (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.split('/admin/')[1];
    if (endpoint === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    if (endpoint === 'auth/me') return route.fulfill({ json: operator });
    if (endpoint === 'overview') return route.fulfill({ json: {} });
    if (endpoint === 'admins') return route.fulfill({ json: [operator, managedAdmin] });
    if (endpoint === 'users/public-user') return route.fulfill({ json: user });
    calls.push({ endpoint, body: route.request().postDataJSON() });
    return route.fulfill({ status: 204 });
  });

  await page.goto('/platform-admin/admins');
  await expect(page.getByRole('button', { name: 'Set password for ' + operator.email })).toHaveCount(0);
  await page.getByRole('button', { name: 'Set password for ' + managedAdmin.email }).click();
  const adminForm = page.getByRole('form', { name: 'Set password for ' + managedAdmin.email });
  await adminForm.getByLabel('New password', { exact: true }).fill('AdminPass1234!');
  await adminForm.getByLabel('Confirm password').fill('MismatchPass12!');
  await adminForm.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('Passwords do not match.')).toBeVisible();
  await adminForm.getByLabel('Confirm password').fill('AdminPass1234!');
  await adminForm.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('Password updated for ' + managedAdmin.email + '. Existing sessions have been revoked.')).toBeVisible();

  await page.goto('/platform-admin/users/public-user');
  await page.getByRole('button', { name: 'Set password', exact: true }).click();
  const userForm = page.getByRole('form', { name: 'Set password for ' + user.email });
  await userForm.getByLabel('New password', { exact: true }).fill('TalentPass1234!');
  await userForm.getByLabel('Confirm password').fill('TalentPass1234!');
  await userForm.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('Password updated for ' + user.email + '. Existing sessions have been revoked.')).toBeVisible();

  expect(calls).toEqual([
    { endpoint: 'admins/admin-managed/password', body: { password: 'AdminPass1234!' } },
    { endpoint: 'users/public-user/password', body: { password: 'TalentPass1234!' } },
  ]);
});

test('super admin edits a user email directly without email verification', async ({ page }) => {
  let user = {
    id: 'public-user', email: 'typo@gmial.test', displayName: 'Test Talent',
    accountType: 'TALENT', createdAt: '2026-12-01T00:00:00.000Z', emailVerifiedAt: null as string | null, suspendedAt: null,
  };

  await page.route('**/api/v1/admin/**', async (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.split('/admin/')[1];
    if (endpoint === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    if (endpoint === 'auth/me') return route.fulfill({ json: operator });
    if (endpoint === 'overview') return route.fulfill({ json: {} });
    if (endpoint === 'users/public-user' && route.request().method() === 'GET') return route.fulfill({ json: user });
    expect(endpoint).toBe('users/public-user/email');
    expect(route.request().method()).toBe('PATCH');
    const body = route.request().postDataJSON() as { email: string };
    if (body.email === 'taken@example.test') {
      return route.fulfill({ status: 409, json: { message: 'An account with this email already exists' } });
    }
    user = { ...user, email: body.email, emailVerifiedAt: '2026-12-18T00:00:00.000Z' };
    return route.fulfill({ json: { id: user.id, email: user.email, emailVerifiedAt: user.emailVerifiedAt } });
  });

  await page.goto('/platform-admin/users/public-user');
  await page.getByRole('button', { name: 'Edit email', exact: true }).click();
  const emailForm = page.getByRole('form', { name: 'Edit email for typo@gmial.test' });
  await emailForm.getByLabel('Email', { exact: true }).fill('taken@example.test');
  await emailForm.getByRole('button', { name: 'Save email' }).click();
  await expect(page.getByText('An account with this email already exists')).toBeVisible();

  await emailForm.getByLabel('Email', { exact: true }).fill('fixed@gmail.test');
  await emailForm.getByRole('button', { name: 'Save email' }).click();
  await expect(page.getByText('Email updated to fixed@gmail.test. Existing sessions have been revoked.')).toBeVisible();
  await expect(page.locator('dd', { hasText: 'fixed@gmail.test' })).toBeVisible();
});

test('admin opens a course details view with photo, details card, and cohorts', async ({ page }) => {
  const course = {
    id: 'course-1',
    slug: 'fiber-optics-101',
    title: 'Fiber Optics Field Engineering',
    description: 'Hands-on splicing, OTDR testing, and last-mile deployment.',
    level: 'INTERMEDIATE',
    imageUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    isActive: true,
    categories: [{ id: 'cat-1', name: 'Telecoms' }],
    cohorts: [
      {
        id: 'cohort-1',
        title: 'Lagos Cohort A',
        startDate: '2026-12-20',
        endDate: '2027-01-20',
        state: 'Lagos',
        lga: 'Ikeja',
        status: 'ACTIVE',
        capacity: 40,
        eligibility: 'Open to NYSC and graduates',
      },
    ],
  };

  await page.route('**/api/v1/admin/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname.split('/admin/')[1];
    if (endpoint === 'auth/refresh') return route.fulfill({ json: { accessToken } });
    if (endpoint === 'auth/me') return route.fulfill({ json: operator });
    if (endpoint === 'overview') return route.fulfill({ json: {} });
    if (endpoint === 'programs') return route.fulfill({ json: [course] });
    if (endpoint === 'categories') return route.fulfill({ json: course.categories });
    return route.fulfill({ json: [] });
  });

  await page.goto('/platform-admin/courses');
  await page.getByRole('link', { name: 'View details' }).click();
  await expect(page).toHaveURL(/\/platform-admin\/courses\/course-1$/);
  await expect(page.getByRole('heading', { name: course.title })).toBeVisible();
  await expect(page.locator('img.pa-course-cover')).toHaveAttribute('src', course.imageUrl);
  await expect(page.getByText(course.description)).toBeVisible();
  await expect(page.locator('.pa-dl-row', { hasText: 'Code / Slug' })).toContainText('fiber-optics-101');
  await expect(page.locator('table.pa-table')).toContainText('Lagos Cohort A');
  await expect(page.locator('table.pa-table')).toContainText('Ikeja, Lagos');
});
