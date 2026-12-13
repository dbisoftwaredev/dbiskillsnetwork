import { test, expect, type Page } from '@playwright/test';

// The local demo under `next dev`: no backend, yet the browser still calls the real /api/v1 paths.

const reply = (page: Page, method: string, path: string) =>
  page.waitForResponse((response) => new URL(response.url()).pathname === `/api/v1${path}` && response.request().method() === method);
const open = async (page: Page, url: string) => { await page.goto(url); await page.waitForLoadState('networkidle'); };
const address = (prefix: string) => `${prefix}.${Date.now().toString(36)}@example.com`;

test('any email and password signs in, and the profile is saved and read back', async ({ page }) => {
  test.setTimeout(120_000); // next dev compiles each page on first visit
  await open(page, '/auth/login');
  await page.getByLabel('Email').fill(address('demo'));
  await page.getByLabel('Password', { exact: true }).fill('anything-at-all');
  const [signedIn] = await Promise.all([reply(page, 'POST', '/auth/signin'), page.getByRole('button', { name: 'Sign in' }).click()]);
  expect(signedIn.status()).toBe(200);
  await page.waitForURL('**/onboarding/talent');
  await page.waitForLoadState('networkidle');

  await page.getByLabel('First name').fill('Ada');
  await page.getByLabel('Surname').fill('Obi');
  await page.getByLabel('Date of birth').fill('2000-05-01');
  await page.getByRole('radio', { name: 'Female' }).check({ force: true });
  await page.getByLabel('Marital status').selectOption('SINGLE');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('State of origin').locator('option')).toHaveCount(38); // 37 states and the prompt
  await page.getByLabel('State of origin').selectOption('Anambra');
  await page.getByLabel('Local government of origin').selectOption('Awka South');
  await page.getByLabel('State of residence').selectOption('Lagos');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: /Find a job/ }).check({ force: true });
  await page.getByLabel('Role you’re aiming for').fill('Data Analyst');
  const [saved] = await Promise.all([reply(page, 'PATCH', '/users/me'), page.getByRole('button', { name: 'Open my dashboard' }).click()]);
  expect(saved.status()).toBe(200);
  await page.waitForURL((url) => url.pathname === '/talent');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Ada');
  const me = await page.evaluate(() => fetch('/api/v1/users/me').then((r) => r.json()));
  expect(me.profile).toMatchObject({ displayName: 'Ada Obi', dateOfBirth: '2000-05-01', lgaOfOrigin: 'Awka South', complete: true });

  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForURL('**/auth/login?notice=signed-out');
});

test('sign-up skips email confirmation; an organization account creates a workspace and invites', async ({ page }) => {
  test.setTimeout(120_000);
  await open(page, '/auth/signup');
  await page.getByLabel('Email').fill(address('demo-org'));
  await page.getByLabel('Password', { exact: true }).fill('a-long-demo-password');
  await page.getByLabel(/I accept the/).check({ force: true });
  await page.getByLabel(/I’ve read the/).check({ force: true });
  const [created] = await Promise.all([reply(page, 'POST', '/auth/signup'), page.getByRole('button', { name: 'Create account' }).click()]);
  expect(created.status()).toBe(201);
  await page.waitForURL('**/auth/choose-account');
  await page.waitForLoadState('networkidle');

  await page.getByRole('radio', { name: /Partner \(Individual Sponsor or Organization\)/ }).check({ force: true });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL((url) => url.pathname === '/organization');
  await page.getByRole('link', { name: 'Add Organization Details' }).click();
  await page.waitForURL('**/onboarding/organization');
  await page.waitForLoadState('networkidle');

  await page.getByLabel('Organization name').fill('Fibrelink Ltd');
  const [org] = await Promise.all([reply(page, 'POST', '/organizations'), page.getByRole('button', { name: 'Create workspace' }).click()]);
  expect(org.status()).toBe(201);
  await page.waitForURL(/\/organization\?org=.+&created=1/);
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Email address').fill('colleague@example.com');
  const [invited] = await Promise.all([page.waitForResponse((r) => r.url().endsWith('/members/invite')), page.getByRole('button', { name: 'Send invitation' }).click()]);
  expect(invited.status()).toBe(201);
  await expect(page.getByText('Invitation sent to colleague@example.com. It expires in 7 days.')).toBeVisible();
});
