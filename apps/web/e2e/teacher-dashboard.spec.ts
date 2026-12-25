import { execSync } from 'node:child_process';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const password = 'E2ePassword123!';
const approvedTeacherEmail = 'e2e-requests-teacher@example.com';
const draftTeacherEmail = 'e2e-teacher@example.com';
const rejectedNote = 'Add a clearer copy of your degree certificate.';

const qaViewports = [
  { name: '360', width: 360, height: 800 },
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1024', width: 1024, height: 768 },
  { name: '1440', width: 1440, height: 900 },
  { name: 'zoom-200', width: 720, height: 450 },
] as const;

function resetRequestsFixture(): void {
  execSync('pnpm --filter @rbm/api exec tsx src/scripts/seed-e2e-requests.ts', {
    cwd: process.cwd(),
    stdio: 'ignore',
  });
}

function resetDraftTeacherFixture(): void {
  execSync('pnpm --filter @rbm/api exec tsx src/scripts/seed-e2e-teacher.ts', {
    cwd: process.cwd(),
    stdio: 'ignore',
  });
}

async function login(page: Page, email: string): Promise<void> {
  execSync('pnpm --filter @rbm/api exec tsx src/scripts/reset-e2e-login-rate.ts', {
    cwd: process.cwd(),
    stdio: 'ignore',
  });
  await page.context().clearCookies();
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

interface MeOverrides {
  teacher?: Record<string, unknown>;
  user?: Record<string, unknown>;
}

async function mockMe(page: Page, overrides: () => MeOverrides): Promise<void> {
  await page.route(/\/v1\/me$/, async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      success?: boolean;
      data?: MeOverrides;
    };
    const data = body.data ?? {};
    const changes = overrides();
    data.teacher = { ...data.teacher, ...changes.teacher };
    data.user = { ...data.user, ...changes.user };
    body.data = data;
    await route.fulfill({ response, json: body });
  });
}

test('approved teacher dashboard keeps the compact summary and hides complete account checks', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Teacher dashboard audit runs once');

  resetRequestsFixture();
  await login(page, approvedTeacherEmail);
  await page.goto('/teacher');

  await expect(page.getByRole('heading', { level: 1, name: 'Teacher dashboard' })).toBeVisible();

  const statusCard = page.getByRole('region', { name: 'Teacher account status' });
  await expect(statusCard.getByRole('heading', { name: 'Profile approved' })).toBeVisible();
  await expect(statusCard.getByRole('link')).toHaveCount(1);
  await expect(statusCard.getByRole('link', { name: 'Review your profile' })).toHaveAttribute(
    'href',
    '/onboarding/teacher/review',
  );
  await expect(statusCard.getByText('Admin note')).toHaveCount(0);
  await expect(statusCard.getByRole('heading', { name: 'Next steps' })).toHaveCount(0);

  const summary = page.getByRole('region', { name: 'Teacher summary' });
  await expect(summary.getByRole('link', { name: /Awaiting reply/ })).toContainText('1');
  await expect(summary.getByRole('link', { name: /Awaiting reply/ })).toHaveAttribute(
    'href',
    '/teacher/requests',
  );
  await expect(summary.getByRole('link', { name: /Interviews/ })).toContainText('1');
  await expect(summary.getByRole('link', { name: /Interviews/ })).toHaveAttribute(
    'href',
    '/teacher/responses',
  );
  await expect(summary.getByText('Commission pending', { exact: true })).toBeVisible();
  await expect(summary.getByText('Not available yet', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Account' })).toHaveCount(0);

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(page.getByRole('heading', { level: 1, name: 'Teacher dashboard' })).toBeVisible();
    await checkViewport(page, `/teacher approved at ${viewport.name}px`);
  }
});

test('draft teacher is redirected from the dashboard to resume onboarding', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Teacher dashboard audit runs once');

  resetDraftTeacherFixture();
  await login(page, draftTeacherEmail);
  await page.goto('/teacher');

  await expect(page).toHaveURL(/\/onboarding\/teacher\/personal$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Personal details' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Teacher dashboard' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Teacher account status' })).toHaveCount(0);
  await checkViewport(page, '/onboarding/teacher draft redirect');
});

test('teacher status card maps every status to the right guidance, note and CTA', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Teacher dashboard audit runs once');

  resetRequestsFixture();
  await login(page, approvedTeacherEmail);

  let overrides: {
    teacher?: Record<string, unknown>;
    user?: Record<string, unknown>;
  } = {};
  await mockMe(page, () => overrides);

  const statusCard = page.getByRole('region', { name: 'Teacher account status' });

  overrides = {
    teacher: {
      approval_status: 'rejected',
      rejection_reason: rejectedNote,
      account_status: 'active',
      is_banned: false,
    },
    user: { profile_completed: true },
  };
  await page.goto('/teacher?state=rejected');
  await expect(statusCard.getByRole('heading', { name: 'Corrections required' })).toBeVisible();
  await expect(statusCard.getByText('Admin note', { exact: true })).toBeVisible();
  await expect(statusCard.getByText(rejectedNote)).toBeVisible();
  await expect(statusCard.getByRole('heading', { name: 'Next steps' })).toBeVisible();
  await expect(statusCard.getByRole('listitem')).toHaveCount(3);
  await expect(statusCard.getByRole('link')).toHaveCount(1);
  await expect(statusCard.getByRole('link', { name: 'Review corrections' })).toHaveAttribute(
    'href',
    '/onboarding/teacher/review#review-corrections',
  );

  overrides = {
    teacher: {
      approval_status: 'pending',
      rejection_reason: null,
      account_status: 'active',
      is_banned: false,
    },
  };
  await page.goto('/teacher?state=pending');
  await expect(statusCard.getByRole('heading', { name: 'Profile under review' })).toBeVisible();
  await expect(statusCard.getByText('Admin note')).toHaveCount(0);
  await expect(statusCard.getByRole('heading', { name: 'Next steps' })).toHaveCount(0);
  await expect(statusCard.getByRole('link')).toHaveCount(1);
  await expect(statusCard.getByRole('link', { name: 'View submitted profile' })).toHaveAttribute(
    'href',
    '/onboarding/teacher/review',
  );

  overrides = {
    teacher: {
      approval_status: 'draft',
      rejection_reason: null,
      account_status: 'active',
      is_banned: false,
    },
    user: { email_verified: true, whatsapp_verified: true, profile_completed: false },
  };
  await page.goto('/teacher?state=draft-incomplete');
  await expect(statusCard.getByRole('heading', { name: 'Profile not submitted' })).toBeVisible();
  await expect(statusCard.getByRole('link')).toHaveCount(1);
  await expect(statusCard.getByRole('link', { name: 'Continue onboarding' })).toHaveAttribute(
    'href',
    '/onboarding/teacher',
  );
  await expect(page.getByRole('heading', { level: 2, name: 'Account' })).toBeVisible();
  await expect(
    page.getByText('Finish these sign-in and contact checks for your teacher account.'),
  ).toBeVisible();
  await expect(page.getByText('Done', { exact: true })).toHaveCount(2);
  await expect(page.getByText('Pending', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Profile completed', { exact: true })).toBeVisible();

  overrides = {
    teacher: {
      approval_status: 'draft',
      rejection_reason: null,
      account_status: 'active',
      is_banned: false,
    },
    user: { email_verified: true, whatsapp_verified: true, profile_completed: true },
  };
  await page.goto('/teacher?state=draft-ready');
  await expect(statusCard.getByRole('heading', { name: 'Profile not submitted' })).toBeVisible();
  await expect(statusCard.getByRole('link')).toHaveCount(1);
  await expect(statusCard.getByRole('link', { name: 'Review and submit' })).toHaveAttribute(
    'href',
    '/onboarding/teacher/review',
  );
  await expect(page.getByRole('heading', { level: 2, name: 'Account' })).toHaveCount(0);

  overrides = {
    teacher: {
      approval_status: 'rejected',
      rejection_reason: rejectedNote,
      account_status: 'active',
      is_banned: true,
    },
  };
  await page.goto('/teacher?state=banned');
  await expect(statusCard.getByRole('heading', { name: 'Account banned' })).toBeVisible();
  await expect(statusCard.getByRole('link')).toHaveCount(0);
  await expect(statusCard.getByText('Admin note')).toHaveCount(0);

  overrides = {
    teacher: {
      approval_status: 'approved',
      rejection_reason: null,
      account_status: 'suspended',
      is_banned: false,
    },
  };
  await page.goto('/teacher?state=suspended');
  await expect(statusCard.getByRole('heading', { name: 'Account suspended' })).toBeVisible();
  await expect(statusCard.getByRole('link')).toHaveCount(0);
});

test('teacher dashboard shows incomplete account checks with mobile verification prompt', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Teacher dashboard audit runs once');

  resetRequestsFixture();
  await login(page, approvedTeacherEmail);
  await mockMe(page, () => ({
    teacher: {
      approval_status: 'approved',
      rejection_reason: null,
      account_status: 'active',
      is_banned: false,
    },
    user: { email_verified: true, whatsapp_verified: false, profile_completed: false },
  }));
  await page.goto('/teacher?state=incomplete-account');

  await expect(page.getByRole('heading', { level: 1, name: 'Teacher dashboard' })).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Teacher account status' }).getByRole('heading', {
      name: 'Profile approved',
    }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Account' })).toBeVisible();
  await expect(page.getByText('Done', { exact: true })).toHaveCount(1);
  await expect(page.getByText('Pending', { exact: true })).toHaveCount(2);
  await expect(page.getByText('Verify your mobile on WhatsApp', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Verify mobile' })).toHaveAttribute(
    'href',
    '/onboarding/teacher/mobile',
  );

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(page.getByRole('heading', { level: 2, name: 'Account' })).toBeVisible();
    await checkViewport(page, `/teacher incomplete account at ${viewport.name}px`);
  }
});

test('rejected teacher status card fits every viewport without overflow or accessibility issues', async ({
  page,
}) => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Teacher dashboard audit runs once');

  resetRequestsFixture();
  await login(page, approvedTeacherEmail);
  await mockMe(page, () => ({
    teacher: {
      approval_status: 'rejected',
      rejection_reason: rejectedNote,
      account_status: 'active',
      is_banned: false,
    },
    user: { profile_completed: true },
  }));
  await page.goto('/teacher?state=responsive-rejected');

  const statusCard = page.getByRole('region', { name: 'Teacher account status' });
  const action = statusCard.getByRole('link', { name: 'Review corrections' });

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(action).toBeVisible();
    const box = await action.boundingBox();
    expect(box?.width ?? 0, `${viewport.name} CTA width`).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0, `${viewport.name} CTA height`).toBeGreaterThanOrEqual(44);
    await checkViewport(page, `/teacher rejected at ${viewport.name}px`);
  }
});
