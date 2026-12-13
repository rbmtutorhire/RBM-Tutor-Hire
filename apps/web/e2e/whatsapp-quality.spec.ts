import { execSync } from 'node:child_process';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const password = 'E2ePassword123!';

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

async function openCampaign(page: Page, name: string): Promise<void> {
  await page.goto('/admin/whatsapp/campaigns');
  await page.getByLabel('Search by campaign name').fill(name);
  const link = page.getByRole('link', { name, exact: true });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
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

test('inbox hides templates with dynamic URL buttons', async ({ page }) => {
  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/inbox');
  await page
    .getByRole('button', { name: /Open conversation with E2E WhatsApp Closed/ })
    .click();
  await expect(page.getByRole('heading', { name: 'E2E WhatsApp Closed' })).toBeVisible();

  const picker = page.getByLabel('Approved template');
  await picker.scrollIntoViewIfNeeded();
  await picker.click();
  await expect(page.getByText(/e2e_inbox_plain/)).toBeVisible();
  await expect(page.getByText(/e2e_inbox_dynamic_url/)).toHaveCount(0);
  await expect(
    page.getByText('Templates with dynamic URL buttons are sent from a campaign.'),
  ).toBeVisible();

  await expectNoHorizontalScroll(page, 'inbox template picker');
  await expectNoAccessibilityViolations(page, 'inbox template picker');
});

test('inbox contact details shows profile, tags and campaign history', async ({ page }) => {
  const isDesktop = (page.viewportSize()?.width ?? 0) >= 1280;

  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/inbox');
  await page
    .getByRole('button', { name: /Open conversation with E2E WhatsApp Closed/ })
    .click();
  await expect(page.getByRole('heading', { name: 'E2E WhatsApp Closed' })).toBeVisible();

  if (!isDesktop) {
    await page.getByRole('button', { name: 'Open contact details' }).click();
  }

  const panel = isDesktop
    ? page.getByRole('complementary', { name: 'Contact details' })
    : page.getByRole('dialog', { name: 'Contact details' });

  await expect(panel).toBeVisible();
  await expect(panel.getByText('E2E WhatsApp Closed')).toBeVisible();
  await expect(panel.getByText('+919900009998').first()).toBeVisible();
  await expect(panel.getByText('e2e.closed@example.com')).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Tags' })).toBeVisible();
  await expect(panel.getByText('retry-test')).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Notes' })).toBeVisible();
  await expect(panel.getByText('No notes available.')).toBeVisible();
  await expect(panel.getByText('Marketing opt-in')).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Campaign history' })).toBeVisible();
  await expect(panel.getByText('failed', { exact: true }).first()).toBeVisible();

  await expectNoHorizontalScroll(page, 'inbox contact details');
  await expectNoAccessibilityViolations(page, 'inbox contact details');
  await page.screenshot({
    path: `test-results/qa/whatsapp-contact-details-${test.info().project.name}.png`,
    fullPage: true,
  });

  if (!isDesktop) {
    await panel.getByRole('button', { name: 'Close contact details' }).click();
    await expect(panel).toHaveCount(0);
  }
});

test('inbox contact tags dialog assigns a new tag', async ({ page }) => {
  const isDesktop = (page.viewportSize()?.width ?? 0) >= 1280;
  const tag = `qa-${test.info().project.name}`;

  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/inbox');
  await page
    .getByRole('button', { name: /Open conversation with E2E WhatsApp Customer/ })
    .click();
  await expect(page.getByRole('heading', { name: 'E2E WhatsApp Customer' })).toBeVisible();

  if (!isDesktop) {
    await page.getByRole('button', { name: 'Open contact details' }).click();
  }

  const panel = isDesktop
    ? page.getByRole('complementary', { name: 'Contact details' })
    : page.getByRole('dialog', { name: 'Contact details' });

  await panel.getByRole('button', { name: 'Edit', exact: true }).click();
  const dialog = page.getByRole('dialog', {
    name: 'Assign tags to E2E WhatsApp Customer',
  });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Currently assigned')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Manage tags' })).toBeVisible();

  await dialog.getByLabel('Add tags').fill(tag);
  await dialog.getByLabel('Add tags').press('Enter');
  await expect(dialog.getByText(tag, { exact: true })).toBeVisible();

  await expectNoAccessibilityViolations(page, 'contact tags dialog');
  await page.screenshot({
    path: `test-results/qa/whatsapp-contact-tags-${test.info().project.name}.png`,
    fullPage: true,
  });

  await dialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(panel.getByText(tag, { exact: true })).toBeVisible();
});

test('campaign detail shows both retry states', async ({ page }) => {
  await login(page, 'e2e-whatsapp@example.com');

  await openCampaign(page, 'E2E Retry Ready');
  await expect(page.getByRole('button', { name: 'Retry failed' })).toBeVisible();
  await expect(page.getByText('Failed recipients already retried')).toHaveCount(0);

  await expectNoHorizontalScroll(page, 'campaign retry ready');
  await expectNoAccessibilityViolations(page, 'campaign retry ready');

  await openCampaign(page, 'E2E Retry Exhausted');
  await expect(page.getByText('Failed recipients already retried')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry failed' })).toHaveCount(0);

  await expectNoHorizontalScroll(page, 'campaign retry exhausted');
  await expectNoAccessibilityViolations(page, 'campaign retry exhausted');
});
