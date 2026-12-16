import { test, expect } from '@playwright/test';
import { BRAND_NAME, BRAND_NAME_UPPERCASE } from '../../frontend/lib/brand';

test('preview fits the viewport and journey navigation works', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAttribute('aria-label', "Where Africa discovers skills, talent and opportunities.");
  await page.getByRole('link', { name: 'See how it works' }).click();
  await expect(page).toHaveURL(/#journey$/);
  await expect(page.getByRole('heading', { name: 'From first step to first job.' })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto('/');
  await page.screenshot({ path: testInfo.outputPath('preview.png'), fullPage: true });
});

test('mobile and desktop hero headline stays on two lines without horizontal overflow', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');

  const headline = page.getByRole('heading', { level: 1 });
  for (const width of [320, 360, 375, 430, 600, 601, 768, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    const lineCount = await headline.evaluate((element) => {
      const prefix = element.querySelector('.hero-prefix');
      const rotatingWord = element.querySelector('.hero-word-rotator');
      if (!prefix || !rotatingWord) return 0;
      const range = document.createRange();
      range.selectNodeContents(prefix);
      const lineTops = [...range.getClientRects()].map((rect) => Math.round(rect.top));
      lineTops.push(Math.round(rotatingWord.getBoundingClientRect().top));
      return new Set(lineTops).size;
    });

    expect(lineCount, `headline line count at ${width}px`).toBe(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test('hero rotates its final word while exposing a stable heading label', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveAttribute('aria-label', "Where Africa discovers skills, talent and opportunities.");

  const words = page.locator('.hero-word-rotator > span');
  await expect(words.nth(0)).toHaveCSS('opacity', '1');
  await expect.poll(() => words.nth(1).evaluate((word) => getComputedStyle(word).opacity), { timeout: 5000 }).toBe('1');
});

test('same-origin API proxy reaches the NestJS backend', async ({ request }) => {
  const response = await request.get('/api/v1/health');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: 'ok', service: 'dbi-api' });
});

test('home shows the wordmark and title-case accessible brand', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(BRAND_NAME);
  const homeLink = page.getByRole('banner').getByRole('link', { name: `${BRAND_NAME} home` });
  await expect(homeLink).toHaveText(BRAND_NAME_UPPERCASE);
});
