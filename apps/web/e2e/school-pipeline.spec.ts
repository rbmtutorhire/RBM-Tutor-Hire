import { execSync } from 'node:child_process';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const schoolEmail = 'e2e-requests-school@example.com';
const password = 'E2ePassword123!';
const teacherName = 'E2E Requests Teacher';

const linkedRequirementId = '30000000-0000-4000-8000-000000000004';
const interviewRequirementId = '30000000-0000-4000-8000-000000000005';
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
    'School pipeline E2E runs once on desktop-1440 and switches viewports itself',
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

function pipelineTab(page: Page, name: RegExp) {
  return page.getByRole('tab', { name });
}

function candidateLink(page: Page, name = teacherName) {
  return page.getByRole('link', { name: `Open candidate: ${name}` });
}

test.afterAll(() => {
  resetRequestsFixture();
});

test('school pipeline full flow reaches joined and settles in Joined tab', async ({ page }) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, schoolEmail);

  await page.goto(`/school/requirements/${linkedRequirementId}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'E2E Requests In Progress' }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'School account status' }).getByRole('heading', {
      name: 'School verified',
    }),
  ).toBeVisible();
  await expect(pipelineTab(page, /^Candidates:\s*1 candidate$/)).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(pipelineTab(page, /^Joined:\s*0 candidates$/)).toBeVisible();
  await expect(candidateLink(page)).toBeVisible();

  await candidateLink(page).click();
  await expect(page).toHaveURL(
    `/school/requirements/${linkedRequirementId}/candidates/${linkedRequestId}`,
  );
  await expect(page.getByRole('heading', { level: 1, name: teacherName })).toBeVisible();
  await expect(page.getByText('Placement profile', { exact: true })).toBeVisible();
  await expect(page.getByText('Verified teacher', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Not specified', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('No messages on this candidate yet.', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Select candidate' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Candidate selected' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Schedule interview' })).toBeVisible();
  await expect(page.getByText('Selected', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Schedule interview' }).click();
  const scheduleDialog = page.getByRole('dialog', { name: 'Schedule interview' });
  await expect(scheduleDialog).toBeVisible();

  await scheduleDialog.getByLabel('Date', { exact: true }).fill('2026-12-28');
  await scheduleDialog.getByLabel('Time', { exact: true }).fill('11:00');
  await scheduleDialog.getByLabel('Mode', { exact: true }).selectOption('offline');
  await scheduleDialog.getByLabel('Notes', { exact: true }).fill('Bring lesson plan');
  await scheduleDialog.getByRole('button', { name: 'Schedule interview', exact: true }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Interview scheduled' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record interview result' })).toBeVisible();
  await expect(page.getByText('28 Dec 2026', { exact: true })).toBeVisible();
  await expect(page.getByText('11:00 AM', { exact: true })).toBeVisible();
  await expect(page.getByText('In person', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Bring lesson plan', { exact: true })).toBeVisible();
  await expect(page.getByText('Interview scheduled', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Record interview result' }).click();
  const resultDialog = page.getByRole('dialog', { name: 'Record interview result' });
  await expect(resultDialog).toBeVisible();
  await resultDialog.getByRole('button', { name: 'Record result' }).click();
  await expect(
    resultDialog.getByText('Choose an interview outcome.', { exact: true }),
  ).toBeVisible();

  await resultDialog.getByRole('radio', { name: /Selected for final consideration/ }).check();
  await resultDialog
    .getByLabel('Interview feedback', { exact: true })
    .fill('Strong classroom presence');
  await resultDialog.getByRole('button', { name: 'Record result' }).click();

  await expect(
    page.getByRole('status').filter({ hasText: 'Interview result recorded' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Final select' })).toBeVisible();
  await expect(page.getByText('Strong classroom presence', { exact: true })).toBeVisible();
  await expect(page.getByText('Interview completed', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Final select' }).click();
  const finalSelectDialog = page.getByRole('dialog', {
    name: `Final select ${teacherName}?`,
  });
  await expect(finalSelectDialog).toBeVisible();
  await finalSelectDialog.getByRole('button', { name: 'Final select', exact: true }).click();

  await expect(
    page.getByRole('status').filter({ hasText: 'Candidate final selected' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark joined' })).toBeVisible();
  await expect(page.getByText('Final selected', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Mark joined' }).click();
  const joinedDialog = page.getByRole('dialog', { name: 'Mark joined' });
  await expect(joinedDialog).toBeVisible();
  await joinedDialog.getByRole('button', { name: 'Mark joined', exact: true }).click();
  await expect(joinedDialog.getByText('Choose the joining date.', { exact: true })).toBeVisible();
  await expect(
    joinedDialog.getByText('Confirm the salary before marking joined.', { exact: true }),
  ).toBeVisible();
  await expect(
    joinedDialog.getByText('Enter a first-month gross salary greater than 0.', { exact: true }),
  ).toBeVisible();

  await joinedDialog.getByLabel('Joining date', { exact: true }).fill('2026-12-30');
  await joinedDialog
    .getByRole('checkbox', { name: /I confirm the salary amount is correct/ })
    .check();
  await joinedDialog.getByLabel('First-month gross salary (INR)', { exact: true }).fill('45000');
  await joinedDialog.getByRole('button', { name: 'Mark joined', exact: true }).click();

  await expect(
    page.getByRole('status').filter({ hasText: 'Candidate marked joined' }),
  ).toBeVisible();
  await expect(
    page.getByText('Contact the admin team for any post-joining changes.', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Mark joined' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reject candidate' })).toHaveCount(0);
  await expect(page.getByText('Joined', { exact: true }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Back to pipeline' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'E2E Requests In Progress' }),
  ).toBeVisible();
  await expect(pipelineTab(page, /^Candidates:\s*0 candidates$/)).toBeVisible();
  await expect(pipelineTab(page, /^Joined:\s*1 candidate$/)).toBeVisible();

  await pipelineTab(page, /^Joined:\s*1 candidate$/).click();
  await expect(pipelineTab(page, /^Joined:\s*1 candidate$/)).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(candidateLink(page)).toBeVisible();
});

test('rejecting a candidate requires a reason and moves the card to Rejected', async ({ page }) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, schoolEmail);

  await page.goto(`/school/requirements/${linkedRequirementId}`);
  await candidateLink(page).click();
  await expect(page.getByRole('heading', { level: 1, name: teacherName })).toBeVisible();

  await page.getByRole('button', { name: 'Reject candidate' }).click();
  const rejectDialog = page.getByRole('dialog', { name: `Reject ${teacherName}?` });
  await expect(rejectDialog).toBeVisible();
  await rejectDialog.getByRole('button', { name: 'Reject candidate' }).click();
  await expect(
    rejectDialog.getByText('Enter a reason for rejecting this candidate.', { exact: true }),
  ).toBeVisible();

  await rejectDialog.getByLabel('Rejection reason', { exact: true }).fill('Role already filled');
  await rejectDialog.getByRole('button', { name: 'Reject candidate' }).click();

  await expect(page.getByRole('status').filter({ hasText: 'Candidate rejected' })).toBeVisible();
  await expect(
    page.getByText('Rejected candidates have no further school actions in this pipeline.', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reject candidate' })).toHaveCount(0);
  await expect(page.getByText('Rejected', { exact: true }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Back to pipeline' }).click();
  await expect(pipelineTab(page, /^Candidates:\s*0 candidates$/)).toBeVisible();
  await expect(pipelineTab(page, /^Rejected:\s*1 candidate$/)).toBeVisible();

  await pipelineTab(page, /^Rejected:\s*1 candidate$/).click();
  await expect(candidateLink(page)).toBeVisible();
  await expect(page.getByRole('tabpanel').getByText('Rejected', { exact: true })).toBeVisible();
});

test('reporting a no-show rejects the candidate and keeps it in Interviews', async ({ page }) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, schoolEmail);

  await page.goto(`/school/requirements/${interviewRequirementId}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'E2E Requests Interview' }),
  ).toBeVisible();
  await expect(pipelineTab(page, /^Interviews:\s*1 candidate$/)).toBeVisible();
  await expect(pipelineTab(page, /^Rejected:\s*0 candidates$/)).toBeVisible();

  await pipelineTab(page, /^Interviews:\s*1 candidate$/).click();
  await candidateLink(page).click();
  await expect(page).toHaveURL(
    `/school/requirements/${interviewRequirementId}/candidates/${interviewRequestId}`,
  );
  await expect(page.getByRole('button', { name: 'Record interview result' })).toBeVisible();

  await page.getByRole('button', { name: 'Report no-show' }).click();
  const noShowDialog = page.getByRole('dialog', {
    name: `Report no-show for ${teacherName}?`,
  });
  await expect(noShowDialog).toBeVisible();
  await noShowDialog.getByRole('button', { name: 'Report no-show', exact: true }).click();

  await expect(page.getByRole('status').filter({ hasText: 'No-show recorded' })).toBeVisible();
  await expect(
    page.getByText(
      'This candidate was marked as a no-show and is rejected. This stage is read-only.',
      {
        exact: true,
      },
    ),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Report no-show' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reject candidate' })).toHaveCount(0);
  await expect(page.getByText('No show', { exact: true }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Back to pipeline' }).click();
  await expect(pipelineTab(page, /^Interviews:\s*1 candidate$/)).toBeVisible();
  await expect(pipelineTab(page, /^Rejected:\s*0 candidates$/)).toBeVisible();

  await pipelineTab(page, /^Interviews:\s*1 candidate$/).click();
  await expect(candidateLink(page)).toBeVisible();
  await expect(
    page.getByRole('tabpanel').getByText('No show', { exact: true }).first(),
  ).toBeVisible();
});

test('blocked schools can read the pipeline and candidate but actions are disabled', async ({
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

  await page.goto(`/school/requirements/${linkedRequirementId}`);
  await expect(
    page.getByRole('region', { name: 'School account status' }).getByRole('heading', {
      name: 'This school account is blocked',
    }),
  ).toBeVisible();
  await expect(page.getByText('E2E blocked reason', { exact: true })).toBeVisible();
  await expect(candidateLink(page)).toBeVisible();

  await candidateLink(page).click();
  await expect(page.getByRole('heading', { level: 1, name: teacherName })).toBeVisible();
  await expect(
    page.getByRole('status').filter({ hasText: 'Pipeline actions are disabled' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Select candidate' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Reject candidate' })).toBeDisabled();

  await page.setViewportSize({ width: 360, height: 800 });
  await checkViewport(page, 'blocked candidate detail at 360px');
});

test('pipeline and candidate screens pass responsive and accessibility checks', async ({
  page,
}) => {
  requireDesktopProject();
  resetRequestsFixture();
  await login(page, schoolEmail);

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/school/requirements/${linkedRequirementId}`);
  await expect(
    page.getByRole('heading', { level: 1, name: 'E2E Requests In Progress' }),
  ).toBeVisible();
  await expect(candidateLink(page)).toBeVisible();

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(candidateLink(page)).toBeVisible();
    await checkViewport(page, `pipeline at ${viewport.name}px`);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(
    `/school/requirements/${interviewRequirementId}/candidates/${interviewRequestId}`,
  );
  await expect(page.getByRole('heading', { level: 1, name: teacherName })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record interview result' })).toBeVisible();

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect(page.getByRole('heading', { level: 1, name: teacherName })).toBeVisible();
    await checkViewport(page, `candidate detail at ${viewport.name}px`);
  }

  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole('button', { name: 'Record interview result' }).click();
  const resultDialog = page.getByRole('dialog', { name: 'Record interview result' });
  await expect(resultDialog).toBeVisible();
  const box = await resultDialog.boundingBox();
  const viewportHeight = page.viewportSize()?.height ?? 0;
  expect(box?.height ?? 0, 'interview sheet should be full-height on mobile').toBeGreaterThan(
    viewportHeight * 0.85,
  );
  await expectNoHorizontalScroll(page, 'interview result sheet at 360px');
  await expectNoAccessibilityViolations(page, 'interview result sheet at 360px');
  await resultDialog.getByRole('button', { name: 'Close interview result dialog' }).click();
  await expect(resultDialog).toHaveCount(0);
});
