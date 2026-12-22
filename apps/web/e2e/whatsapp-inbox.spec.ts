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

test('whatsapp inbox notes and media stay usable at every breakpoint', async ({ page }) => {
  const project = test.info().project.name;

  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/inbox');
  await page.getByRole('button', { name: /Open conversation with E2E WhatsApp Customer/ }).click();
  await expect(page.getByRole('heading', { name: 'E2E WhatsApp Customer' })).toBeVisible();

  const chat = page.locator('.wa-chat-background');
  await expect(chat).toBeVisible();
  await expect(chat).toHaveCSS('background-color', 'rgb(239, 234, 226)');
  await expect(chat.getByText('Can you share the fee details?').locator('..')).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  );
  await expect(
    chat.getByText('Yes, I am sending the current fee sheet now.').locator('..'),
  ).toHaveCSS('background-color', 'rgb(217, 253, 211)');

  await page.getByRole('tab', { name: /Notes/ }).click();
  await expect(page.getByLabel('Internal note')).toBeVisible();
  await page.getByLabel('Internal note').fill(`E2E note ${project} ${Date.now()}`);
  await page.getByRole('button', { name: 'Add note' }).click();
  await expect(page.getByText(`E2E note ${project}`, { exact: false })).toBeVisible();

  await page.getByRole('tab', { name: /Messages/ }).click();
  await expect(page.getByText('Download failed')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry download' })).toBeVisible();

  for (const viewport of qaViewports) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('heading', { name: 'E2E WhatsApp Customer' })).toBeVisible();

    const hasHorizontalScroll = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    expect(hasHorizontalScroll, `${viewport.name}px has horizontal scroll`).toBe(false);

    const messagesAccessibility = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(
      messagesAccessibility.violations,
      `${viewport.name}px messages accessibility violations: ${messagesAccessibility.violations
        .map((violation) => violation.id)
        .join(', ')}`,
    ).toEqual([]);

    await page.getByRole('tab', { name: /Notes/ }).click();
    await expect(page.getByLabel('Internal note')).toBeVisible();

    const notesAccessibility = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(
      notesAccessibility.violations,
      `${viewport.name}px notes accessibility violations: ${notesAccessibility.violations
        .map((violation) => violation.id)
        .join(', ')}`,
    ).toEqual([]);

    await page.screenshot({
      path: `test-results/qa/whatsapp-inbox-${viewport.name}.png`,
      fullPage: true,
    });

    await page.getByRole('tab', { name: /Messages/ }).click();
  }
});
