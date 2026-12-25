import { execSync } from 'node:child_process';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const password = 'E2ePassword123!';
const teacherEmail = 'e2e-requests-teacher@example.com';
const schoolEmail = 'e2e-requests-school@example.com';

const linkedRequirementId = '30000000-0000-4000-8000-000000000004';
const interviewRequirementId = '30000000-0000-4000-8000-000000000005';
const waitingRequestId = '40000000-0000-4000-8000-000000000001';
const linkedRequestId = '40000000-0000-4000-8000-000000000004';
const interviewRequestId = '40000000-0000-4000-8000-000000000005';

const qaViewports = [
  { name: '360', width: 360, height: 800 },
  { name: '390', width: 390, height: 844 },
  { name: '768', width: 768, height: 1024 },
  { name: '1024', width: 1024, height: 768 },
  { name: '1440', width: 1440, height: 900 },
  { name: 'zoom-200', width: 720, height: 450 },
] as const;

function requireDesktopProject(): void {
  test.skip(
    test.info().project.name !== 'desktop-1440',
    'Notifications and messaging E2E runs once on desktop-1440 and switches viewports itself',
  );
}

function resetRequestsFixture(): void {
  execSync('pnpm --filter @rbm/api exec tsx src/scripts/seed-e2e-requests.ts', {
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

async function expectNoHorizontalScroll(page: Page, label: string): Promise<void> {
  const hasHorizontalScroll = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalScroll, `${label} has horizontal scroll`).toBe(false);
}

async function expectNoAccessibilityViolations(page: Page, label: string): Promise<void> {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    result.violations,
    `${label} accessibility violations: ${result.violations
      .map((violation) => violation.id)
      .join(', ')}`,
  ).toEqual([]);
}

async function checkViewport(page: Page, label: string): Promise<void> {
  await expectNoHorizontalScroll(page, label);
  await expectNoAccessibilityViolations(page, label);
}

function notificationCards(page: Page) {
  return page.locator('main ul > li');
}

function notificationCard(page: Page, title: string) {
  return notificationCards(page).filter({
    has: page.getByRole('heading', { name: title, level: 2 }),
  });
}

test.afterAll(() => {
  resetRequestsFixture();
});

test('teacher notification bell, history, pagination, read actions and deep links work', async ({
  page,
}) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, teacherEmail);
  await page.goto('/teacher/requests');

  const bell = page.getByRole('link', { name: 'Notifications, 10 unread' });
  await expect(bell).toBeVisible();
  await expect(bell).toContainText('9+');
  await bell.click();

  await expect(page).toHaveURL('/teacher/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(notificationCards(page)).toHaveCount(20);
  await expect(
    page.getByRole('navigation', { name: 'Notification pages' }).getByText('Page 1 of 2'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();

  const firstCard = notificationCard(page, 'New teaching request');
  await expect(firstCard).toContainText('Unread');
  await expect(firstCard).toContainText('E2E Requests Mathematics');
  await expect(firstCard).toContainText('WAT234');

  const pagesNav = page.getByRole('navigation', { name: 'Notification pages' });
  await pagesNav.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(pagesNav.getByText('Page 2 of 2')).toBeVisible();
  await expect(notificationCards(page)).toHaveCount(3);
  await expect(pagesNav.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();

  await pagesNav.getByRole('button', { name: 'Previous', exact: true }).click();
  await expect(
    page.getByRole('navigation', { name: 'Notification pages' }).getByText('Page 1 of 2'),
  ).toBeVisible();

  const selectedCard = notificationCard(page, 'Application selected by school');
  await expect(selectedCard).toContainText('Unread');
  await selectedCard.getByRole('button', { name: 'Mark read' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Notification marked as read.' }),
  ).toBeVisible();
  await expect(selectedCard).toContainText('Read');
  await expect(selectedCard.getByRole('button', { name: 'Mark read' })).toHaveCount(0);
  await expect(selectedCard.getByRole('link', { name: 'Open' })).toHaveAttribute(
    'href',
    '/teacher/profile',
  );

  const nineUnreadBell = page.getByRole('link', { name: 'Notifications, 9 unread' });
  await expect(nineUnreadBell).toBeVisible();
  await expect(nineUnreadBell).toContainText('9');
  await expect(nineUnreadBell).not.toContainText('9+');

  const requestCard = notificationCard(page, 'New teaching request');
  await requestCard.getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(`/teacher/requests/${waitingRequestId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Requests Waiting' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Messages' })).toBeVisible();
  await expect(page.getByText('No messages on this request yet.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Notifications, 8 unread' })).toBeVisible();

  await page.getByRole('link', { name: 'Notifications, 8 unread' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  const openedCard = notificationCard(page, 'New teaching request');
  await expect(openedCard).toContainText('Read');
  await expect(openedCard.getByRole('link', { name: 'Open' })).toHaveAttribute(
    'href',
    `/teacher/requests/${waitingRequestId}`,
  );

  await page.getByRole('button', { name: 'Mark all read' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: '8 notifications marked as read.' }),
  ).toBeVisible();
  const clearedBell = page.getByRole('link', { name: 'Notifications', exact: true });
  await expect(clearedBell).toBeVisible();
  await expect(clearedBell.locator('span')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mark all read' })).toBeDisabled();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark all read' })).toBeDisabled();
  await expect(notificationCard(page, 'New teaching request')).toContainText('Read');
  await expect(notificationCard(page, 'Application selected by school')).toContainText('Read');
});

test('school notification history supports deep links, exact badge counts and mark read', async ({
  page,
}) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, schoolEmail);
  await page.goto('/school');

  const bell = page.getByRole('link', { name: 'Notifications, 2 unread' });
  await expect(bell).toBeVisible();
  await expect(bell).toContainText('2');
  await bell.click();

  await expect(page).toHaveURL('/school/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(notificationCards(page)).toHaveCount(3);

  const readCard = notificationCard(page, 'School verification result');
  await expect(readCard).toContainText('Read');
  await expect(readCard.getByRole('link', { name: 'Open' })).toHaveAttribute(
    'href',
    '/school/profile',
  );

  const candidateCard = notificationCard(page, 'Candidate shared');
  await expect(candidateCard).toContainText('Unread');
  await candidateCard.getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(
    `/school/requirements/${linkedRequirementId}/candidates/${linkedRequestId}`,
  );
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Requests Teacher' })).toBeVisible();
  await expect(page.getByText('No messages on this candidate yet.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Notifications, 1 unread' })).toContainText('1');

  await page.getByRole('link', { name: 'Notifications, 1 unread' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  const remainingCard = notificationCard(page, 'Teacher interview response');
  await expect(remainingCard).toContainText('Unread');
  await remainingCard.getByRole('button', { name: 'Mark read' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Notification marked as read.' }),
  ).toBeVisible();
  await expect(remainingCard).toContainText('Read');
  const clearedBell = page.getByRole('link', { name: 'Notifications', exact: true });
  await expect(clearedBell).toBeVisible();
  await expect(clearedBell.locator('span')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Notifications', exact: true })).toBeVisible();
  await expect(notificationCard(page, 'Candidate shared')).toContainText('Read');
  await expect(notificationCard(page, 'Teacher interview response')).toContainText('Read');
});

test('teacher request thread is read-only, handles mark-seen failure and persists seen state', async ({
  page,
}) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, teacherEmail);
  await page.goto(`/teacher/requests/${interviewRequestId}`);

  await expect(
    page.getByRole('heading', { level: 1, name: 'E2E Requests Interview' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Messages' })).toBeVisible();
  await expect(
    page.getByText('Admin: Your interview is confirmed for 22 Dec at 10:30 AM.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText('School: Please join the online interview 5 minutes early.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText('School: Please bring your lesson plan.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send message' })).toHaveCount(0);
  await expect(page.locator('main textarea')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mark seen' })).toHaveCount(1);

  await page.route('**/v1/messages/*/seen', async (route) => {
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'E2E simulated failure' },
      }),
    });
  });

  await page.getByRole('button', { name: 'Mark seen' }).click();
  await expect(page.getByText('Could not update the message', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark seen' })).toBeVisible();

  await page.unroute('**/v1/messages/*/seen');
  await page.getByRole('button', { name: 'Mark seen' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Message marked as seen.' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark seen' })).toHaveCount(0);
  await expect(page.getByText(/^Seen/).first()).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole('heading', { level: 1, name: 'E2E Requests Interview' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark seen' })).toHaveCount(0);
  await expect(page.getByText(/^Seen/).first()).toBeVisible();
});

test('school requirement notes and candidate thread send messages and mark seen', async ({
  page,
}) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, schoolEmail);
  await page.goto(`/school/requirements/${linkedRequirementId}`);

  await expect(
    page.getByRole('heading', { level: 1, name: 'E2E Requests In Progress' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Requirement notes' })).toBeVisible();
  await expect(
    page.getByText('Admin note: please confirm interview panel availability.', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('School note: panel confirmed for Friday.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Admin team', { exact: true })).toBeVisible();
  await expect(page.getByText('Your school', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark seen' })).toHaveCount(1);

  await page.getByRole('button', { name: 'Mark seen' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Note marked as seen.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark seen' })).toHaveCount(0);

  const noteInput = page.getByLabel('Note to admin', { exact: true });
  await expect(noteInput).toBeVisible();
  await page.getByRole('button', { name: 'Send note' }).click();
  await expect(page.getByText('Enter a message before sending.', { exact: true })).toBeVisible();

  await noteInput.fill('   ');
  await page.getByRole('button', { name: 'Send note' }).click();
  await expect(page.getByText('Enter a message before sending.', { exact: true })).toBeVisible();

  await noteInput.fill('E2E school note to admin');
  await page.getByRole('button', { name: 'Send note' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Note sent to the admin team.' }),
  ).toBeVisible();
  await expect(page.getByText('E2E school note to admin', { exact: true })).toBeVisible();
  await expect(noteInput).toHaveValue('');

  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'Requirement notes' })).toBeVisible();
  await expect(page.getByText('E2E school note to admin', { exact: true })).toBeVisible();
  await expect(page.getByText(/^Seen/).first()).toBeVisible();

  await page.goto(
    `/school/requirements/${interviewRequirementId}/candidates/${interviewRequestId}`,
  );
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Requests Teacher' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Messages' })).toBeVisible();
  await expect(
    page.getByText('Teacher: I am available for the interview at 10:30 AM.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByText('School: Please bring your lesson plan.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Your school', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark seen' })).toHaveCount(1);

  await page.getByRole('button', { name: 'Mark seen' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Message marked as seen.' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark seen' })).toHaveCount(0);

  const messageInput = page.getByLabel('Message teacher', { exact: true });
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Enter a message before sending.', { exact: true })).toBeVisible();

  await messageInput.fill('E2E candidate follow-up');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Message sent.' })).toBeVisible();
  await expect(page.getByText('E2E candidate follow-up', { exact: true })).toBeVisible();
  await expect(messageInput).toHaveValue('');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Requests Teacher' })).toBeVisible();
  await expect(page.getByText('E2E candidate follow-up', { exact: true })).toBeVisible();
});

test('blocked school can read notifications and threads but writes and mark-seen are disabled', async ({
  page,
}) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, schoolEmail);

  await page.route('**/v1/me', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as {
      success: boolean;
      data: {
        school?: Record<string, unknown>;
      };
    };

    if (body.data.school !== undefined) {
      body.data.school = {
        ...body.data.school,
        is_active: false,
        blocked_at: new Date().toISOString(),
        block_reason: 'E2E blocked reason',
      };
    }

    await route.fulfill({ response, json: body });
  });

  await page.goto('/school/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  const candidateCard = notificationCard(page, 'Candidate shared');
  await expect(candidateCard).toBeVisible();
  await candidateCard.getByRole('button', { name: 'Mark read' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Notification marked as read.' }),
  ).toBeVisible();
  await expect(candidateCard).toContainText('Read');

  await page.goto(`/school/requirements/${linkedRequirementId}`);
  await expect(
    page.getByRole('region', { name: 'School account status' }).getByRole('heading', {
      name: 'This school account is blocked',
    }),
  ).toBeVisible();
  await expect(
    page.getByText('Admin note: please confirm interview panel availability.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Messaging disabled', { exact: true })).toBeVisible();
  await expect(page.locator('#requirement-note')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Send note' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Mark seen' })).toBeDisabled();

  await page.goto(
    `/school/requirements/${interviewRequirementId}/candidates/${interviewRequestId}`,
  );
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Requests Teacher' })).toBeVisible();
  await expect(
    page.getByText('Teacher: I am available for the interview at 10:30 AM.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText('Messaging disabled', { exact: true })).toBeVisible();
  await expect(page.locator('#candidate-message')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Send message' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Mark seen' })).toBeDisabled();

  await page.setViewportSize({ width: 360, height: 800 });
  await checkViewport(page, 'blocked candidate thread at 360px');
});

test('notification history shows load and mark-read errors and recovers on retry', async ({
  page,
}) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, teacherEmail);
  await page.goto('/teacher/requests');

  let failList = true;
  await page.route(/\/v1\/notifications\?page=1&limit=20$/, async (route) => {
    if (!failList) {
      await route.continue();
      return;
    }

    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'E2E simulated list failure' },
      }),
    });
  });

  await page.getByRole('link', { name: 'Notifications, 10 unread' }).click();
  await expect(page.getByText('Could not load notifications', { exact: true })).toBeVisible();
  await expect(page.getByText('E2E simulated list failure', { exact: true })).toBeVisible();
  failList = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'New teaching request' })).toBeVisible();

  let failMarkRead = true;
  await page.route(/\/v1\/notifications\/[^/]+\/read$/, async (route) => {
    if (!failMarkRead) {
      await route.continue();
      return;
    }

    failMarkRead = false;
    await route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({
        success: false,
        error: { code: 'INTERNAL_ERROR', message: 'E2E simulated mark-read failure' },
      }),
    });
  });

  const selectedCard = notificationCard(page, 'Application selected by school');
  await selectedCard.getByRole('button', { name: 'Mark read' }).click();
  await expect(page.getByText('Could not update notifications', { exact: true })).toBeVisible();
  await expect(page.getByText('E2E simulated mark-read failure', { exact: true })).toBeVisible();
  await expect(selectedCard).toContainText('Unread');
  await expect(selectedCard.getByRole('button', { name: 'Mark read' })).toBeVisible();

  await selectedCard.getByRole('button', { name: 'Mark read' }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Notification marked as read.' }),
  ).toBeVisible();
  await expect(selectedCard).toContainText('Read');
});

test('teacher notifications and request thread pass responsive and accessibility checks', async ({
  page,
}) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, teacherEmail);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto('/teacher/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(notificationCards(page)).toHaveCount(20);

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
    await checkViewport(page, `teacher notifications at ${viewport.name}px`);
  }

  await page.setViewportSize({ width: 360, height: 800 });
  const bell = page.getByRole('link', { name: 'Notifications, 10 unread' });
  const bellBox = await bell.boundingBox();
  expect(bellBox?.width ?? 0, 'bell touch target width').toBeGreaterThanOrEqual(44);
  expect(bellBox?.height ?? 0, 'bell touch target height').toBeGreaterThanOrEqual(44);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/teacher/requests/${interviewRequestId}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'E2E Requests Interview' }),
  ).toBeVisible();
  await expect(
    page.getByText('Admin: Your interview is confirmed for 22 Dec at 10:30 AM.', {
      exact: true,
    }),
  ).toBeVisible();

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(
      page.getByRole('heading', { level: 1, name: 'E2E Requests Interview' }),
    ).toBeVisible();
    await checkViewport(page, `teacher request thread at ${viewport.name}px`);
  }
});

test('school notifications, requirement notes and candidate thread pass responsive and accessibility checks', async ({
  page,
}) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, schoolEmail);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto('/school/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  await expect(notificationCards(page)).toHaveCount(3);

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
    await checkViewport(page, `school notifications at ${viewport.name}px`);
  }

  await page.setViewportSize({ width: 360, height: 800 });
  const bell = page.getByRole('link', { name: 'Notifications, 2 unread' });
  const bellBox = await bell.boundingBox();
  expect(bellBox?.width ?? 0, 'school bell touch target width').toBeGreaterThanOrEqual(44);
  expect(bellBox?.height ?? 0, 'school bell touch target height').toBeGreaterThanOrEqual(44);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/school/requirements/${linkedRequirementId}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'E2E Requests In Progress' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Requirement notes' })).toBeVisible();

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(
      page.getByRole('heading', { level: 1, name: 'E2E Requests In Progress' }),
    ).toBeVisible();
    await checkViewport(page, `school requirement notes at ${viewport.name}px`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(
    `/school/requirements/${interviewRequirementId}/candidates/${interviewRequestId}`,
  );
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Requests Teacher' })).toBeVisible();
  await expect(
    page.getByText('Teacher: I am available for the interview at 10:30 AM.', {
      exact: true,
    }),
  ).toBeVisible();

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(
      page.getByRole('heading', { level: 1, name: 'E2E Requests Teacher' }),
    ).toBeVisible();
    await checkViewport(page, `school candidate thread at ${viewport.name}px`);
  }
});
