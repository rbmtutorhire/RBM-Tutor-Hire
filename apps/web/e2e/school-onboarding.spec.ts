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

async function runResponsiveQa(page: Page): Promise<void> {
  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('heading', { name: 'School identity', level: 1 })).toBeVisible();

    const hasHorizontalScroll = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalScroll, `${viewport.name}px has horizontal scroll`).toBe(false);

    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(
      accessibility.violations,
      `${viewport.name}px accessibility violations: ${accessibility.violations
        .map((violation) => violation.id)
        .join(', ')}`,
    ).toEqual([]);

    await page.screenshot({
      path: `test-results/qa/school-identity-${viewport.name}.png`,
      fullPage: true,
    });
  }
}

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

  await page.goto('/school');
  await expect(
    page.getByRole('button', { name: /^(Account menu|Sign out)$/ }).first(),
  ).toBeVisible();
}

test('v2 school onboarding saves identity, shows last saved, and guards unsaved navigation', async ({
  page,
}) => {
  const project = test.info().project.name;
  const schoolName = `E2E V2 School ${project}`;
  const address = `12 E2E Road ${project}`;

  await login(page, 'e2e-school-v2@example.com');

  await page.goto('/onboarding/school/identity');
  await expect(page.getByRole('heading', { name: 'School identity', level: 1 })).toBeVisible();
  await expect(page.getByText(/Last saved/)).toBeVisible();

  await page.getByLabel(/School name/).fill(schoolName);
  await page.getByLabel(/School type/).selectOption({ label: 'Private' });
  await page.getByLabel(/^Board/).selectOption({ label: 'CBSE' });

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page).toHaveURL(/\/onboarding\/school\/identity$/);

  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page).toHaveURL(/\/onboarding\/school\/location$/);
  await expect(page.getByText(/Last saved/)).toBeVisible();

  await page.getByLabel(/^Address/).fill(address);
  await expect(page.getByText('Unsaved changes')).toBeVisible();
  await page.getByRole('link', { name: /RBMTutorHire home/i }).click();
  await expect(page.getByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page).toHaveURL(/\/onboarding\/school\/location$/);

  await page.getByRole('button', { name: 'View all steps' }).click();
  await page.getByRole('link', { name: /Step 1 Identity/i }).click();
  await expect(page.getByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page).toHaveURL(/\/onboarding\/school\/location$/);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page).toHaveURL(/\/onboarding\/school\/location$/);

  await page.evaluate(() => window.history.back());
  await expect(page.getByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
  await expect(page).toHaveURL(/\/onboarding\/school\/location$/);
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page).toHaveURL(/\/onboarding\/school\/location$/);

  await page.getByLabel(/^Address/).fill('');
  await expect(page.getByText('All changes saved')).toBeVisible();
  await page.waitForTimeout(150);
  await page.evaluate(() => window.history.back());
  await expect(page).toHaveURL(/\/onboarding\/school\/identity$/);
  await expect(page.getByRole('dialog', { name: 'Discard unsaved changes?' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page).toHaveURL(/\/onboarding\/school\/location$/);
  await page.getByLabel(/^Address/).fill(address);
  await expect(page.getByText('Unsaved changes')).toBeVisible();

  await page.evaluate(() => window.history.back());
  await expect(page.getByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible();
  await page.getByRole('button', { name: 'Discard and leave' }).click();
  await expect(page).toHaveURL(/\/onboarding\/school\/identity$/);

  if (test.info().project.name === 'desktop-1440') {
    await runResponsiveQa(page);
  }
});

test('v1 schools redirect to the profile instead of the v2 wizard', async ({ page }) => {
  await login(page, 'e2e-school-v1@example.com');

  for (const route of [
    '/onboarding/school',
    '/onboarding/school/identity',
    '/onboarding/school?step=contact',
  ]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/school\/profile$/);
    await expect(page.getByRole('heading', { name: 'School profile', level: 1 })).toBeVisible();
  }
});
