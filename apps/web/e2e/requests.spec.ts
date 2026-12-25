import { execSync } from 'node:child_process';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const password = 'E2ePassword123!';
const adminEmail = 'e2e-requests-admin@example.com';
const teacherEmail = 'e2e-requests-teacher@example.com';
const schoolName = 'E2E Requests School';

const waitingRequestId = '40000000-0000-4000-8000-000000000001';
const rejectedRequestId = '40000000-0000-4000-8000-000000000003';
const interviewRequestId = '40000000-0000-4000-8000-000000000005';
const joinedRequestId = '40000000-0000-4000-8000-000000000006';
const closedBeforeReplyRequestId = '40000000-0000-4000-8000-000000000008';

const titles = {
  waiting: 'E2E Requests Waiting',
  interested: 'E2E Requests Interested',
  rejected: 'E2E Requests Not Interested',
  linked: 'E2E Requests In Progress',
  interview: 'E2E Requests Interview',
  joined: 'E2E Requests Joined',
  sendable: 'E2E Requests Sendable',
  expired: 'E2E Requests Expired',
  closedBeforeReply: 'E2E Requests Closed Before Reply',
} as const;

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

function resetRequestsFixture(): void {
  execSync('pnpm --filter @rbm/api exec tsx src/scripts/seed-e2e-requests.ts', {
    cwd: process.cwd(),
    stdio: 'ignore',
  });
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

function isMobileViewport(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1440) < 768;
}

async function expectAdminAccountMenu(page: Page): Promise<void> {
  const trigger = page.getByRole('button', { name: 'Account menu' });
  await expect(trigger).toBeVisible();
  await trigger.click();
  const menu = page.getByRole('group', { name: 'Account' });
  await expect(menu.getByRole('link', { name: 'WhatsApp Marketing' })).toBeVisible();
  await expect(menu.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
}

test('admin request board shows fixture pipeline and filters', async ({ page }) => {
  await login(page, adminEmail);
  await page.goto('/admin/requests');
  await expectAdminAccountMenu(page);
  await expect(
    page.getByRole('heading', { name: 'Requests and pipeline', level: 1 }),
  ).toBeVisible();

  const board = page.getByRole('region', { name: 'Requests pipeline board' });
  await expect(board).toBeVisible();
  await expect(board.locator('section[aria-labelledby^="pipeline-column-"]')).toHaveCount(11);
  await expect(page.getByText(/Showing \d+ of \d+ matching requests?\./)).toBeVisible();

  for (const title of [
    titles.waiting,
    titles.interested,
    titles.rejected,
    titles.linked,
    titles.interview,
    titles.joined,
  ]) {
    await expect(board.getByText(title, { exact: true })).toBeVisible();
  }
  await expect(board.getByText(schoolName, { exact: true }).first()).toBeVisible();
  await expect(board.getByText(titles.sendable, { exact: true })).toHaveCount(0);

  const sendButton = page.getByRole('button', { name: 'Send request' });
  await sendButton.click();
  const sendDialog = page.getByRole('dialog', { name: 'Send request' });
  await expect(sendDialog).toBeVisible();
  await expectNoHorizontalScroll(page, 'send request sheet');

  if (isMobileViewport(page)) {
    const box = await sendDialog.boundingBox();
    const viewportHeight = page.viewportSize()?.height ?? 0;
    expect(box?.height ?? 0, 'send request sheet should be full-height on mobile').toBeGreaterThan(
      viewportHeight * 0.85,
    );
  }

  await sendDialog.getByRole('button', { name: 'Close filters' }).click();
  await expect(sendDialog).toHaveCount(0);

  if (isMobileViewport(page)) {
    await page.getByRole('button', { name: 'Filters' }).click();
  }
  const filterScope = isMobileViewport(page)
    ? page.getByRole('dialog', { name: 'Filters' })
    : page.locator('main');

  const statusInput = filterScope.locator('#admin-request-filter-status');
  await statusInput.click();
  await statusInput.fill('Interested');
  await page.getByRole('option', { name: 'Interested', exact: true }).click();

  if (isMobileViewport(page)) {
    await filterScope.getByRole('button', { name: 'Done' }).click();
  }

  await expect(
    page.getByText(/Filtered by|Showing \d+ of \d+ matching requests?\./).first(),
  ).toBeVisible();
  await expect(board.getByText(titles.interested, { exact: true })).toBeVisible();
  await expect(board.getByText(titles.waiting, { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(board.getByText(titles.waiting, { exact: true })).toBeVisible();

  await expectNoHorizontalScroll(page, 'admin requests');
  await expectNoAccessibilityViolations(page, 'admin requests');
});

test('admin bulk source applies requirement and state-scoped district defaults', async ({
  page,
}) => {
  resetRequestsFixture();
  await login(page, adminEmail);
  await page.goto('/admin/requirements');
  await expectAdminAccountMenu(page);

  const usesRequirementCards = (page.viewportSize()?.width ?? 1440) < 1024;
  const requirementRow = usesRequirementCards
    ? page.locator('div.rounded-card:visible').filter({ hasText: titles.sendable }).first()
    : page.locator('tr').filter({ hasText: titles.sendable }).first();
  const initialTeacherRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return url.pathname === '/v1/admin/teachers' && url.searchParams.has('district_ids');
  });

  await requirementRow.getByRole('button', { name: 'Bulk source' }).click();
  const dialog = page.getByRole('dialog', { name: 'Bulk source teachers' });
  await expect(dialog).toBeVisible();

  const initialRequest = await initialTeacherRequest;
  const initialUrl = new URL(initialRequest.url());
  expect(initialUrl.searchParams.getAll('district_ids')).toEqual([
    '10000000-0000-4000-8000-000000000007',
  ]);
  expect(initialUrl.searchParams.get('approval_status')).toBe('approved');

  await expect(dialog.locator('#bulk-source-requirement')).toHaveValue(
    `${titles.sendable} - E2E Requests Class 10 - E2E Requests Mathematics`,
  );
  await expect(dialog.locator('#bulk-source-teacher-state')).toHaveValue('E2E Requests State');
  const districtTrigger = dialog.locator('#bulk-source-teacher-districts');
  await expect(districtTrigger).toBeEnabled();
  await expect(districtTrigger).toContainText('E2E Requests District');

  await districtTrigger.click();
  const districtCheckbox = dialog.getByRole('checkbox', { name: 'E2E Requests District' });
  await expect(districtCheckbox).toBeChecked();
  await districtCheckbox.uncheck();
  await expect(districtTrigger).toContainText('All districts');
  await expect(districtTrigger).toHaveAttribute('aria-expanded', 'true');
  await districtTrigger.click();
  await expect(districtTrigger).toHaveAttribute('aria-expanded', 'false');

  const stateInput = dialog.locator('#bulk-source-teacher-state');
  await stateInput.click();
  await stateInput.fill('All states');
  await page.getByRole('option', { name: 'All states', exact: true }).click();
  await expect(districtTrigger).toBeDisabled();
  await expect(districtTrigger).toContainText('Select a state first');
  await expect(dialog.getByText('Select a state first.', { exact: true }).first()).toBeVisible();

  await stateInput.click();
  await stateInput.fill('E2E Requests State');
  await page.getByRole('option', { name: 'E2E Requests State', exact: true }).click();
  await expect(districtTrigger).toBeEnabled();
  await expect(districtTrigger).toContainText('All districts');

  await dialog.getByRole('button', { name: 'Reset to requirement match' }).click();
  await expect(districtTrigger).toContainText('E2E Requests District');

  const experienceInput = dialog.locator('#bulk-source-experience');
  const experienceRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname === '/v1/admin/teachers' &&
      url.searchParams.has('experience_level_id') &&
      url.searchParams.has('district_ids')
    );
  });
  await experienceInput.click();
  await expect(page.getByRole('option', { name: 'Fresher (less than 1 year)' })).toBeVisible();
  await page.getByRole('option', { name: '1–2 years', exact: true }).click();
  await expect(experienceInput).toHaveValue('1–2 years');
  const experienceUrl = new URL((await experienceRequest).url());
  expect(experienceUrl.searchParams.get('experience_level_id')).toMatch(/^[0-9a-f-]{36}$/);

  await expectNoHorizontalScroll(page, 'bulk source sheet');
  await expectNoAccessibilityViolations(page, 'bulk source sheet');
  await dialog.getByRole('button', { name: 'Close bulk source' }).click();
  await expect(dialog).toHaveCount(0);
});

test('teacher requests, detail and responses show seeded states', async ({ page }) => {
  await login(page, teacherEmail);
  await page.goto('/teacher/requests');
  await expect(page.getByRole('button', { name: 'Sign out' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Teaching requests', level: 1 })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Waiting for your reply', level: 2 }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: titles.waiting, level: 3 })).toBeVisible();

  for (const title of [
    titles.interested,
    titles.rejected,
    titles.linked,
    titles.interview,
    titles.joined,
  ]) {
    await expect(page.getByRole('heading', { name: title })).toHaveCount(0);
  }
  await expect(
    page.getByRole('heading', { name: 'Closed without a reply', level: 2 }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: titles.expired, level: 3 })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: titles.closedBeforeReply, level: 3 }),
  ).toBeVisible();
  await expect(page.getByText(/Reason:\s*Requirement withdrawn by school/)).toBeVisible();
  await expect(page.getByText('EXP234', { exact: true })).toHaveCount(0);
  await expect(page.getByText('CLS234', { exact: true })).toHaveCount(0);
  await expect(page.getByText(schoolName, { exact: true })).toHaveCount(0);
  await expectNoHorizontalScroll(page, 'teacher requests');
  await expectNoAccessibilityViolations(page, 'teacher requests');

  await page.goto('/teacher/responses');
  await expect(page.getByRole('heading', { name: 'My responses', level: 1 })).toBeVisible();
  await expect(page.locator('#response-tab-all')).toHaveText(/All\s*5/);
  await expect(page.locator('#response-tab-interested')).toHaveText(/Interested\s*1/);
  await expect(page.locator('#response-tab-not_interested')).toHaveText(/Not interested\s*1/);
  await expect(page.locator('#response-tab-later')).toHaveText(/Later\s*3/);
  await expect(page.locator('#response-tab-waiting')).toHaveCount(0);

  for (const title of [titles.waiting, titles.expired, titles.closedBeforeReply]) {
    await expect(page.getByRole('heading', { name: title })).toHaveCount(0);
  }
  for (const title of [
    titles.interested,
    titles.rejected,
    titles.linked,
    titles.interview,
    titles.joined,
  ]) {
    await expect(page.getByRole('heading', { name: title, level: 2 })).toBeVisible();
  }
  await expect(page.getByText('NTR234', { exact: true })).toHaveCount(0);

  await page.locator('#response-tab-interested').click();
  await expect(page.getByText('Filtered by Interested: showing 1 of 5 responses.')).toBeVisible();
  await expect(page.getByRole('heading', { name: titles.interested, level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: titles.waiting, level: 2 })).toHaveCount(0);

  await page.locator('#response-tab-interested').press('ArrowRight');
  await expect(page.locator('#response-tab-not_interested')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.locator('#response-tab-not_interested')).toBeFocused();
  await expect(
    page.getByText('Filtered by Not interested: showing 1 of 5 responses.'),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: titles.rejected, level: 2 })).toBeVisible();

  await page.locator('#response-tab-not_interested').press('End');
  await expect(page.locator('#response-tab-later')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Filtered by Later: showing 3 of 5 responses.')).toBeVisible();
  await expect(page.getByRole('heading', { name: titles.interview, level: 2 })).toBeVisible();
  await expect(page.getByText(/Interview 22 Dec 2026 at 10:30 AM · Online/)).toBeVisible();

  await expectNoHorizontalScroll(page, 'teacher responses');
  await expectNoAccessibilityViolations(page, 'teacher responses');

  await page.goto(`/teacher/requests/${waitingRequestId}`);
  await expect(page.getByRole('heading', { name: titles.waiting, level: 1 })).toBeVisible();
  await expect(page.getByText('Waiting for your reply', { exact: true })).toBeVisible();
  await expect(page.getByText('School hidden until joined.', { exact: true })).toBeVisible();
  await expect(page.getByText(schoolName, { exact: true })).toHaveCount(0);
  await expect(page.getByText('WAT234', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copy short code WAT234' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'YES, I am interested' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'NO, not interested' })).toBeVisible();
  await expectNoHorizontalScroll(page, 'teacher request detail waiting');

  const appHeader = page.locator('header.teacher-topbar');
  await expect
    .poll(async () => appHeader.evaluate((element) => getComputedStyle(element).position))
    .not.toMatch(/^(sticky|fixed)$/);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  const headerRects = await page.evaluate(() => {
    const topbar = document.querySelector('header.teacher-topbar');
    const detailHeader = document.querySelector('main header');
    if (!topbar || !detailHeader) return null;
    const topbarRect = topbar.getBoundingClientRect();
    const detailRect = detailHeader.getBoundingClientRect();
    return { topbarBottom: topbarRect.bottom, detailTop: detailRect.top };
  });
  expect(headerRects, 'teacher header and detail header should be rendered').not.toBeNull();
  expect(headerRects!.detailTop).toBeGreaterThanOrEqual(headerRects!.topbarBottom);

  await page.goto(`/teacher/requests/${joinedRequestId}`);
  await expect(page.getByRole('heading', { name: titles.joined, level: 1 })).toBeVisible();
  await expect(page.getByText('Joined', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(schoolName, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'YES, I am interested' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'NO, not interested' })).toHaveCount(0);

  await page.goto(`/teacher/requests/${interviewRequestId}`);
  await expect(page.getByRole('heading', { name: titles.interview, level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Interview', level: 2 })).toBeVisible();
  await expect(page.getByText('22 Dec 2026', { exact: true })).toBeVisible();
  await expect(page.getByText('10:30 AM', { exact: true })).toBeVisible();
  await expect(page.getByText('Online', { exact: true })).toBeVisible();
  await expect(page.getByText('Scheduled', { exact: true })).toBeVisible();
  await expect(page.getByText(schoolName, { exact: true })).toHaveCount(0);

  await page.goto(`/teacher/requests/${rejectedRequestId}`);
  await expect(page.getByRole('heading', { name: titles.rejected, level: 1 })).toBeVisible();
  await expect(page.getByText('Not interested', { exact: true }).first()).toBeVisible();
  await expect(
    page.getByText('You answered NO. This request is closed for you, with no penalty.'),
  ).toBeVisible();
  await expect(page.getByText('You', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'YES, I am interested' })).toHaveCount(0);

  await page.goto(`/teacher/requests/${closedBeforeReplyRequestId}`);
  await expect(
    page.getByRole('heading', { name: titles.closedBeforeReply, level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Request outcome', level: 2 })).toBeVisible();
  await expect(
    page.getByText('This request closed before you replied. It cannot be answered now.'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'YES, I am interested' })).toHaveCount(0);

  await page.goto('/teacher/requests/99999999-9999-4999-8999-999999999999');
  await expect(page.getByText('Request not found', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to requests' })).toBeVisible();
});

test('admin can send a request and teacher can respond and track responses', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Mutating flow runs once.');

  resetRequestsFixture();
  await login(page, adminEmail);
  await page.goto('/admin/requests');
  await expectAdminAccountMenu(page);

  await page.getByRole('button', { name: 'Send request' }).click();
  const sendDialog = page.getByRole('dialog', { name: 'Send request' });
  await expect(sendDialog).toBeVisible();
  const requirementInput = sendDialog.locator('#send-request-requirement');
  const teacherInput = sendDialog.locator('#send-request-teacher');
  await expect(requirementInput).toBeEnabled();
  await expect(teacherInput).toBeDisabled();

  await sendDialog.getByRole('button', { name: 'Send request' }).click();
  await expect(sendDialog.getByText('Choose a requirement.')).toBeVisible();
  await expect(sendDialog.getByText('Choose a teacher.')).toBeVisible();

  await requirementInput.click();
  await requirementInput.fill(titles.sendable);
  await page.getByRole('option', { name: new RegExp(titles.sendable) }).click();
  await expect(teacherInput).toBeEnabled();

  await teacherInput.click();
  await teacherInput.fill('E2E Requests Teacher');
  await page
    .getByRole('option', { name: 'E2E Requests Teacher (E2EREQTEACHER)', exact: true })
    .click();

  await sendDialog.getByRole('button', { name: 'Send request' }).click();
  const sentToast = page.getByRole('status').filter({ hasText: 'Request sent' });
  await expect(sentToast).toBeVisible();
  await expect(sentToast).toContainText('Reply deadline');
  await expect(sendDialog).toHaveCount(0);

  const board = page.getByRole('region', { name: 'Requests pipeline board' });
  await expect(board.getByText(titles.sendable, { exact: true })).toBeVisible();

  await login(page, teacherEmail);
  await page.goto('/teacher/requests');
  await expect(page.getByRole('button', { name: 'Sign out' }).first()).toBeVisible();
  const newCard = page
    .locator('div.rounded-card')
    .filter({ has: page.getByRole('heading', { name: titles.sendable, level: 3 }) });
  await expect(newCard).toBeVisible();
  await newCard.getByRole('link', { name: 'View request' }).click();

  await expect(page.getByRole('heading', { name: titles.sendable, level: 1 })).toBeVisible();
  await expect(page.getByText('School hidden until joined.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'YES, I am interested' }).click();
  const yesDialog = page.getByRole('dialog', { name: 'Send YES response?' });
  await expect(yesDialog).toBeVisible();
  await expect(yesDialog).toContainText(titles.sendable);
  await yesDialog.getByRole('button', { name: 'Go back' }).click();
  await expect(yesDialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'YES, I am interested' })).toBeVisible();

  await page.getByRole('button', { name: 'YES, I am interested' }).click();
  await expect(yesDialog).toBeVisible();
  await yesDialog.getByRole('button', { name: 'Send YES response' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Marked interested' })).toBeVisible();
  await expect(page.getByText('Interested', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'YES, I am interested' })).toHaveCount(0);

  await page.goto(`/teacher/requests/${waitingRequestId}`);
  await expect(page.getByRole('heading', { name: titles.waiting, level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'NO, not interested' }).click();
  const noDialog = page.getByRole('dialog', { name: 'Send NO response?' });
  await expect(noDialog).toBeVisible();
  await expect(noDialog).toContainText(titles.waiting);
  await noDialog.getByRole('button', { name: 'Send NO response' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Marked not interested' })).toBeVisible();
  await expect(page.getByText('Not interested', { exact: true }).first()).toBeVisible();
  await expect(
    page.getByText('You answered NO. This request is closed for you, with no penalty.'),
  ).toBeVisible();

  await page.goto('/teacher/responses');
  await expect(page.locator('#response-tab-all')).toHaveText(/All\s*7/);
  await expect(page.locator('#response-tab-interested')).toHaveText(/Interested\s*2/);
  await expect(page.locator('#response-tab-not_interested')).toHaveText(/Not interested\s*2/);
  await expect(page.locator('#response-tab-later')).toHaveText(/Later\s*3/);
  await expect(page.locator('#response-tab-waiting')).toHaveCount(0);

  await page.locator('#response-tab-interested').click();
  await expect(page.getByRole('heading', { name: titles.interested, level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: titles.sendable, level: 2 })).toBeVisible();

  await page.locator('#response-tab-not_interested').click();
  await expect(page.getByRole('heading', { name: titles.rejected, level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: titles.waiting, level: 2 })).toBeVisible();
});
