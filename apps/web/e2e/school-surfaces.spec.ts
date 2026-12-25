import { execSync } from 'node:child_process';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const password = 'E2ePassword123!';

const qaViewports = [
  { name: '360', width: 360, height: 800 },
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1024', width: 1024, height: 768 },
  { name: '1440', width: 1440, height: 900 },
  { name: 'zoom-200', width: 720, height: 450 },
] as const;

const requirementId = '30000000-0000-4000-8000-000000000007';

const routes = [
  { path: '/school', heading: /^Dashboard$/ },
  { path: '/school/requirements', heading: /^Requirements$/ },
  { path: '/school/requirements/new', heading: /^Post a requirement$/ },
  { path: `/school/requirements/${requirementId}/edit`, heading: /^E2E Requests Sendable$/ },
  { path: '/school/profile', heading: /^School profile$/ },
] as const;

async function login(page: Page, email: string): Promise<void> {
  execSync('pnpm --filter @rbm/api exec tsx src/scripts/reset-e2e-login-rate.ts', {
    cwd: process.cwd(),
    stdio: 'ignore',
  });
  await page.goto('/auth/login');

  const result = await page.evaluate(
    async (credentials: { email: string; password: string }) => {
      const response = await fetch('http://localhost:3000/v1/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });

      return { ok: response.ok, status: response.status, body: await response.text() };
    },
    { email, password },
  );

  if (!result.ok) {
    throw new Error(`E2E login failed for ${email}: ${result.status} ${result.body}`);
  }
}

async function checkViewport(page: Page, name: string): Promise<void> {
  const hasHorizontalScroll = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalScroll, `${name} has horizontal scroll`).toBe(false);

  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    accessibility.violations,
    `${name} accessibility violations: ${accessibility.violations
      .map((violation) => violation.id)
      .join(', ')}`,
  ).toEqual([]);
}

test('school pages pass responsive and accessibility checks', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Responsive audit runs once');

  await login(page, 'e2e-requests-school@example.com');

  await page.goto('/school');
  await expect(page.getByRole('heading', { level: 1, name: /^Dashboard$/ })).toBeVisible();
  const statusCard = page.getByRole('region', { name: 'School account status' });
  await expect(statusCard.getByRole('heading', { name: 'School verified' })).toBeVisible();
  await expect(statusCard.getByRole('link')).toHaveCount(0);
  await expect(page.getByRole('banner').getByText('Verified', { exact: true })).toHaveCount(0);
  await expect(page.locator('aside').first().getByText('Verified', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Account', level: 2 })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'School summary' })).toBeVisible();

  for (const route of routes) {
    await page.goto(route.path);
    await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible();

    for (const viewport of qaViewports) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await expect(page.getByRole('heading', { level: 1, name: route.heading })).toBeVisible();
      await checkViewport(page, `${route.path} at ${viewport.name}px`);
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/school/profile');
  await expect(page.getByRole('heading', { level: 1, name: /^School profile$/ })).toBeVisible();

  for (const tab of ['Location', 'Contact', 'Documents', 'Submit'] as const) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await checkViewport(page, `profile ${tab} tab at 1440px`);
  }

  await page.goto('/school/contact/verify');
  await expect(page.getByRole('heading', { name: 'Verification link missing' })).toBeVisible();

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await checkViewport(page, `/school/contact/verify at ${viewport.name}px`);
  }
});
