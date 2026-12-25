import { execSync } from 'node:child_process';

import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type Locator,
  type Page,
  type Response as PlaywrightResponse,
} from '@playwright/test';

import { resolveAdminEnvironmentLabel } from '../src/lib/admin-environment';

const adminEmail = 'e2e-requests-admin@example.com';
const limitedAdminEmail = 'e2e-requests-limited@example.com';
const password = 'E2ePassword123!';

async function paginationTotal(response: PlaywrightResponse): Promise<number> {
  if (!response.ok()) {
    throw new Error(`${response.url()} failed: ${response.status()}`);
  }

  const body = (await response.json()) as {
    data?: { pagination?: { total?: number } };
  };
  const total = body.data?.pagination?.total;

  if (typeof total !== 'number') {
    throw new Error(`${response.url()} did not return a pagination total`);
  }

  return total;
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

function isMobileLayout(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1440) < 1024;
}

async function showAdminNav(page: Page): Promise<Locator> {
  if (isMobileLayout(page)) {
    await page.getByRole('button', { name: 'Open navigation' }).click();
    const dialog = page.getByRole('dialog', { name: 'Admin navigation' });
    await expect(dialog).toBeVisible();
    return dialog.getByRole('navigation', { name: 'Admin navigation' });
  }

  const nav = page.getByRole('navigation', { name: 'Admin navigation' });
  await expect(nav).toBeVisible();
  return nav;
}

async function hideAdminNav(page: Page): Promise<void> {
  if (!isMobileLayout(page)) {
    return;
  }

  const dialog = page.getByRole('dialog', { name: 'Admin navigation' });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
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

async function expectHeaderAndMainTouchTargets(page: Page, label: string): Promise<void> {
  const smallTargets = await page.evaluate(() => {
    const elements = Array.from(
      document.querySelectorAll<HTMLElement>(
        'header button:not([disabled]), header a[href], main a[href], main button:not([disabled])',
      ),
    );

    return elements.flatMap((element) => {
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);

      if (
        rect.width === 0 ||
        rect.height === 0 ||
        style.display === 'none' ||
        style.visibility === 'hidden'
      ) {
        return [];
      }

      if (rect.width >= 43.5 && rect.height >= 43.5) {
        return [];
      }

      return [
        {
          tag: element.tagName.toLowerCase(),
          text: (element.getAttribute('aria-label') ?? element.textContent ?? '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 60),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
      ];
    });
  });

  expect(smallTargets, `${label} has targets below 44px`).toEqual([]);
}

test('admin environment label resolves configured values and falls back safely', () => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Pure lookup is covered once.');

  expect(resolveAdminEnvironmentLabel('local')).toBe('Local');
  expect(resolveAdminEnvironmentLabel(' STAGING ')).toBe('Staging');
  expect(resolveAdminEnvironmentLabel('production')).toBe('Production');
  expect(resolveAdminEnvironmentLabel('qa')).toBe('qa');
  expect(resolveAdminEnvironmentLabel('  Preview  ')).toBe('Preview');
  expect(resolveAdminEnvironmentLabel('a'.repeat(24))).toBe('a'.repeat(24));
  expect(resolveAdminEnvironmentLabel('a'.repeat(25))).toBe('Admin console');
  expect(resolveAdminEnvironmentLabel(undefined)).toBe('Admin console');
  expect(resolveAdminEnvironmentLabel('')).toBe('Admin console');
  expect(resolveAdminEnvironmentLabel('   ')).toBe('Admin console');
});

test('admin shell and dashboard stay responsive, accessible and touchable', async ({ page }) => {
  const project = test.info().project.name;
  const pendingTeachersResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === 'GET' &&
      url.pathname === '/v1/admin/teachers' &&
      url.searchParams.get('approval_status') === 'pending' &&
      url.searchParams.get('page') === '1' &&
      url.searchParams.get('limit') === '1'
    );
  });
  const pendingSchoolsResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === 'GET' &&
      url.pathname === '/v1/admin/schools' &&
      url.searchParams.get('approval_status') === 'pending' &&
      url.searchParams.get('page') === '1' &&
      url.searchParams.get('limit') === '1'
    );
  });
  const openRequirementsResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === 'GET' &&
      url.pathname === '/v1/requirements' &&
      url.searchParams.get('status') === 'open' &&
      url.searchParams.get('page') === '1' &&
      url.searchParams.get('limit') === '1'
    );
  });
  const pipelineResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === 'GET' &&
      url.pathname === '/v1/admin/requests' &&
      url.searchParams.get('page') === '1' &&
      url.searchParams.get('limit') === '1'
    );
  });

  await login(page, adminEmail);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);

  const environmentBadge = page.locator('header.admin-topbar').getByTitle(/^Environment: /);
  const viewportWidth = page.viewportSize()?.width ?? 1440;
  if (viewportWidth >= 640) {
    await expect(environmentBadge).toBeVisible();
  } else {
    await expect(environmentBadge).toBeHidden();

    await page.getByRole('button', { name: 'Open navigation' }).click();
    const navDialog = page.getByRole('dialog', { name: 'Admin navigation' });
    await expect(navDialog).toBeVisible();
    await expect(navDialog.getByTitle(/^Environment: /)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(navDialog).toHaveCount(0);
  }

  const [
    pendingTeachersResponseResult,
    pendingSchoolsResponseResult,
    openRequirementsResponseResult,
    pipelineResponseResult,
  ] = await Promise.all([
    pendingTeachersResponse,
    pendingSchoolsResponse,
    openRequirementsResponse,
    pipelineResponse,
  ]);
  const expected = {
    pendingTeachers: await paginationTotal(pendingTeachersResponseResult),
    pendingSchools: await paginationTotal(pendingSchoolsResponseResult),
    openRequirements: await paginationTotal(openRequirementsResponseResult),
    pipelineTotal: await paginationTotal(pipelineResponseResult),
  };

  const summary = page.getByRole('region', { name: 'Operations summary' });
  const tiles = [
    {
      label: 'Pending teachers',
      hint: 'Awaiting review',
      value: expected.pendingTeachers,
      href: '/admin/teachers?view=pending',
    },
    {
      label: 'Pending schools',
      hint: 'Awaiting verification',
      value: expected.pendingSchools,
      href: '/admin/schools?approval=pending',
    },
    {
      label: 'Open requirements',
      hint: 'Live roles',
      value: expected.openRequirements,
      href: '/admin/requirements',
    },
    {
      label: 'Pipeline requests',
      hint: 'All stages',
      value: expected.pipelineTotal,
      href: '/admin/requests',
    },
  ] as const;

  await expect(summary.getByRole('link')).toHaveCount(tiles.length);

  for (const tile of tiles) {
    const link = summary.getByRole('link', {
      name: new RegExp(`${tile.label} ${tile.value} ${tile.hint}`),
    });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', tile.href);
  }

  await expect(
    page.getByRole('alert').filter({ hasText: 'Could not load some counts' }),
  ).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Approval queues', level: 2 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Marketplace activity', level: 2 })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Commissions and invoices', level: 2 }),
  ).toBeVisible();
  await expect(
    page.getByText('Commission and invoice tools are not enabled in this workspace yet.'),
  ).toBeVisible();
  await expect(page.locator('main').getByText('Coming later', { exact: true })).toBeVisible();

  await expectNoHorizontalScroll(page, `admin dashboard at ${project}`);
  await expectHeaderAndMainTouchTargets(page, `admin dashboard at ${project}`);
  await expectNoAccessibilityViolations(page, `admin dashboard at ${project}`);

  await page.screenshot({
    path: `test-results/qa/admin-dashboard-${project}.png`,
    fullPage: true,
  });
});

test('admin navigation routes modules and labels unbuilt areas as coming later', async ({
  page,
}) => {
  await login(page, adminEmail);
  await page.goto('/admin');

  const nav = await showAdminNav(page);
  await expect(nav.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(
    nav.getByRole('link', { name: 'Pending teachers', exact: true }),
  ).toHaveAttribute('href', '/admin/teachers?view=pending');
  await expect(nav.getByRole('link', { name: 'Teachers', exact: true })).toHaveAttribute(
    'href',
    '/admin/teachers?view=all',
  );
  await expect(nav.locator('[aria-disabled="true"]')).toHaveCount(3);
  await expect(nav.locator('[title="Commissions is coming later"]')).toBeVisible();
  await expect(nav.locator('[title="Invoices is coming later"]')).toBeVisible();
  await expect(nav.getByRole('link', { name: /Commissions/ })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: /Invoices/ })).toHaveCount(0);

  const contentButton = nav.getByRole('button', { name: 'Content', exact: true });
  await expect(contentButton).toHaveAttribute('aria-expanded', 'false');
  await contentButton.click();
  await expect(contentButton).toHaveAttribute('aria-expanded', 'true');
  await expect(nav.getByRole('link', { name: 'Master data', exact: true })).toHaveAttribute(
    'href',
    '/admin/masters',
  );
  await expect(nav.locator('[title="Terms is coming later"]')).toBeVisible();
  await expect(nav.getByRole('link', { name: /Terms/ })).toHaveCount(0);

  const notificationsButton = nav.getByRole('button', { name: 'Notifications', exact: true });
  await expect(notificationsButton).toHaveAttribute('aria-expanded', 'false');
  await notificationsButton.click();
  await expect(notificationsButton).toHaveAttribute('aria-expanded', 'true');

  for (const [label, href] of [
    ['Templates', '/admin/templates'],
    ['Channel settings', '/admin/notifications/settings'],
    ['Email delivery', '/admin/notifications/email-delivery'],
    ['Delivery failures', '/admin/notifications/deliveries'],
  ] as const) {
    await expect(nav.getByRole('link', { name: label, exact: true })).toHaveAttribute(
      'href',
      href,
    );
  }

  await expect(nav.getByRole('link', { name: 'My notifications', exact: true })).toHaveAttribute(
    'href',
    '/admin/notifications',
  );
  await expect(nav.getByRole('link', { name: 'WhatsApp Marketing', exact: true })).toHaveAttribute(
    'href',
    '/admin/whatsapp',
  );

  await hideAdminNav(page);

  const accountTrigger = page.getByRole('button', { name: 'Account menu' });
  await accountTrigger.click();
  const accountMenu = page.getByRole('group', { name: 'Account' });
  await expect(
    accountMenu.getByRole('link', { name: 'WhatsApp Marketing', exact: true }),
  ).toHaveAttribute('href', '/admin/whatsapp');
  await expect(accountMenu.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(accountTrigger).toHaveAttribute('aria-expanded', 'false');
});

test('admin notification bell, history and read actions work', async ({ page }) => {
  test.skip(
    test.info().project.name !== 'desktop-1440',
    'Admin notification history is covered once on desktop.',
  );

  await login(page, adminEmail);
  await page.goto('/admin');

  const bell = page.getByRole('link', { name: 'Notifications, 1 unread' });
  await expect(bell).toBeVisible();
  await expect(bell).toContainText('1');
  await bell.click();

  await expect(page).toHaveURL('/admin/notifications');
  await expect(page.getByRole('heading', { level: 1, name: 'Notifications' })).toBeVisible();
  const nav = await showAdminNav(page);
  await expect(
    nav.getByRole('link', { name: 'My notifications', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await hideAdminNav(page);

  const cards = page.getByRole('main').getByRole('listitem');
  await expect(cards).toHaveCount(2);

  const unreadCard = cards.filter({ hasText: 'E2E Requests Mathematics' });
  await expect(unreadCard).toContainText('Unread');
  const markReadResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === 'PATCH' &&
      url.pathname === '/v1/notifications/80000000-0000-4000-8000-000000000001/read'
    );
  });
  await unreadCard.getByRole('button', { name: 'Mark read' }).click();
  expect((await markReadResponse).ok()).toBe(true);
  await expect(unreadCard).toContainText('Read');
  await expect(page.getByRole('status').filter({ hasText: 'Notification marked as read.' })).toBeVisible();

  const clearedBell = page.getByRole('link', { name: 'Notifications', exact: true });
  await expect(clearedBell).toBeVisible();
  await expect(clearedBell.locator('span')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mark all read' })).toBeDisabled();

  const readCard = cards.filter({ hasText: 'E2E Requests Science' });
  await expect(readCard).toContainText('Read');
  await expect(readCard.getByRole('link', { name: 'Open' })).toHaveAttribute(
    'href',
    '/admin/requirements',
  );
});

test('admin shell hides unpermitted screens and blocks direct access', async ({ page }) => {
  test.skip(
    test.info().project.name !== 'desktop-1440',
    'Restricted admin permission handling is covered once on desktop.',
  );

  const whatsappRequests: string[] = [];
  const notificationRequests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/v1/admin/whatsapp')) {
      whatsappRequests.push(url.pathname);
    }
    if (url.pathname === '/v1/notifications' || url.pathname.startsWith('/v1/notifications/')) {
      notificationRequests.push(url.pathname);
    }
  });

  await login(page, limitedAdminEmail);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();

  const nav = await showAdminNav(page);
  await expect(nav.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
  await expect(nav.getByRole('link', { name: 'WhatsApp Marketing', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'My notifications', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Members', exact: true })).toHaveCount(0);
  await expect(nav.getByRole('link', { name: 'Audit log', exact: true })).toHaveCount(0);
  await hideAdminNav(page);

  const accountTrigger = page.getByRole('button', { name: 'Account menu' });
  await accountTrigger.click();
  const accountMenu = page.getByRole('group', { name: 'Account' });
  await expect(
    accountMenu.getByRole('link', { name: 'WhatsApp Marketing', exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('link', { name: /^Notifications/ })).toHaveCount(0);

  await page.goto('/admin/whatsapp');
  await expect(
    page.getByRole('heading', { name: 'You do not have access to this page' }),
  ).toBeVisible();
  expect(whatsappRequests).toEqual([]);

  await page.goto('/admin/notifications');
  await expect(
    page.getByRole('heading', { name: 'You do not have access to this page' }),
  ).toBeVisible();
  expect(notificationRequests).toEqual([]);
});

test('admin navigation keeps teacher queue views in sync with the URL', async ({ page }) => {
  test.skip(
    !['desktop-1440', 'mobile-360'].includes(test.info().project.name),
    'Teacher view URL sync is covered on desktop and mobile.',
  );

  await login(page, adminEmail);
  await page.goto('/admin/approvals');

  await expect(page).toHaveURL(/\/admin\/teachers\?view=pending$/);
  await expect(page.getByRole('heading', { name: 'Teachers', level: 1 })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pending approvals' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  let nav = await showAdminNav(page);
  await expect(
    nav.getByRole('link', { name: 'Pending teachers', exact: true }),
  ).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Teachers', exact: true }).click();

  await expect(page).toHaveURL(/\/admin\/teachers\?view=all$/);
  await expect(page.getByRole('tab', { name: 'All teachers' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('dialog', { name: 'Admin navigation' })).toHaveCount(0);

  nav = await showAdminNav(page);
  await expect(nav.getByRole('link', { name: 'Teachers', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(
    nav.getByRole('link', { name: 'Pending teachers', exact: true }),
  ).not.toHaveAttribute('aria-current', 'page');
  await hideAdminNav(page);

  await page.getByRole('tab', { name: 'Rejected' }).click();
  await expect(page).toHaveURL(/\/admin\/teachers\?view=rejected$/);
  await expect(page.getByRole('tab', { name: 'Rejected' })).toHaveAttribute(
    'aria-selected',
    'true',
  );

  nav = await showAdminNav(page);
  await expect(nav.getByRole('link', { name: 'Teachers', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await nav.getByRole('link', { name: 'Pending teachers', exact: true }).click();

  await expect(page).toHaveURL(/\/admin\/teachers\?view=pending$/);
  await expect(page.getByRole('tab', { name: 'Pending approvals' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('dialog', { name: 'Admin navigation' })).toHaveCount(0);
});

test('admin dashboard recovers when a count request fails', async ({ page }) => {
  test.skip(
    test.info().project.name !== 'desktop-1440',
    'Dashboard count error handling is covered on desktop.',
  );

  let pendingTeacherRequests = 0;

  await page.route('**/v1/admin/teachers**', async (route) => {
    const url = new URL(route.request().url());

    if (
      url.pathname === '/v1/admin/teachers' &&
      url.searchParams.get('approval_status') === 'pending'
    ) {
      pendingTeacherRequests += 1;

      if (pendingTeacherRequests <= 2) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({
            success: false,
            error: {
              code: 'INTERNAL_ERROR',
              message: 'Simulated count failure',
              request_id: '00000000-0000-4000-8000-000000000001',
            },
          }),
        });
        return;
      }
    }

    await route.fallback();
  });

  await login(page, adminEmail);
  await page.goto('/admin');

  const summary = page.getByRole('region', { name: 'Operations summary' });
  const teachersTile = summary.getByRole('link', { name: /Pending teachers/ });
  const alert = page.getByRole('alert').filter({ hasText: 'Could not load some counts' });

  await expect(teachersTile).toContainText('Unavailable');
  await expect(alert).toBeVisible();
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);

  await alert.getByRole('button', { name: 'Try again' }).click();

  await expect(alert).toHaveCount(0);
  await expect(teachersTile).not.toContainText('Unavailable');
  await expect(teachersTile).toHaveAccessibleName(/Pending teachers \d+ Awaiting review/);
  expect(pendingTeacherRequests).toBeGreaterThanOrEqual(3);
  await expectNoHorizontalScroll(page, 'admin dashboard after count recovery');
  await expectNoAccessibilityViolations(page, 'admin dashboard after count recovery');
});

test('admin dashboard stays usable at 200% zoom', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-1440', '200% zoom is covered on desktop');

  await page.setViewportSize({ width: 720, height: 450 });
  await login(page, adminEmail);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Dashboard', level: 1 })).toBeVisible();
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
  await expect(
    page.getByRole('region', { name: 'Operations summary' }).getByRole('link'),
  ).toHaveCount(4);
  await expectNoHorizontalScroll(page, 'admin dashboard at 200% zoom');

  const nav = await showAdminNav(page);
  await expect(nav.getByRole('link', { name: 'Dashboard', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await hideAdminNav(page);
  await expectNoAccessibilityViolations(page, 'admin dashboard at 200% zoom');

  await page.screenshot({
    path: 'test-results/qa/admin-dashboard-zoom-200.png',
    fullPage: true,
  });
});
