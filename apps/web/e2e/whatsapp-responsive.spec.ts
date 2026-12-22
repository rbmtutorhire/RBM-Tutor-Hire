import { execSync } from 'node:child_process';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const password = 'E2ePassword123!';

const routes = [
  { path: '/admin/whatsapp', heading: 'WhatsApp Marketing' },
  { path: '/admin/whatsapp/contacts', heading: 'Contacts' },
  { path: '/admin/whatsapp/contacts/import', heading: 'Import contacts' },
  { path: '/admin/whatsapp/templates', heading: 'Templates' },
  { path: '/admin/whatsapp/campaigns', heading: 'Campaigns' },
  { path: '/admin/whatsapp/campaigns/new', heading: 'New broadcast' },
  { path: '/admin/whatsapp/settings', heading: 'WhatsApp settings' },
  { path: '/admin/whatsapp/accounts', heading: 'WhatsApp accounts' },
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

async function verifyRoutes(page: Page, label: string): Promise<void> {
  for (const route of routes) {
    await page.goto(route.path);
    await expect(page.getByRole('heading', { name: route.heading, level: 1 })).toBeVisible();
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
    await expect(
      page
        .getByRole('navigation', { name: 'Admin navigation' })
        .locator('[aria-current="page"]'),
    ).toBeInViewport();

    const overflow = await page.evaluate(() => {
      if (document.documentElement.scrollWidth <= window.innerWidth) {
        return [];
      }

      return Array.from(document.body.querySelectorAll<HTMLElement>('*'))
        .flatMap((element) => {
          const rect = element.getBoundingClientRect();

          if (rect.right <= window.innerWidth + 1) {
            return [];
          }

          let ancestor = element.parentElement;

          while (ancestor !== null && ancestor !== document.body) {
            const overflowX = window.getComputedStyle(ancestor).overflowX;

            if (['auto', 'scroll', 'hidden', 'clip'].includes(overflowX)) {
              return [];
            }

            ancestor = ancestor.parentElement;
          }

          return [
            `${element.tagName.toLowerCase()}.${element.className.toString().replace(/\s+/g, '.').slice(0, 80)}`,
          ];
        })
        .slice(0, 10);
    });
    expect(overflow, `${route.path} has horizontal scroll at ${label}`).toEqual([]);

    const smallTargets = await page.evaluate(() => {
      const elements = Array.from(
        document.querySelectorAll<HTMLElement>(
          'header button:not([disabled]), header a[href], main button:not([disabled]), main input:not([disabled]), main select:not([disabled]), main textarea:not([disabled]), main [role="button"]',
        ),
      );

      return elements.flatMap((element) => {
        if (element instanceof HTMLInputElement) {
          if (element.type === 'file' || element.type === 'hidden') {
            return [];
          }

          if (element.type === 'checkbox' || element.type === 'radio') {
            const labelElement = element.closest('label');

            if (labelElement !== null) {
              element = labelElement;
            }
          }
        }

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

    expect(smallTargets, `${route.path} has targets below 44px at ${label}`).toEqual([]);

    const accessibility = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(
      accessibility.violations,
      `${route.path} accessibility violations at ${label}: ${accessibility.violations
        .map((violation) => `${violation.id} (${violation.nodes.length})`)
        .join(', ')}`,
    ).toEqual([]);

    await page.screenshot({
      path: `test-results/qa/whatsapp-${route.path.split('/').pop() ?? 'home'}-${label}.png`,
      fullPage: true,
    });
  }
}

test('whatsapp admin screens stay responsive, accessible and touchable', async ({ page }) => {
  const project = test.info().project.name;

  await login(page, 'e2e-whatsapp@example.com');
  await verifyRoutes(page, project);
});

test('whatsapp admin screens stay usable at 200% zoom', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-1440', '200% zoom is covered on desktop');

  await page.setViewportSize({ width: 720, height: 450 });
  await login(page, 'e2e-whatsapp@example.com');
  await verifyRoutes(page, 'zoom-200');
});

test('template list preview stays usable at 200% zoom', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-1440', '200% zoom is covered on desktop');

  await page.setViewportSize({ width: 720, height: 450 });
  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/templates');
  await page.getByRole('button', { name: 'Preview template e2e_campaign_preview' }).click();

  const dialog = page.getByRole('dialog', { name: 'Preview: e2e_campaign_preview' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Draft your template' })).toBeVisible();
  await expect(dialog.getByText('Read-only preview')).toBeVisible();

  const overflow = await page.evaluate(() => {
    const dialogElement = document.querySelector('[role="dialog"]');
    const overlay = dialogElement?.parentElement ?? null;

    return {
      page: document.documentElement.scrollWidth > window.innerWidth,
      overlay: overlay !== null && overlay.scrollWidth > overlay.clientWidth,
    };
  });
  expect(overflow).toEqual({ page: false, overlay: false });

  const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(accessibility.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('whatsapp header keeps navigation, account menu and context usable at every breakpoint', async ({
  page,
}) => {
  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/accounts');
  await expect(page.getByRole('heading', { name: 'WhatsApp accounts', level: 1 })).toBeVisible();

  const header = page.locator('header');
  const isMobile = (page.viewportSize()?.width ?? 1440) < 640;
  await expect(header.getByRole('link', { name: /RBMTutorHire home/i })).toHaveAttribute(
    'href',
    '/admin/whatsapp',
  );

  const accountMenuTrigger = header.getByRole('button', { name: 'Account menu', exact: true });
  await expect(accountMenuTrigger).toBeVisible();
  await accountMenuTrigger.click();

  const accountPanel = header.getByRole('group', { name: 'Account', exact: true });
  await expect(accountPanel).toBeVisible();
  await expect(accountPanel.getByText('e2e-whatsapp@example.com')).toBeVisible();
  await expect(accountPanel.getByRole('link', { name: 'Back to Marketplace' })).toHaveAttribute(
    'href',
    '/admin',
  );
  await expect(accountPanel.getByRole('button', { name: 'Sign out' })).toBeVisible();

  const menuAccessibility = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa'])
    .analyze();
  expect(menuAccessibility.violations).toEqual([]);

  await page.keyboard.press('Escape');
  await expect(accountPanel).toHaveCount(0);
  await expect(accountMenuTrigger).toBeFocused();

  if (isMobile) {
    await expect(header.getByRole('combobox', { name: 'Account', exact: true })).toHaveCount(0);
    const contextTrigger = header.getByRole('button', { name: 'Change account', exact: true });
    await expect(contextTrigger).toBeVisible();
    await contextTrigger.click();

    const dialog = page.getByRole('dialog', { name: 'Account', exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: 'Account', exact: true })).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: 'Audience', exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Close context' })).toBeFocused();

    const dialogAccessibility = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(dialogAccessibility.violations).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(contextTrigger).toBeFocused();
  } else {
    await expect(header.getByRole('combobox', { name: 'Account', exact: true })).toBeVisible();
    await expect(
      header.getByRole('button', { name: 'Change account', exact: true }),
    ).toHaveCount(0);
  }
});

test('whatsapp scoped routes expose the audience selector inline or in the mobile context sheet', async ({
  page,
}) => {
  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/contacts');
  await expect(page.getByRole('heading', { name: 'Contacts', level: 1 })).toBeVisible();

  const header = page.locator('header');
  const isMobile = (page.viewportSize()?.width ?? 1440) < 640;

  if (isMobile) {
    const contextTrigger = header.getByRole('button', {
      name: 'Change account and audience',
      exact: true,
    });
    await expect(contextTrigger).toBeVisible();
    await contextTrigger.click();

    const dialog = page.getByRole('dialog', { name: 'Account and audience', exact: true });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: 'Account', exact: true })).toBeVisible();
    await expect(dialog.getByRole('combobox', { name: 'Audience', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(contextTrigger).toBeFocused();
  } else {
    await expect(header.getByRole('combobox', { name: 'Account', exact: true })).toBeVisible();
    await expect(header.getByRole('combobox', { name: 'Audience', exact: true })).toBeVisible();
    await expect(
      header.getByRole('button', { name: 'Change account and audience', exact: true }),
    ).toHaveCount(0);
  }
});

test('overview keeps health, metrics and audience breakdown usable at every breakpoint', async ({
  page,
}) => {
  const width = page.viewportSize()?.width ?? 1440;

  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp');
  await expect(page.getByRole('heading', { name: 'WhatsApp Marketing', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/account=/);

  const health = page.getByRole('region', { name: 'WhatsApp number health' });
  await expect(health.getByText(/sends used today\./)).toBeVisible();
  await expect(health.getByText(/Last checked .*IST/)).toBeVisible();
  await expect(page.getByText(/Usage \d+%/)).toHaveCount(0);

  const metrics = page
    .getByRole('list', { name: 'Account overview' })
    .getByRole('link');
  await expect(metrics).toHaveCount(4);
  const boxes = await metrics.evaluateAll((links) =>
    links.map((link) => {
      const rect = link.getBoundingClientRect();

      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    }),
  );

  if (width < 640) {
    expect(boxes[1]?.y).toBeGreaterThan((boxes[0]?.y ?? 0) + (boxes[0]?.height ?? 0) - 1);
    expect(Math.abs((boxes[1]?.x ?? 0) - (boxes[0]?.x ?? 0))).toBeLessThan(2);
    expect(boxes[0]?.height).toBeLessThan(150);
  } else if (width >= 1280) {
    expect(Math.abs((boxes[0]?.y ?? 0) - (boxes[1]?.y ?? 0))).toBeLessThan(2);
    expect(boxes[0]?.x).toBeLessThan(boxes[1]?.x ?? 0);
    expect(boxes[1]?.x).toBeLessThan(boxes[2]?.x ?? 0);
    expect(boxes[2]?.x).toBeLessThan(boxes[3]?.x ?? 0);
  } else {
    expect(Math.abs((boxes[0]?.y ?? 0) - (boxes[1]?.y ?? 0))).toBeLessThan(2);
    expect(boxes[0]?.x).toBeLessThan(boxes[1]?.x ?? 0);
    expect(boxes[2]?.y).toBeGreaterThan((boxes[0]?.y ?? 0) + (boxes[0]?.height ?? 0) - 1);
    expect(Math.abs((boxes[2]?.x ?? 0) - (boxes[0]?.x ?? 0))).toBeLessThan(2);
  }

  const audienceRegion = page.getByRole('region', { name: 'Audience breakdown' });
  await expect(audienceRegion).toBeVisible();
  const firstAudience = audienceRegion.getByRole('link').first();
  await expect(firstAudience).toContainText('Contacts');
  await expect(firstAudience).toContainText('Running campaigns');
  await expect(firstAudience).toContainText('Unread');
  const audienceHref = await firstAudience.getAttribute('href');
  expect(audienceHref).not.toBeNull();
  const audienceUrl = new URL(audienceHref ?? '', 'http://localhost:3001');
  expect(audienceUrl.pathname).toBe('/admin/whatsapp/contacts');
  expect(audienceUrl.searchParams.get('account')).toBe(
    new URL(page.url()).searchParams.get('account'),
  );
  expect(audienceUrl.searchParams.get('audience')).toBeTruthy();
  await expect(
    page.getByText(
      'Contacts, Templates, Campaigns, Inbox and Settings are available from the WhatsApp workspace.',
    ),
  ).toHaveCount(0);

  const scopedLink = audienceRegion.getByRole('link').filter({ hasText: 'E2E NEET' }).first();
  const generalLink = audienceRegion.getByRole('link').filter({ hasText: 'General' }).first();
  const scopedHref = await scopedLink.getAttribute('href');
  const generalHref = await generalLink.getAttribute('href');
  const scopedAudienceId = new URL(scopedHref ?? '', 'http://localhost:3001').searchParams.get(
    'audience',
  );
  const generalAudienceId = new URL(generalHref ?? '', 'http://localhost:3001').searchParams.get(
    'audience',
  );

  await scopedLink.click();
  await expect(page.getByRole('heading', { name: 'Contacts', level: 1 })).toBeVisible();
  await expect
    .poll(() => new URL(page.url()).searchParams.get('audience'))
    .toBe(scopedAudienceId);
  await expect(
    page.getByText('E2E Audience Contact', { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);

  await page
    .getByRole('navigation', { name: 'Admin navigation' })
    .getByRole('link', { name: 'Overview', exact: true })
    .click();
  await expect(page.getByRole('heading', { name: 'WhatsApp Marketing', level: 1 })).toBeVisible();

  await audienceRegion.getByRole('link').filter({ hasText: 'General' }).first().click();
  await expect(page.getByRole('heading', { name: 'Contacts', level: 1 })).toBeVisible();
  await expect
    .poll(() => new URL(page.url()).searchParams.get('audience'))
    .toBe(generalAudienceId);
  await expect(
    page.getByText('E2E WhatsApp Customer', { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(
    page.getByText('E2E Audience Contact', { exact: true }).filter({ visible: true }),
  ).toHaveCount(0);
});
