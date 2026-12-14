import { expect, test, type Page } from '@playwright/test';

async function openChallenge(page: Page) {
  await page.route('**/api/v1/admin/auth/signin', (route) => route.fulfill({ json: { challengeToken: 'otp-test-challenge' } }));
  await page.goto('/platform-admin/login');
  await page.getByLabel('Email', { exact: true }).fill('admin@example.test');
  await page.getByLabel('Password', { exact: true }).fill('a-test-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByLabel('Email verification code')).toBeVisible();
}

for (const entry of ['typed', 'pasted'] as const) {
  test(`admin ${entry} code submits exactly once after all six digits`, async ({ page, context }) => {
    let requests = 0;
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => { finish = resolve; });
    await page.route('**/api/v1/admin/auth/mfa/challenge', async (route) => {
      requests++;
      expect(route.request().postDataJSON()).toEqual({ challengeToken: 'otp-test-challenge', code: '123456' });
      await pending;
      await route.fulfill({ status: 401, json: { message: 'Code expired. Try again.' } });
    });
    await openChallenge(page);
    const code = page.getByLabel('Email verification code');
    try {
      await code.fill('12a456');
      await expect(page.getByRole('button', { name: 'Verify and sign in' })).toBeEnabled();
      expect(requests).toBe(0);
      await code.clear();
      if (entry === 'typed') {
        await code.pressSequentially('12345');
        expect(requests).toBe(0);
        await code.pressSequentially('6');
      } else {
        await context.grantPermissions(['clipboard-read', 'clipboard-write']);
        await page.evaluate(() => navigator.clipboard.writeText('123456'));
        await code.focus();
        await page.keyboard.press('Control+V');
      }
      await expect.poll(() => requests).toBe(1);
      await expect(code).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Verify and sign in' })).toBeDisabled();
      // A second submit event in the same pending request must not spend another OTP attempt.
      await page.locator('form').evaluate((form: HTMLFormElement) => form.requestSubmit());
    } finally { finish(); }
    await expect(page.getByRole('alert').filter({ hasText: 'Code expired. Try again.' })).toBeVisible();
    await expect(code).toBeEnabled();
    expect(requests).toBe(1);
    // The failed code does not resubmit in a render loop; explicit retry remains available.
    await page.getByRole('button', { name: 'Verify and sign in' }).click();
    await expect.poll(() => requests).toBe(2);
    await expect(page.getByRole('alert').filter({ hasText: 'Code expired. Try again.' })).toBeVisible();
  });
}
