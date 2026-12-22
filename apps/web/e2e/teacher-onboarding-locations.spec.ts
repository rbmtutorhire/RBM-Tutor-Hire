import { execSync } from 'node:child_process';

import { expect, test, type Page } from '@playwright/test';

const password = 'E2ePassword123!';
const teacherEmail = 'e2e-teacher@example.com';
const launchedDistrict = 'E2E Launched District';
const unlaunchedDistrict = 'E2E Unlaunched District';
const unlaunchedPincode = '110098';

async function login(page: Page): Promise<void> {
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
    { email: teacherEmail, password },
  );

  if (!result.ok) {
    throw new Error(`E2E login failed for ${teacherEmail}: ${result.status} ${result.body}`);
  }

  await page.goto('/onboarding/teacher/locations');
  await expect(page.getByRole('button', { name: 'Sign out' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Commute districts', level: 1 })).toBeVisible();
}

test('teacher onboarding locations validates address and PIN, hides unlaunched districts and scrolls errors', async ({
  page,
}) => {
  await login(page);

  const hasHorizontalScroll = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalScroll).toBe(false);

  const search = page.getByPlaceholder('Search by district or state');

  await search.fill(unlaunchedDistrict);
  await expect(page.getByText(/No districts match/)).toBeVisible();
  await expect(page.getByRole('checkbox', { name: unlaunchedDistrict })).toHaveCount(0);

  await search.fill(launchedDistrict);
  const launchedCheckbox = page.getByRole('checkbox', { name: launchedDistrict, exact: true });
  await expect(launchedCheckbox).toBeVisible();
  await launchedCheckbox.check();
  await expect(page.getByRole('button', { name: `Remove ${launchedDistrict}` })).toBeVisible();
  await expect(page.getByText('1 of 10 selected.')).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page.getByText('Enter your home address.')).toBeVisible();
  await expect(page.locator('#locations-validation-error')).toBeInViewport();

  await page.getByLabel(/^Address/).fill('12 E2E Street');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button', { name: 'Save and continue' }).click();
  await expect(page.getByText('Enter the 6-digit home PIN.')).toBeVisible();
  await expect(page.locator('#locations-validation-error')).toBeInViewport();

  const pincode = page.getByLabel(/Home PIN code/);
  await pincode.fill('000000');
  await pincode.blur();
  await expect(page.locator('#home-pincode-error')).toHaveText(
    "We couldn't find PIN code 000000. Check the 6 digits and try again.",
  );

  await pincode.fill(unlaunchedPincode);
  await pincode.blur();
  await expect(page.locator('#home-pincode-hint')).toHaveText(
    `We are not launched in ${unlaunchedDistrict} yet.`,
  );
  await expect(page.getByText('1 of 10 selected.')).toBeVisible();
  await expect(page.getByRole('button', { name: `Remove ${unlaunchedDistrict}` })).toHaveCount(0);
});

test('teacher onboarding locations fits mobile widths without horizontal scroll', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Run the viewport sweep once.');

  await login(page);

  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('heading', { name: 'Commute districts', level: 1 })).toBeVisible();
    await expect(page.getByLabel(/^Address/)).toBeVisible();
    await expect(page.getByLabel(/Home PIN code/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save and continue' })).toBeVisible();

    const hasHorizontalScroll = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalScroll, `${width}px has horizontal scroll`).toBe(false);

    await page.screenshot({
      path: `test-results/qa/teacher-locations-${width}.png`,
      fullPage: true,
    });
  }
});
