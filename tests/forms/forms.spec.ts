import { readFile } from 'node:fs/promises';
import jsQR from 'jsqr';
import { test as base, expect, type Page, type Request } from '@playwright/test';

// Every form in the frontend, driven in a browser against the production build and the mock API.
// Each flow checks what the person sees and what the browser sent: the real /api/v1 endpoint, a JSON
// body and the true status code (AGENTS.md section 5.4), never a Server Action.

const PASSWORD = 'correct-horse-battery';
const MOCK = 'http://127.0.0.1:3001';

const test = base.extend<{ transport: void }>({
  transport: [async ({ page }, use) => {
    const requests: Request[] = [];
    page.on('request', (request) => requests.push(request));
    await use();
    for (const request of requests) {
      const headers = request.headers();
      const where = `${request.method()} ${request.url()}`;
      expect(headers['next-action'], `${where} is a Server Action`).toBeUndefined();
      expect(headers['content-type'] ?? '', `${where} is multipart`).not.toContain('multipart/form-data');
      if (new URL(request.url()).pathname.startsWith('/api/v1/') && request.postData()) expect(headers['content-type'], where).toBe('application/json');
    }
  }, { auto: true }],
});

let serial = 0;
const address = (prefix: string) => `${prefix}.${Date.now().toString(36)}${process.pid}${serial++}@example.com`;

/** Opens a page and waits until its JavaScript has taken over the forms. */
async function open(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}

/** The response to one API call made by the page. */
const reply = (page: Page, method: string, path: string) =>
  page.waitForResponse((response) => new URL(response.url()).pathname === `/api/v1${path}` && response.request().method() === method);

async function fillSignIn(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
}

async function signIn(page: Page, email: string, next = '') {
  await open(page, `/auth/login${next ? `?next=${encodeURIComponent(next)}` : ''}`);
  await fillSignIn(page, email);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/auth/login'));
  await page.waitForLoadState('networkidle');
}

test.describe('sign up and confirm email', () => {
  test('missing answers are caught in the browser without calling the API', async ({ page }) => {
    await open(page, '/auth/signup');
    let called = false;
    page.on('request', (request) => { if (request.url().includes('/api/v1/auth/signup')) called = true; });
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText('Enter your email address.')).toBeVisible();
    await expect(page.getByText('Use at least 12 characters.')).toBeVisible();
    await expect(page.getByText('You need to accept the Terms of Use to continue.')).toBeVisible();
    await expect(page.getByText('You need to acknowledge the Privacy Notice to continue.')).toBeVisible();
    expect(called).toBe(false);
  });

  test('an email already in use shows the 409 against the email field', async ({ page }) => {
    const email = address('taken');
    await open(page, '/auth/signup');
    await fillSignIn(page, email);
    await page.getByLabel(/I accept the/).check({ force: true });
    await page.getByLabel(/I’ve read the/).check({ force: true });
    const [response] = await Promise.all([reply(page, 'POST', '/auth/signup'), page.getByRole('button', { name: 'Create account' }).click()]);
    expect(response.status()).toBe(409);
    await expect(page.getByText('An account already uses this email. Sign in instead.')).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await expect(page.getByRole('button', { name: 'Create account' })).toBeEnabled();
  });

  test('a new account is accepted (202) and told to check email', async ({ page }) => {
    const email = address('new');
    await open(page, '/auth/signup');
    await fillSignIn(page, email);
    await page.getByLabel(/I accept the/).check({ force: true });
    await page.getByLabel(/I’ve read the/).check({ force: true });
    await page.getByLabel(/Send me occasional news/).check({ force: true });
    const [response] = await Promise.all([reply(page, 'POST', '/auth/signup'), page.getByRole('button', { name: 'Create account' }).click()]);
    expect(response.status()).toBe(202);
    expect(response.request().postDataJSON()).toEqual({ email, password: PASSWORD, termsAccepted: true, privacyAccepted: true, marketingOptIn: true });
    await expect(page.getByText('Check your email')).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
  });

  test('a used confirmation link says so; a good one leads to choosing an individual account', async ({ page }) => {
    await open(page, '/auth/verify-email?token=stale');
    const [bad] = await Promise.all([reply(page, 'POST', '/auth/verify-email'), page.getByRole('button', { name: 'Confirm my email' }).click()]);
    expect(bad.status()).toBe(401);
    await expect(page.getByText('This link has expired or was already used.')).toBeVisible();

    const email = address('person');
    await open(page, `/auth/verify-email?token=${encodeURIComponent(`verify:${email}`)}`);
    const [good] = await Promise.all([reply(page, 'POST', '/auth/verify-email'), page.getByRole('button', { name: 'Confirm my email' }).click()]);
    expect(good.status()).toBe(200);
    await page.waitForURL('**/auth/choose-account');
    await page.waitForLoadState('networkidle');

    const [setup] = await Promise.all([reply(page, 'POST', '/auth/complete-account-setup'), page.getByRole('button', { name: 'Continue' }).click()]);
    expect(setup.status()).toBe(200);
    expect(setup.request().postDataJSON()).toEqual({ setupToken: `setup:${email}`, accountType: 'TALENT' });
    await page.waitForURL('**/onboarding/talent'); // a new talent completes their profile first
  });

  test('choosing a partner account opens the partner workspace without organization setup', async ({ page }) => {
    const email = address('orgnew');
    await open(page, `/auth/verify-email?token=${encodeURIComponent(`verify:${email}`)}`);
    await page.getByRole('button', { name: 'Confirm my email' }).click();
    await page.waitForURL('**/auth/choose-account');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('radio', { name: /^Learner/ })).toBeVisible();
    await page.getByRole('radio', { name: /Partner \(Individual Sponsor or Organization\)/ }).check({ force: true });
    const [setup] = await Promise.all([reply(page, 'POST', '/auth/complete-account-setup'), page.getByRole('button', { name: 'Continue' }).click()]);
    expect(setup.request().postDataJSON().accountType).toBe('ORGANIZATION_REPRESENTATIVE');
    await page.waitForURL((url) => url.pathname === '/organization');
    await expect(page.getByRole('heading', { name: 'Partner Workspace' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Add Organization Details' })).toBeVisible();
  });
});

test.describe('sign in', () => {
  test('a wrong password shows the 401 and keeps the email', async ({ page }) => {
    const email = address('ready');
    await open(page, '/auth/login');
    await fillSignIn(page, email, 'not-the-password');
    const [response] = await Promise.all([reply(page, 'POST', '/auth/signin'), page.getByRole('button', { name: 'Sign in' }).click()]);
    expect(response.status()).toBe(401);
    expect(response.request().postDataJSON()).toEqual({ email, password: 'not-the-password' });
    expect(await response.json()).toEqual({ message: 'Invalid email or password' });
    await expect(page.locator('.ui-alert-error')).toHaveText('Invalid email or password.');
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();
    expect(new URL(page.url()).search).toBe('');
  });

  test('too many attempts shows the 429 message', async ({ page }) => {
    await open(page, '/auth/login');
    await fillSignIn(page, address('throttled'));
    const [response] = await Promise.all([reply(page, 'POST', '/auth/signin'), page.getByRole('button', { name: 'Sign in' }).click()]);
    expect(response.status()).toBe(429);
    await expect(page.locator('.ui-alert-error')).toHaveText('Too many attempts. Wait a minute, then try again.');
  });

  test('empty fields are caught in the browser', async ({ page }) => {
    await open(page, '/auth/login');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByText('Enter your email address.')).toBeVisible();
    await expect(page.getByText('Enter your password.')).toBeVisible();
  });

  test('a talent with a complete profile lands on the dashboard; tokens never reach page scripts', async ({ page, request }) => {
    const email = address('ready');
    await signIn(page, email);
    await expect(page).toHaveURL(/\/talent$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Ada');
    expect(await page.evaluate(() => document.cookie)).not.toContain('dbi_');
    const cookies = await page.context().cookies();
    for (const name of ['dbi_access', 'dbi_refresh']) expect(cookies.find((c) => c.name === name)?.httpOnly, name).toBe(true);

    // The proxy adds the bearer token from the cookie, and the site's cookies are not passed on to the API.
    const me = await page.evaluate(() => fetch('/api/v1/users/me').then((r) => r.status));
    expect(me).toBe(200);
    const seen = ((await (await request.get(`${MOCK}/__log`)).json()) as { path: string; email: string; bearer: boolean; cookie: boolean }[])
      .filter((entry) => entry.path === '/users/me' && entry.email === email);
    expect(seen.length).toBeGreaterThan(0);
    for (const entry of seen) expect(entry).toMatchObject({ bearer: true, cookie: false });
  });

  test('the page asked for before signing in opens afterwards, and an outside address is ignored', async ({ page }) => {
    await signIn(page, address('ready'), '/account/security');
    await expect(page).toHaveURL(/\/account\/security$/);
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL('**/auth/login?notice=signed-out');
    await signIn(page, address('ready'), '//evil.example');
    await expect(page).toHaveURL(/localhost:3900\/talent$/);
  });

  test('an account that has not chosen its type is sent to choose it', async ({ page }) => {
    await signIn(page, address('fresh'));
    await expect(page).toHaveURL(/\/auth\/choose-account$/);
  });

  test('email code: a wrong code shows the 401, the right one signs in', async ({ page }) => {
    const email = address('mfa');
    await signIn(page, email);
    await expect(page).toHaveURL(/\/auth\/mfa$/);
    await expect(page.getByText(email)).toBeVisible();

    await page.getByLabel('Verification code').fill('12');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Enter the 6-digit code from your email.')).toBeVisible();

    await page.getByLabel('Verification code').fill('000000');
    const [wrong] = await Promise.all([reply(page, 'POST', '/auth/mfa/challenge'), page.getByRole('button', { name: 'Continue' }).click()]);
    expect(wrong.status()).toBe(401);
    expect(wrong.request().postDataJSON()).toEqual({ challengeToken: `challenge:${email}`, code: '000000' });
    await expect(page.getByText('That code didn’t work. Check it, or sign in again for a new one.')).toBeVisible();

    await page.getByLabel('Verification code').fill('123456');
    const [right] = await Promise.all([reply(page, 'POST', '/auth/mfa/challenge'), page.getByRole('button', { name: 'Continue' }).click()]);
    expect(right.status()).toBe(200);
    await page.waitForURL('**/onboarding/talent');
    expect((await page.context().cookies()).some((c) => c.name === 'dbi_challenge')).toBe(false);
  });

  test('before the page scripts load, a submitted form never puts the password in the address', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL: 'http://localhost:3900' });
    const page = await context.newPage();
    await page.goto('/auth/login');
    await fillSignIn(page, address('ready'));
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForLoadState('load');
    expect(page.url()).not.toContain(PASSWORD);
    expect(page.url()).not.toContain('password');
    await context.close();
  });
});

test.describe('password reset', () => {
  test('asking for a link is accepted and confirmed on screen', async ({ page }) => {
    const email = address('ready');
    await open(page, '/auth/forgot-password');
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText('Enter your email address.')).toBeVisible();
    await page.getByLabel('Email').fill(email);
    const [response] = await Promise.all([reply(page, 'POST', '/auth/forgot-password'), page.getByRole('button', { name: 'Send reset link' }).click()]);
    expect(response.status()).toBe(202);
    expect(response.request().postDataJSON()).toEqual({ email });
    await expect(page.getByText('Check your email')).toBeVisible();
  });

  test('mismatched passwords are caught; a used link shows the 401; a good link changes the password', async ({ page }) => {
    await open(page, '/auth/reset-password?token=stale');
    await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Confirm new password', { exact: true }).fill(`${PASSWORD}-typo`);
    await page.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText('Passwords don’t match.')).toBeVisible();

    await page.getByLabel('Confirm new password', { exact: true }).fill(PASSWORD);
    const [bad] = await Promise.all([reply(page, 'POST', '/auth/reset-password'), page.getByRole('button', { name: 'Change password' }).click()]);
    expect(bad.status()).toBe(401);
    await expect(page.getByText('This reset link has expired or was already used. Request a new one.')).toBeVisible();

    await open(page, '/auth/reset-password?token=good-reset');
    await page.getByLabel('New password', { exact: true }).fill(PASSWORD);
    await page.getByLabel('Confirm new password', { exact: true }).fill(PASSWORD);
    const [good] = await Promise.all([reply(page, 'POST', '/auth/reset-password'), page.getByRole('button', { name: 'Change password' }).click()]);
    expect(good.status()).toBe(200);
    expect(good.request().postDataJSON()).toEqual({ token: 'good-reset', password: PASSWORD });
    await expect(page.getByText('Password changed')).toBeVisible();
  });
});

test.describe('security and session', () => {
  test('turning on email codes: wrong code shows the 401, right code turns them on', async ({ page }) => {
    await signIn(page, address('ready'), '/account/security');
    const [start] = await Promise.all([reply(page, 'POST', '/auth/mfa/setup'), page.getByRole('button', { name: 'Turn on email codes' }).click()]);
    expect(start.status()).toBe(200);
    await page.waitForURL('**/account/security?step=verify');
    await page.waitForLoadState('networkidle');

    await page.getByLabel('Verification code').fill('000000');
    const [wrong] = await Promise.all([reply(page, 'POST', '/auth/mfa/verify'), page.getByRole('button', { name: 'Confirm code' }).click()]);
    expect(wrong.status()).toBe(401);
    await expect(page.getByText('That code didn’t work. Check it, or send a new one.')).toBeVisible();
    await expect(page).toHaveURL(/step=verify/); // a wrong code is not mistaken for a lapsed session

    await page.getByLabel('Verification code').fill('123456');
    const [right] = await Promise.all([reply(page, 'POST', '/auth/mfa/verify'), page.getByRole('button', { name: 'Confirm code' }).click()]);
    expect(right.status()).toBe(200);
    await expect(page.getByText('Email codes are on')).toBeVisible();
    const names = (await page.context().cookies()).map((c) => c.name);
    expect(names).not.toContain('dbi_challenge');
    expect(names).not.toContain('dbi_refresh'); // the API revoked it
  });

  test('email codes already on shows the 409 as a notice', async ({ page }) => {
    await signIn(page, address('secured'), '/account/security');
    const [response] = await Promise.all([reply(page, 'POST', '/auth/mfa/setup'), page.getByRole('button', { name: 'Turn on email codes' }).click()]);
    expect(response.status()).toBe(409);
    await expect(page.getByText('Email codes are already on for your account.')).toBeVisible();
  });

  test('signing out clears the session and protected pages ask to sign in again', async ({ page }) => {
    await signIn(page, address('ready'));
    const done = page.waitForResponse((response) => new URL(response.url()).pathname === '/session' && response.request().method() === 'DELETE');
    await page.getByRole('button', { name: 'Sign out' }).click();
    expect((await done).status()).toBe(200);
    await page.waitForURL('**/auth/login?notice=signed-out');
    await expect(page.getByText('You’ve signed out.')).toBeVisible();
    expect((await page.context().cookies()).filter((c) => c.name.startsWith('dbi_'))).toEqual([]);
    await page.goto('/talent');
    await expect(page).toHaveURL(/\/auth\/login\?next=%2Ftalent$/);
  });

  test('a form left open past the access token is saved after a silent renewal', async ({ page }) => {
    await signIn(page, address('ready'));
    await open(page, '/onboarding/talent');
    await page.context().clearCookies({ name: 'dbi_access' });
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    const statuses: number[] = [];
    page.on('response', (response) => { if (new URL(response.url()).pathname === '/api/v1/users/me') statuses.push(response.status()); });
    const renewed = page.waitForResponse((response) => new URL(response.url()).pathname === '/session' && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Save profile' }).click();
    expect((await renewed).status()).toBe(200);
    await page.waitForURL((url) => url.pathname === '/talent');
    expect(statuses).toEqual([401, 200]);
  });

  test('when the session cannot be renewed, the person signs in and comes back', async ({ page }) => {
    await signIn(page, address('ready'));
    await open(page, '/onboarding/talent');
    await page.context().clearCookies();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Save profile' }).click();
    await page.waitForURL('**/auth/login?next=%2Fonboarding%2Ftalent');
  });

  test('the session endpoint refuses other sites, non-JSON bodies and unreadable tokens', async ({ request }) => {
    expect(await (await request.get('/session')).json()).toEqual({ signedIn: false });
    const json = { 'content-type': 'application/json' };
    expect((await request.post('/session', { headers: { ...json, 'sec-fetch-site': 'cross-site' }, data: {} })).status()).toBe(403);
    expect((await request.post('/session', { headers: { 'content-type': 'text/plain' }, data: '{}' })).status()).toBe(415);
    expect((await request.post('/session', { headers: json, data: { accessToken: 'junk', refreshToken: 'r', expiresIn: 900 } })).status()).toBe(400);
    expect((await request.post('/session', { headers: json, data: {} })).status()).toBe(400);
    expect((await request.put('/session')).status()).toBe(401);
    expect((await request.delete('/session', { headers: { 'sec-fetch-site': 'cross-site' } })).status()).toBe(403);
    // Without a session cookie nothing is added, and a cross-site request never gets the token.
    expect((await request.get('/api/v1/users/me')).status()).toBe(401);
    expect((await request.post('/demo-api/auth/signin', { headers: json, data: { email: 'a@example.com' } })).status()).toBe(404);
  });
});

test.describe('complete your profile', () => {
  test('each step checks its answers, then everything is saved in one PATCH and reads back', async ({ page }) => {
    await signIn(page, address('person'));
    await expect(page).toHaveURL(/\/onboarding\/talent$/);

    await page.getByRole('button', { name: 'Continue' }).click();
    for (const message of ['Enter your first name.', 'Enter your surname.', 'Enter your date of birth.', 'Choose your gender.', 'Choose your marital status.']) {
      await expect(page.getByText(message)).toBeVisible();
    }
    await page.getByLabel('First name').fill('Ada');
    await page.getByLabel('Other names').fill('Ngozi');
    await page.getByLabel('Surname').fill('Obi');
    await page.getByLabel('Date of birth').fill('2012-01-01');
    await page.getByRole('radio', { name: 'Female' }).check({ force: true });
    await page.getByLabel('Marital status').selectOption('SINGLE');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('You need to be at least 16 to join.')).toBeVisible();
    await page.getByLabel('Date of birth').fill('2000-05-01');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Where are you from?');
    await expect(page.getByLabel('Local government of origin')).toBeDisabled();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByText('Choose your state of origin.')).toBeVisible();
    await page.getByLabel('State of origin').selectOption('Lagos');
    await expect(page.getByLabel('Local government of origin').locator('option')).toHaveText(['Select a local government', 'Epe', 'Ikeja']);
    await page.getByLabel('Local government of origin').selectOption('Ikeja');
    await page.getByLabel('State of origin').selectOption('Anambra'); // changing the state clears the local government
    await expect(page.getByLabel('Local government of origin')).toHaveValue('');
    await page.getByLabel('Local government of origin').selectOption('Awka South');
    await page.getByLabel('State of residence').selectOption('Lagos');
    await page.getByRole('button', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('What are you aiming for?');
    await page.getByRole('button', { name: 'Open my dashboard' }).click();
    await expect(page.getByText('Choose the goal that fits you best.')).toBeVisible();
    await page.getByRole('radio', { name: /Find a job/ }).check({ force: true });

    await page.getByLabel('Role you’re aiming for').fill('Reject Me');
    const [refused] = await Promise.all([reply(page, 'PATCH', '/users/me'), page.getByRole('button', { name: 'Open my dashboard' }).click()]);
    expect(refused.status()).toBe(400);
    await expect(page.locator('.ui-alert-error')).toHaveText('TargetOccupation is not allowed.');
    await expect(page.getByRole('button', { name: 'Open my dashboard' })).toBeEnabled();

    await page.getByLabel('Role you’re aiming for').fill('Data Analyst');
    const [saved] = await Promise.all([reply(page, 'PATCH', '/users/me'), page.getByRole('button', { name: 'Open my dashboard' }).click()]);
    expect(saved.status()).toBe(200);
    expect(saved.request().postDataJSON()).toEqual({
      firstName: 'Ada', otherNames: 'Ngozi', surname: 'Obi', dateOfBirth: '2000-05-01', gender: 'FEMALE', maritalStatus: 'SINGLE',
      stateOfOrigin: 'Anambra', lgaOfOrigin: 'Awka South', stateOfResidence: 'Lagos', primaryGoal: 'FIND_JOB', targetOccupation: 'Data Analyst', onboardingStep: 'SKILLS',
    });
    await page.waitForURL((url) => url.pathname === '/talent');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Ada');
    expect(await page.evaluate(() => window.localStorage.getItem('dsl.profile.v1'))).toBeNull();

    // Editing: the form refills from the API.
    await open(page, '/onboarding/talent');
    await expect(page.getByLabel('First name')).toHaveValue('Ada');
    await expect(page.getByLabel('Other names')).toHaveValue('Ngozi');
    await expect(page.getByLabel('Date of birth')).toHaveValue('2000-05-01');
    await expect(page.getByRole('radio', { name: 'Female' })).toBeChecked();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByLabel('State of origin')).toHaveValue('Anambra');
    await expect(page.getByLabel('Local government of origin')).toHaveValue('Awka South');
    await expect(page.getByLabel('State of residence')).toHaveValue('Lagos');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByLabel('Role you’re aiming for')).toHaveValue('Data Analyst');
    await expect(page.getByRole('button', { name: 'Save profile' })).toBeVisible();
  });
});

test.describe('organization workspace', () => {
  test('create a workspace, edit it, invite and remove teammates', async ({ page }) => {
    const email = address('org');
    await signIn(page, email);
    await expect(page).toHaveURL(/\/organization$/);
    await page.getByRole('link', { name: 'Add Organization Details' }).click();
    await expect(page).toHaveURL(/\/onboarding\/organization$/);

    await page.getByLabel('CAC registration number').fill('hello');
    await page.getByRole('button', { name: 'Create workspace' }).click();
    await expect(page.getByText('Enter your organization’s name.')).toBeVisible();
    await expect(page.getByText('Use the number on your CAC certificate, for example RC123456.')).toBeVisible();

    await page.getByLabel('Organization name').fill('Reject Me Ltd');
    await page.getByLabel('CAC registration number').fill('rc 123456');
    const [refused] = await Promise.all([reply(page, 'POST', '/organizations'), page.getByRole('button', { name: 'Create workspace' }).click()]);
    expect(refused.status()).toBe(400);
    await expect(page.locator('.ui-alert-error')).toHaveText('Name is not allowed.');

    await page.getByLabel('Organization name').fill('Fibrelink Ltd');
    await page.getByLabel('Sector').selectOption('Telecommunications');
    const [created] = await Promise.all([reply(page, 'POST', '/organizations'), page.getByRole('button', { name: 'Create workspace' }).click()]);
    expect(created.status()).toBe(201);
    expect(created.request().postDataJSON()).toEqual({ name: 'Fibrelink Ltd', cacRegistrationNumber: 'RC123456', sector: 'Telecommunications' });
    await page.waitForURL(/\/organization\?org=org-\d+&created=1/);
    await page.waitForLoadState('networkidle');
    await expect(page.getByText('Your workspace is ready. Next, invite your team.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fibrelink Ltd');

    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'Verification & Profile' }).click();
    await expect(page).toHaveURL(/#profile/);

    // Edit: saved with PATCH, and the server-rendered heading follows.
    await page.getByLabel('Organization name').fill('Fibrelink Nigeria');
    const [edited] = await Promise.all([reply(page, 'PATCH', new URL(page.url()).searchParams.get('org')!.replace(/^/, '/organizations/')), page.getByRole('button', { name: 'Save changes' }).click()]);
    expect(edited.status()).toBe(200);
    expect(edited.request().postDataJSON()).toEqual({ name: 'Fibrelink Nigeria', cacRegistrationNumber: 'RC123456', sector: 'Telecommunications' });
    await expect(page.getByText('Changes saved.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fibrelink Nigeria');

    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'Team Members' }).click();
    await expect(page).toHaveURL(/#team/);

    // Invite: bad address, someone already in the team (409), then a new colleague (201).
    const invite = page.getByRole('button', { name: 'Send invitation' });
    await page.getByLabel('Email address').fill('not-an-email');
    await invite.click();
    await expect(page.getByText('Enter a valid email address, like name@company.com.')).toBeVisible();
    await page.getByLabel('Email address').fill('teammate@example.com');
    const [clash] = await Promise.all([page.waitForResponse((r) => r.url().endsWith('/members/invite')), invite.click()]);
    expect(clash.status()).toBe(409);
    await expect(page.getByText('This person is already in your workspace.')).toBeVisible();
    await page.getByLabel('Email address').fill('Colleague@Example.com');
    await page.getByRole('radio', { name: /Reviewer/ }).check({ force: true });
    const [invited] = await Promise.all([page.waitForResponse((r) => r.url().endsWith('/members/invite')), invite.click()]);
    expect(invited.status()).toBe(201);
    expect(invited.request().postDataJSON()).toEqual({ email: 'colleague@example.com', role: 'REVIEWER' });
    await expect(page.getByText('Invitation sent to colleague@example.com. It expires in 7 days.')).toBeVisible();
    await expect(page.getByLabel('Email address')).toHaveValue('');

    // Remove: ask first, then DELETE, and the server-rendered list follows.
    await expect(page.getByText('teammate@example.com')).toBeVisible();
    await page.getByRole('button', { name: 'Remove teammate@example.com' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Remove teammate@example.com' }).click();
    const [removed] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/members/')), page.getByRole('button', { name: 'Yes, remove' }).click()]);
    expect(removed.status()).toBe(200);
    expect(new URL(removed.url()).pathname).toMatch(/^\/api\/v1\/organizations\/org-\d+\/members\/u-teammate$/);
    await expect(page.getByText('teammate@example.com')).toHaveCount(0);
    await expect(page.getByText('1 member')).toBeVisible();
  });

  test('an invitation link: a used one shows the error, a good one joins the workspace', async ({ page }) => {
    await signIn(page, address('org'), '/organization/invitations/accept?token=stale');
    const [bad] = await Promise.all([reply(page, 'POST', '/organizations/invitations/accept'), page.getByRole('button', { name: 'Join workspace' }).click()]);
    expect(bad.status()).toBe(400);
    await expect(page.locator('.ui-alert-error')).toHaveText('This invitation has expired or was already used.');

    await open(page, '/organization/invitations/accept?token=good-invite');
    const [good] = await Promise.all([reply(page, 'POST', '/organizations/invitations/accept'), page.getByRole('button', { name: 'Join workspace' }).click()]);
    expect(good.status()).toBe(200);
    expect(good.request().postDataJSON()).toEqual({ token: 'good-invite' });
    await page.waitForURL(/\/organization\?org=org-\d+&joined=1/);
    await expect(page.getByText('You’ve joined Invited Co.')).toBeVisible();
    await expect(page.getByText('Only owners and admins can invite teammates.')).toBeVisible();
  });
});

test.describe('partner workspace', () => {
  async function expectSoonItems(page: Page) {
    const nav = page.getByRole('navigation', { name: 'Partner workspace' });
    await expect(nav.getByText('Post an Opportunity')).toBeVisible();
    await expect(nav.getByText('Applicants')).toBeVisible();
    await expect(nav.getByText('Soon')).toHaveCount(2);
    await expect(nav.getByRole('link', { name: 'Post an Opportunity' })).toHaveCount(0);
    await expect(nav.getByRole('link', { name: 'Applicants' })).toHaveCount(0);
  }

  test('a first-time individual sponsor lands in the workspace, pledges, and opens security', async ({ page }) => {
    await signIn(page, address('orgsolo'));
    await expect(page).toHaveURL(/\/organization$/);
    await expect(page.getByRole('heading', { name: 'Partner Workspace' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Add Organization Details' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Send Sponsorship Request' }).first()).toBeVisible();
    await expectSoonItems(page);

    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'Send Sponsorship Request' }).click();
    await page.waitForURL(/\/organization\/sponsorships\/new/);
    await expect(page.getByText('This pledge is in your name as an individual sponsor.')).toBeVisible();
    await page.getByLabel('Name on the invoice').fill('Ada Sponsor');
    await page.getByLabel('Amount (NGN)').fill('250000');
    await page.getByRole('checkbox', { name: 'Data Analytics Bootcamp' }).check();
    await page.getByLabel('People this pledge should fund').fill('20');
    const [created] = await Promise.all([reply(page, 'POST', '/sponsorships'), page.getByRole('button', { name: 'Send sponsorship request' }).click()]);
    expect(created.status()).toBe(201);
    expect(created.request().postDataJSON()).toMatchObject({
      sponsorName: 'Ada Sponsor', sponsorType: 'INDIVIDUAL', amountNgn: 250000, targetBeneficiaries: 20, sponsorVisibilityEnabled: true,
    });
    expect(created.request().postDataJSON().organizationId).toBeUndefined();
    await expect(page.getByRole('heading', { name: 'Invoice' })).toBeVisible();
    const pledgedId = new URL(page.url()).pathname.split('/').pop();
    await expect(page.getByText('NGN 250,000', { exact: true })).toBeVisible();
    await expect(page.getByText('Contact DBI for payment instructions.')).toBeVisible();
    await expect(page.getByText('Impact figures appear once enough candidates are enrolled for a privacy-safe report.')).toBeVisible();
    await expect(page.getByText('Let sponsored candidates see the sponsor’s name')).toBeVisible();
    await page.getByLabel('Let sponsored candidates see the sponsor’s name').uncheck();
    const [visibility] = await Promise.all([reply(page, 'PATCH', `/sponsorships/${pledgedId}/visibility`), page.getByRole('button', { name: 'Save visibility' }).click()]);
    expect(visibility.status()).toBe(200);
    expect(visibility.request().postDataJSON()).toEqual({ sponsorVisibilityEnabled: false });
    await expect(page.getByText('Visibility saved.')).toBeVisible();
    await expect(page.getByLabel('Let sponsored candidates see the sponsor’s name')).not.toBeChecked();

    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'Security' }).click();
    await page.waitForURL(/\/account\/security/);
    await expect(page.getByRole('heading', { name: 'Security' })).toBeVisible();
  });

  test('an unverified organization can send a sponsorship before CAC verification', async ({ page }) => {
    await signIn(page, address('orgunverified'));
    await page.getByRole('link', { name: 'Add Organization Details' }).click();
    await page.getByLabel('Organization name').fill('Unverified Fibre Ltd');
    await Promise.all([reply(page, 'POST', '/organizations'), page.getByRole('button', { name: 'Create workspace' }).click()]);
    await page.waitForURL(/\/organization\?org=/);
    await expect(page.getByText('Not yet verified')).toBeVisible();
    await expectSoonItems(page);

    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'Send Sponsorship Request' }).click();
    await page.getByRole('radio', { name: /On behalf of an organization/ }).check({ force: true });
    await page.getByRole('checkbox', { name: 'Fibre Optics Lab' }).check();
    await page.getByLabel('Amount (NGN)').fill('1500000');
    await page.getByLabel('People this pledge should fund').fill('40');
    const [created] = await Promise.all([reply(page, 'POST', '/sponsorships'), page.getByRole('button', { name: 'Send sponsorship request' }).click()]);
    expect(created.status()).toBe(201);
    expect(created.request().postDataJSON()).toMatchObject({ sponsorType: 'ORGANIZATION', sponsorName: 'Unverified Fibre Ltd', amountNgn: 1500000 });
    expect(created.request().postDataJSON().organizationId).toMatch(/^org-\d+$/);
    await expect(page.getByRole('heading', { name: 'Invoice' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'My Sponsorships & Invoices' }).click();
    await expect(page.getByText('NGN 1,500,000')).toBeVisible();
    await expect(page.getByText('Pledged')).toBeVisible();
    await expect(page.getByRole('link', { name: /Invoice DBI-INV-/ })).toBeVisible();
  });

  test('organization switching keeps profile and team, and roles still gate edits', async ({ page }) => {
    await signIn(page, address('orgmulti'));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('North Hub');
    await page.getByRole('navigation', { name: 'Your organizations' }).getByRole('link', { name: 'South Hub' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('South Hub');
    await expect(page).toHaveURL(/org=org-\d+/);

    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'Verification & Profile' }).click();
    await expect(page).toHaveURL(/#profile$/);
    await page.getByRole('navigation', { name: 'Your organizations' }).getByRole('link', { name: 'North Hub' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('North Hub');
    expect(new URL(page.url()).hash).toBe('#profile');
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeVisible();

    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'Team Members' }).click();
    await expect(page).toHaveURL(/#team$/);
    await expect(page.getByRole('heading', { name: 'Team', exact: true })).toBeVisible();
  });

  test('a recruiter cannot edit the profile or invite, and Soon items stay static when verified', async ({ page }) => {
    await signIn(page, address('orgrecruiter'));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Verified Co');
    await expect(page.getByText('Verified by DBI')).toBeVisible();
    await expectSoonItems(page);

    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'Verification & Profile' }).click();
    await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'Team Members' }).click();
    await expect(page.getByText('Only owners and admins can invite teammates.')).toBeVisible();

    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'Send Sponsorship Request' }).click();
    await expect(page.getByText('This pledge is in your name as an individual sponsor.')).toBeVisible();
    await expect(page.getByRole('radio', { name: /On behalf of an organization/ })).toHaveCount(0);

    const orgId = new URL(page.url()).searchParams.get('org');
    const blockedInvoice = await page.request.get(`${MOCK}/api/v1/sponsorships/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee/invoice`, {
      headers: { authorization: `Bearer ${(await page.context().cookies()).find((c) => c.name === 'dbi_access')?.value}` },
    });
    expect(blockedInvoice.status()).toBe(403);

    const refused = await page.request.post(`${MOCK}/api/v1/sponsorships`, {
      headers: {
        authorization: `Bearer ${(await page.context().cookies()).find((c) => c.name === 'dbi_access')?.value}`,
        'content-type': 'application/json',
      },
      data: {
        sponsorName: 'Verified Co', sponsorType: 'ORGANIZATION', organizationId: orgId, amountNgn: 5000,
        programIds: ['p-data'], targetBeneficiaries: 2,
      },
    });
    expect(refused.status()).toBe(403);
  });

  test('verified partners still see Post an Opportunity and Applicants as Soon', async ({ page }) => {
    await signIn(page, address('orgverified'));
    await expect(page.getByText('Verified by DBI')).toBeVisible();
    await expectSoonItems(page);
    await page.getByRole('navigation', { name: 'Partner workspace' }).getByRole('link', { name: 'My Sponsorships & Invoices' }).click();
    await expect(page.getByText('NGN 2,000,000')).toBeVisible();
    await expect(page.getByText('Active')).toBeVisible();
    await page.getByRole('link', { name: /Receipt DBI-RCT-/ }).click();
    await expect(page.getByRole('heading', { name: 'Payment receipt' })).toBeVisible();
    await expect(page.getByText('DBI-PAY-SEED')).toBeVisible();
  });
});

test.describe('talent workspace reads and writes the API', () => {
  const DATA_COHORT = '11111111-1111-4111-8111-111111111111';

  /** Calls the mock directly as the signed-in person (for the reviewer's decision, which happens in the admin console). */
  async function asPerson(page: Page, path: string, body: unknown) {
    const token = (await page.context().cookies()).find((c) => c.name === 'dbi_access')?.value;
    const response = await page.request.post(`${MOCK}/api/v1${path}`, { data: body, headers: { authorization: `Bearer ${token}` } });
    expect(response.ok()).toBe(true);
    return response.json();
  }

  test('courses come from GET /programs; a request posts to the cohort and stays pending', async ({ page }) => {
    await signIn(page, address('ready'), '/talent/courses');
    await expect(page.getByRole('status').filter({ hasText: /courses?$/ })).toHaveText('2 courses');
    const cards = page.locator('.dw-course');
    await expect(cards.first().getByRole('heading')).toHaveText('Data Analytics Bootcamp'); // fits a Data Analyst, so it comes first
    await expect(cards.first().getByText('On your roadmap')).toBeVisible();
    await expect(cards.first().getByText('Foundation · 1 Dec 2026 – 26 Jan 2027 · Under way')).toBeVisible();

    const [enrolled] = await Promise.all([reply(page, 'POST', `/talent/courses/${DATA_COHORT}/enroll`), cards.first().getByRole('button', { name: 'Request enrollment' }).click()]);
    expect(enrolled.status()).toBe(200);
    expect(enrolled.request().postDataJSON()).toEqual({});
    await expect(cards.first().getByText('Pending approval')).toBeVisible();

    await open(page, '/talent/courses');
    await expect(page.locator('.dw-course').first().getByText('Pending approval')).toBeVisible();
    await page.getByRole('radio', { name: 'Fibre Optics & Transmission' }).click();
    await expect(page.locator('.dw-course')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Request enrollment' })).toBeVisible();
  });

  test('a pending course request can be withdrawn', async ({ page }) => {
    await signIn(page, address('ready'), '/talent/courses');
    await Promise.all([reply(page, 'POST', `/talent/courses/${DATA_COHORT}/enroll`), page.locator('.dw-course').first().getByRole('button', { name: 'Request enrollment' }).click()]);
    await expect(page.getByText('Pending approval')).toBeVisible();
    const [withdrawn] = await Promise.all([
      reply(page, 'PATCH', `/talent/courses/enrollment-requests/e-${DATA_COHORT}/withdraw`),
      page.getByRole('button', { name: 'Withdraw request' }).click(),
    ]);
    expect(withdrawn.status()).toBe(200);
    await expect(page.locator('.dw-course').first().getByRole('button', { name: 'Request enrollment' })).toBeVisible();
  });

  test('opportunities list from GET /opportunities and apply posts disclosure consent', async ({ page }) => {
    await signIn(page, address('ready'), '/talent/opportunities');
    await expect(page.getByRole('heading', { name: 'Junior Fibre Technician' })).toBeVisible();
    await page.getByRole('checkbox', { name: /share my profile/ }).check({ force: true });
    const [applied] = await Promise.all([
      reply(page, 'POST', '/opportunities/55555555-5555-4555-8555-555555555551/apply'),
      page.getByRole('button', { name: 'Apply for free' }).click(),
    ]);
    expect(applied.status()).toBe(200);
    expect(applied.request().postDataJSON()).toEqual({ disclosureConsent: true });
    await expect(page.getByRole('status')).toHaveText('Submitted');
  });

  test('home and the roadmap recommend the course that fits, and keep requested courses out of confirmed progress', async ({ page }) => {
    await signIn(page, address('ready'));
    const hero = page.locator('section[aria-labelledby="roadmap-heading"]');
    await expect(hero.getByText('Data Analytics Bootcamp')).toBeVisible();
    await expect(page.getByText('0 of 0 verified')).toBeVisible();
    const [enrolled] = await Promise.all([reply(page, 'POST', `/talent/courses/${DATA_COHORT}/enroll`), hero.getByRole('button', { name: 'Request enrollment' }).click()]);
    expect(enrolled.status()).toBe(200);
    await expect(hero.getByRole('heading', { level: 2 })).toHaveText('Your path to Data Analyst');
    await expect(hero.getByText('Pending approval')).toBeVisible();

    await open(page, '/talent/roadmap');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Become a Data Analyst');
    await expect(page.getByText('0 of 1')).toBeVisible();
    await expect(page.locator('#stage-learn-1').getByText('Pending approval')).toBeVisible();
  });

  test('skills and certificates: added, uploaded, reviewed, removed, and only verified ones are public', async ({ page, browser }) => {
    const email = address('ready');
    await signIn(page, email, '/talent/credentials');
    await expect(page.getByText('Add the skills you have and the certificates that prove them.')).toBeVisible();

    // A skill from the taxonomy.
    await page.getByRole('button', { name: 'Add credential' }).click();
    await page.getByRole('button', { name: 'Add skill' }).click();
    await expect(page.getByText('Choose a skill.')).toBeVisible();
    await page.getByRole('combobox', { name: 'Skill' }).selectOption({ label: 'Data dashboards' });
    const [skill] = await Promise.all([reply(page, 'POST', '/passport/skills'), page.getByRole('button', { name: 'Add skill' }).click()]);
    expect(skill.status()).toBe(201);
    expect(skill.request().postDataJSON()).toEqual({ skillId: '33333333-3333-4333-8333-000000000002' });
    await expect(page.getByText('Data dashboards was added.')).toBeVisible();
    const rows = page.locator('.cr-rows > li');
    await expect(rows.filter({ hasText: 'Data dashboards' }).getByText('Not verified')).toBeVisible();

    // A certificate: checked in the browser first, then uploaded and sent with its fingerprint.
    await page.getByRole('button', { name: 'Add credential' }).click();
    await page.getByRole('radio', { name: 'Certification' }).check();
    const sentBy = async () => ((await (await page.request.get(`${MOCK}/__log`)).json()) as { email: string }[]).filter((entry) => entry.email === email).length;
    const before = await sentBy();
    await page.getByRole('button', { name: 'Send for review' }).click();
    for (const message of ['Give the certificate its name.', 'Say who issued it.', 'Choose at least one skill this certificate covers.', 'Upload the certificate.']) await expect(page.getByText(message)).toBeVisible();
    expect(await sentBy()).toBe(before);

    await page.getByLabel('Certificate name').fill('Google Data Analytics');
    await page.getByLabel('Issued by').fill('Google');
    await page.getByLabel('Month issued (optional)').fill('2025-04');
    await page.getByLabel('SQL for analysis').check();
    const pdf = Buffer.from('%PDF-1.4 certificate');
    await page.getByLabel('Upload your certificate').setInputFiles({ name: 'cert.pdf', mimeType: 'application/pdf', buffer: pdf });
    const [presign, upload, sent] = await Promise.all([
      reply(page, 'POST', '/storage/presign-upload'),
      page.waitForResponse((r) => r.url().startsWith(`${MOCK}/__upload/`) && r.request().method() === 'PUT'),
      reply(page, 'POST', '/passport/credentials'),
      page.getByRole('button', { name: 'Send for review' }).click(),
    ]);
    expect(presign.request().postDataJSON()).toEqual({ purpose: 'rpl-credential', filename: 'cert.pdf', contentType: 'application/pdf', sizeBytes: pdf.length });
    expect(upload.status()).toBe(200);
    expect(sent.status()).toBe(201);
    const { createHash } = await import('node:crypto');
    expect(sent.request().postDataJSON()).toEqual({
      title: 'Google Data Analytics', issuer: 'Google', documentName: 'cert.pdf', documentSha256: createHash('sha256').update(pdf).digest('hex'),
      mappedSkillIds: ['33333333-3333-4333-8333-000000000001'], issueDate: '2025-04', objectKey: (await presign.json()).objectKey,
    });
    await expect(page.getByText('Google Data Analytics was sent for review.')).toBeVisible();
    await expect(rows.filter({ hasText: 'Google Data Analytics' }).getByText('In review')).toBeVisible();

    // A reviewer approves it: the certificate and the skill it covers are verified.
    const credentialId = (await sent.json()).id;
    await asPerson(page, `/__decide/${credentialId}`, { decision: 'APPROVE' });
    await open(page, '/talent/credentials');
    await expect(page.locator('.cr-stats')).toContainText('2Verified0In review1Not verified');
    await expect(rows.filter({ hasText: 'SQL for analysis' }).getByText('On your profile')).toBeVisible();
    const [shown] = await Promise.all([
      reply(page, 'PATCH', `/passport/credentials/${credentialId}/visibility`),
      rows.filter({ hasText: 'Google Data Analytics' }).getByRole('button', { name: 'Show on profile' }).click(),
    ]);
    expect(shown.status()).toBe(200);
    expect(shown.request().postDataJSON()).toEqual({ publicVisible: true });
    await expect(rows.filter({ hasText: 'Google Data Analytics' }).getByRole('button', { name: 'Hide from profile' })).toBeVisible();

    // An unverified skill can be removed.
    const [removed] = await Promise.all([
      page.waitForResponse((r) => /\/api\/v1\/passport\/skills\/[0-9a-f-]{36}$/.test(new URL(r.url()).pathname) && r.request().method() === 'DELETE'),
      page.getByRole('button', { name: 'Remove Data dashboards' }).click(),
    ]);
    expect(removed.status()).toBe(200);
    await expect(rows.filter({ hasText: 'Data dashboards' })).toHaveCount(0);

    // The public page, opened by someone signed out, shows the verified skill only.
    const handle = email.split('@')[0].replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    const visitor = await browser.newPage();
    await visitor.goto(`/league/${handle}`);
    await expect(visitor.getByRole('heading', { level: 1 })).toHaveText('Ada Obi');
    await expect(visitor.getByRole('heading', { name: 'SQL for analysis' })).toBeVisible();
    await expect(visitor.getByText('RPL verified: Google Data Analytics')).toBeVisible();
    await expect(visitor.getByRole('heading', { name: 'Google Data Analytics' })).toHaveCount(0); // the document itself is never public
    await visitor.close();
  });

  test('private profile entries stay off the public passport', async ({ page, browser }) => {
    const email = address('ready');
    await signIn(page, email, '/talent/credentials');
    await expect(page.getByRole('heading', { name: 'Private profile' })).toBeVisible();
    await page.getByRole('button', { name: 'Add private entry' }).click();
    await page.getByLabel('Type').selectOption({ label: 'Experience' });
    await page.getByLabel('Title', { exact: true }).fill('NOC intern');
    await page.getByLabel('Organisation (optional)').fill('MTN');
    const [saved] = await Promise.all([
      reply(page, 'POST', '/talent/profile/me/entries'),
      page.getByRole('button', { name: 'Save entry' }).click(),
    ]);
    expect(saved.status()).toBe(201);
    expect(saved.request().postDataJSON()).toEqual({ kind: 'EXPERIENCE', title: 'NOC intern', organization: 'MTN' });
    const entryId = (await saved.json()).id;
    await expect(page.getByRole('button', { name: 'Remove NOC intern' })).toBeVisible();

    const handle = email.split('@')[0].replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    const visitor = await browser.newPage();
    await visitor.goto(`/league/${handle}`);
    await expect(visitor.getByText('NOC intern')).toHaveCount(0);
    await visitor.close();

    const [removed] = await Promise.all([
      reply(page, 'DELETE', `/talent/profile/me/entries/${entryId}`),
      page.getByRole('button', { name: 'Remove NOC intern' }).click(),
    ]);
    expect(removed.status()).toBe(200);
    await expect(page.getByRole('button', { name: 'Remove NOC intern' })).toHaveCount(0);
  });

  test('without object storage the certificate is still sent, with its fingerprint and no file key', async ({ page }) => {
    await signIn(page, address('nostore-ready'), '/talent/credentials#add');
    await page.getByRole('radio', { name: 'Certification' }).check();
    await page.getByLabel('Certificate name').fill('CCNA');
    await page.getByLabel('Issued by').fill('Cisco');
    await page.getByLabel('Fusion splicing').check();
    await page.getByLabel('Upload your certificate').setInputFiles({ name: 'ccna.png', mimeType: 'image/png', buffer: Buffer.from('png') });
    const [presign, sent] = await Promise.all([reply(page, 'POST', '/storage/presign-upload'), reply(page, 'POST', '/passport/credentials'), page.getByRole('button', { name: 'Send for review' }).click()]);
    expect(presign.status()).toBe(503);
    expect(sent.status()).toBe(201);
    expect(sent.request().postDataJSON().objectKey).toBeUndefined();
    await expect(page.getByText('CCNA was sent for review.')).toBeVisible();
  });

  test('the downloaded Passport QR matches the share link and follows visibility changes', async ({ page, browser }) => {
    test.setTimeout(60_000);
    const email = address('ready');
    await signIn(page, email, '/talent/profile');
    await expect(page.getByRole('radio', { name: /Anyone with the link/ })).toBeChecked();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Download QR (PNG)' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('skills-passport-qr.png');
    const png = await readFile((await download.path())!);
    const pixels = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d')!;
      context.drawImage(image, 0, 0);
      const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let hasBrandInk = false;
      for (let offset = canvas.width ** 2 * 4; offset < rgba.length; offset += 4) {
        if (rgba[offset] === 16 && rgba[offset + 1] === 38 && rgba[offset + 2] === 59) {
          hasBrandInk = true;
          break;
        }
      }
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(new Blob([rgba.buffer]));
      });
      return { width: canvas.width, height: canvas.height, hasBrandInk, data };
    }, 'data:image/png;base64,' + png.toString('base64'));
    expect(pixels.height).toBeGreaterThan(pixels.width);
    expect(pixels.hasBrandInk).toBe(true);
    const decoded = jsQR(Uint8ClampedArray.from(Buffer.from(pixels.data, 'base64')), pixels.width, pixels.height);
    const handle = email.split('@')[0].replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    const passportUrl = new URL('/league/' + handle, page.url()).href;
    expect(decoded?.data).toBe(passportUrl);
    const visitor = await browser.newPage();
    expect((await visitor.goto(passportUrl))?.status()).toBe(200);

    const [saved] = await Promise.all([reply(page, 'PATCH', '/passport/visibility'), page.getByRole('radio', { name: /Only me/ }).check()]);
    expect(saved.status()).toBe(200);
    expect(saved.request().postDataJSON()).toEqual({ visibility: 'PRIVATE' });
    await open(page, '/talent/profile');
    await expect(page.getByRole('radio', { name: /Only me/ })).toBeChecked();

    await visitor.goto(passportUrl);
    await expect(visitor.getByRole('heading', { level: 1 })).toHaveText('This profile is private');
    const missing = await visitor.goto('/league/no-such-person');
    expect(missing?.status()).toBe(404);
    await visitor.close();
  });
});
