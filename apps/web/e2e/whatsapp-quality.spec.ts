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
  await expect(page).toHaveTitle(/Campaign/);
}

async function expectNoHorizontalScroll(page: Page, label: string): Promise<void> {
  const hasHorizontalScroll = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasHorizontalScroll, `${label} has horizontal scroll`).toBe(false);
}

async function expectNoAccessibilityViolations(page: Page, label: string): Promise<void> {
  await page.evaluate(async () => {
    const animations = document
      .getAnimations()
      .filter((animation) => animation.effect?.getTiming().iterations !== Infinity);
    await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
  });
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(
    result.violations,
    `${label} accessibility violations: ${result.violations
      .map((violation) => violation.id)
      .join(', ')}`,
  ).toEqual([]);
}

test('inbox collects dynamic URL button values for templates', async ({ page }) => {
  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/inbox');
  await page.getByRole('button', { name: /Open conversation with E2E WhatsApp Closed/ }).click();
  await expect(page.getByRole('heading', { name: 'E2E WhatsApp Closed' })).toBeVisible();

  const picker = page.getByRole('combobox', { name: 'Approved template' });
  await picker.scrollIntoViewIfNeeded();
  await picker.click();
  await expect(page.getByText(/e2e_inbox_plain/)).toBeVisible();
  await page.getByText(/e2e_inbox_dynamic_url/).click();

  const buttonValue = page.getByLabel('Button value for Open');
  const send = page.getByRole('button', { name: 'Send template' });
  await expect(buttonValue).toBeVisible();
  await expect(send).toBeDisabled();
  await buttonValue.fill('ABC123');
  await expect(page.getByText(/https:\/\/example\.com\/bookings\/ABC123/)).toBeVisible();
  await expect(send).toBeEnabled();

  await expectNoHorizontalScroll(page, 'inbox template picker');
  await expectNoAccessibilityViolations(page, 'inbox template picker');
});

test('inbox contact details shows profile, tags and campaign history', async ({ page }) => {
  const isDesktop = (page.viewportSize()?.width ?? 0) >= 1280;

  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/inbox');
  await page.getByRole('button', { name: /Open conversation with E2E WhatsApp Closed/ }).click();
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
  await page.getByRole('button', { name: /Open conversation with E2E WhatsApp Customer/ }).click();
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

test('settings dirty state enables save and restores clean state', async ({ page }) => {
  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/settings');
  await expect(page.getByRole('heading', { name: 'WhatsApp settings', level: 1 })).toBeVisible();

  const permanentTokenLink = page.getByRole('link', {
    name: 'Learn how to create a permanent token',
  });
  await expect(permanentTokenLink).toBeVisible();
  await expect(permanentTokenLink).toHaveAttribute(
    'href',
    'https://developers.facebook.com/documentation/business-messaging/whatsapp/access-tokens',
  );
  await expect(permanentTokenLink).toHaveAttribute('target', '_blank');

  const graphVersion = page.getByLabel('Graph version');
  const save = page.getByRole('button', { name: 'Save changes' });
  const original = await graphVersion.inputValue();

  await expect(save).toBeDisabled();
  await graphVersion.fill(`${original}-qa`);
  await expect(page.getByText('Unsaved changes.')).toBeVisible();
  await expect(save).toBeEnabled();

  const clearCredential = page.getByLabel('Clear stored credential').first();

  if ((await clearCredential.count()) > 0) {
    await clearCredential.check();
    await expect(page.getByText('Will be cleared on save.', { exact: false })).toBeVisible();
    await expect(save).toBeEnabled();
    await clearCredential.uncheck();
  }

  await graphVersion.fill(original);
  await expect(page.getByText('Unsaved changes.')).toHaveCount(0);
  await expect(save).toBeDisabled();

  await expectNoHorizontalScroll(page, 'settings dirty state');
  await expectNoAccessibilityViolations(page, 'settings dirty state');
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

test('campaign builder preview syncs samples and shows readiness', async ({ page }) => {
  const isDesktop = (page.viewportSize()?.width ?? 0) >= 1280;

  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/campaigns/new');
  await expect(page.getByRole('heading', { name: 'New broadcast', level: 1 })).toBeVisible();

  await page.getByLabel('Campaign name').fill(`E2E Preview ${test.info().project.name}`);
  const templatePicker = page.getByRole('combobox', { name: 'Approved template' });
  await templatePicker.click();
  await templatePicker.fill('e2e_campaign_preview');
  await page.getByRole('option', { name: /e2e_campaign_preview/ }).click();

  await page.locator('#variable-1-source').selectOption('field');
  const fieldPicker = page.locator('#variable-1-value');
  await fieldPicker.click();
  await fieldPicker.fill('Full name');
  await page.getByRole('option', { name: 'Full name', exact: true }).click();
  await page.locator('#variable-2-value').fill('December');
  await page.locator('#button-0-value').fill('FEE-42');

  const desktopPreview = page
    .locator('aside')
    .filter({ has: page.getByRole('heading', { name: 'Preview', exact: true }) });
  const sheet = page.getByRole('dialog', { name: 'Broadcast preview' });
  const scope = isDesktop ? desktopPreview : sheet;

  async function openPreview(): Promise<void> {
    if (!isDesktop) {
      await page.getByRole('button', { name: 'Preview', exact: true }).click();
    }
  }

  async function closePreview(): Promise<void> {
    if (!isDesktop) {
      await sheet.getByRole('button', { name: 'Close preview' }).click();
      await expect(sheet).toHaveCount(0);
    }
  }

  await openPreview();
  await expect(scope.getByText('Hello Asha Sharma, your December fee is ready.')).toBeVisible();
  await expect(scope.getByText('Fee reminder', { exact: true })).toBeVisible();
  await expect(scope.getByText('Reply STOP to opt out', { exact: true })).toBeVisible();
  await expect(scope.locator('figure').getByText('Open fee page', { exact: true })).toBeVisible();
  await expect(scope.getByText('See all options', { exact: true })).toBeVisible();
  await expect(scope.getByText('Pay now', { exact: true })).toHaveCount(0);
  await expect(scope.getByText('Talk to us', { exact: true })).toHaveCount(0);
  await expect(scope.getByText('Matched', { exact: true })).toHaveCount(0);
  const resolvedLink = scope.getByText('https://example.com/fees/FEE-42', { exact: true });
  await expect(resolvedLink).not.toBeVisible();
  const linksSummary = scope.locator('summary').filter({ hasText: 'Button links' });
  await expect(linksSummary).toBeVisible();
  await linksSummary.click();
  await expect(scope.getByText('Resolved targets for this sample.')).toBeVisible();
  await expect(resolvedLink).toBeVisible();

  const acknowledgementItem = scope.getByRole('button', {
    name: /Acknowledge contacts without opt-in/,
  });
  await expect(acknowledgementItem).toBeVisible();
  await expect(scope.getByText('Ready for review', { exact: true })).toHaveCount(0);

  await expectNoHorizontalScroll(page, 'campaign preview');
  await expectNoAccessibilityViolations(page, 'campaign preview');

  await acknowledgementItem.click();
  if (!isDesktop) {
    await expect(sheet).toHaveCount(0);
  }
  const acknowledgement = page.locator('#campaign-audience-acknowledgement');
  await expect(acknowledgement).toBeFocused();
  await acknowledgement.check();

  await openPreview();
  await expect(scope.getByText('Ready for review', { exact: true })).toBeVisible();

  await scope.getByRole('button', { name: 'Preview message for Rahul Verma' }).click();
  await expect(scope.getByText('Hello Rahul Verma, your December fee is ready.')).toBeVisible();
  await expect(page.getByRole('radio', { name: /Rahul Verma/ })).toBeChecked();

  await closePreview();
  await page.getByRole('radio', { name: /Meera Iyer/ }).check();
  await openPreview();
  await expect(scope.getByText('Hello Meera Iyer, your December fee is ready.')).toBeVisible();
  await expect(
    scope.getByRole('button', { name: 'Preview message for Meera Iyer' }),
  ).toHaveAttribute('aria-pressed', 'true');
  await closePreview();

  await page.getByRole('button', { name: 'Review and send', exact: true }).first().click();
  const review = page.getByRole('dialog', { name: 'Review broadcast' });
  await expect(review.getByRole('heading', { name: 'Audience and schedule' })).toBeVisible();
  await expect(review.getByText('Matched', { exact: true })).toBeVisible();
  await expect(review.getByText('Suppressed', { exact: true })).toBeVisible();
  await expect(review.getByText('Campaign', { exact: true })).toBeVisible();
  await expect(review.getByText('Template', { exact: true })).toBeVisible();
  await expect(review.getByText('Audience', { exact: true })).toBeVisible();
  await expect(review.getByText('Schedule', { exact: true })).toBeVisible();
});

test('campaign preview error blocks review until retry succeeds', async ({ page }) => {
  const isDesktop = (page.viewportSize()?.width ?? 0) >= 1280;

  await login(page, 'e2e-whatsapp@example.com');
  let failPreview = true;
  await page.route(/\/v1\/admin\/whatsapp\/campaigns\/preview(?:\?.*)?$/, async (route) => {
    if (failPreview) {
      await route.abort('failed');
      return;
    }
    await route.continue();
  });

  await page.goto('/admin/whatsapp/campaigns/new');
  await page.getByLabel('Campaign name').fill('E2E Preview Retry');
  const templatePicker = page.getByRole('combobox', { name: 'Approved template' });
  await templatePicker.click();
  await templatePicker.fill('e2e_inbox_plain');
  await page.getByRole('option', { name: /e2e_inbox_plain/ }).click();

  await expect(
    page.getByText('Audience counts unavailable', { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Review and send', exact: true }).first(),
  ).toBeDisabled();
  await expectNoAccessibilityViolations(page, 'campaign preview error');

  if (isDesktop) {
    const preview = page
      .locator('aside')
      .filter({ has: page.getByRole('heading', { name: 'Preview', exact: true }) });
    failPreview = false;
    await preview.getByRole('button', { name: 'Retry preview' }).click();
    await expect(preview.getByRole('button', { name: 'Retry preview' })).toHaveCount(0);
    await expect(preview.getByText('Your fee details are ready.')).toBeVisible();
    await expectNoHorizontalScroll(page, 'campaign preview retry');
  } else {
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Broadcast preview' });
    await expect(sheet.getByText('Audience counts unavailable', { exact: true })).toBeVisible();
    failPreview = false;
    await sheet.getByRole('button', { name: 'Retry preview' }).click();
    await expect(sheet.getByRole('button', { name: 'Retry preview' })).toHaveCount(0);
    await expect(sheet.getByText('Your fee details are ready.')).toBeVisible();
    await expectNoHorizontalScroll(page, 'campaign preview retry sheet');
    await expectNoAccessibilityViolations(page, 'campaign preview retry sheet');
  }
});

test('template builder preview is read-only with section preview actions', async ({ page }) => {
  const isDesktop = (page.viewportSize()?.width ?? 0) >= 1280;
  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/templates/new');
  await expect(page.getByRole('heading', { name: 'New template draft' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page
    .getByLabel('Name')
    .fill(`e2e_preview_${test.info().project.name.replace(/[^a-z0-9]/gi, '_')}`);
  await page
    .getByLabel('Body', { exact: true })
    .fill(`Hello {{1}},\n${Array.from({ length: 60 }, (_, index) => `Line ${index + 1}`).join('\n')}`);

  const headerAction = page.getByRole('button', { name: 'Preview header' });
  await expect(headerAction).toBeDisabled();
  await expect(page.getByText('Add a header to preview')).toBeVisible();

  const bodyAction = page.getByRole('button', { name: 'Preview body' });
  await expect(bodyAction).toBeEnabled();

  if (isDesktop) {
    await expect(page.getByText('Read-only preview')).toBeVisible();
    await expect(page.getByText('Shows current form values. Edit in the form.')).toBeVisible();
    await bodyAction.focus();
    const preview = page.getByTestId('template-preview');
    const bodyBlock = preview.getByText('Hello {{1}},');
    await expect(bodyBlock).toHaveClass(/ring-2/);
    await expect(bodyBlock).toContainText('Hello {{1}},');
    await expect(preview).not.toContainText('Asha Sharma');
    await expectNoAccessibilityViolations(page, 'template builder preview');
  } else {
    await bodyAction.click();
    const sheet = page.getByRole('dialog', { name: 'Preview: Body' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText('Hello {{1}},').filter({ visible: true })).toHaveCount(1);
    await expect(sheet).not.toContainText('Asha Sharma');
    await expectNoAccessibilityViolations(page, 'template builder preview sheet');
    await sheet.getByRole('button', { name: 'Close message preview' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }

  await expectNoHorizontalScroll(page, 'template builder preview');
});

test('template list preview opens the read-only builder page', async ({ page }) => {
  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/templates');
  await expect(page.getByRole('heading', { name: 'Templates' })).toBeVisible();

  const previewAction = page.getByRole('button', {
    name: 'Preview template e2e_campaign_preview',
  });
  await expect(previewAction).toBeVisible();
  await previewAction.click();

  const dialog = page.getByRole('dialog', { name: 'Preview: e2e_campaign_preview' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Draft your template' })).toBeVisible();
  await expect(dialog.getByText('Category: Utility. Type: With buttons.')).toBeVisible();
  await expect(dialog.getByText('Read-only preview')).toBeVisible();
  await expect(
    dialog.getByText('Shows the saved template. Placeholders stay literal.'),
  ).toBeVisible();
  await expect(dialog.locator('input, textarea, select')).toHaveCount(0);
  await expect(dialog.getByText('Category and template type')).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: /Save|Cancel|Submit/i })).toHaveCount(0);

  await expect(dialog.getByText('Name', { exact: true })).toBeVisible();
  await expect(dialog.getByText('English (United States) (en_US)')).toBeVisible();
  await expect(dialog.getByText('Header', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Text header')).toBeVisible();
  await expect(dialog.getByText('Header text', { exact: true })).toBeVisible();
  await expect(dialog.getByText('Website URL 1')).toBeVisible();
  await expect(dialog.getByText('https://example.com/fees/{{1}}')).toBeVisible();
  await expect(dialog.getByText('FEE-42')).toBeVisible();
  await expect(dialog.getByText('Quick reply 1')).toBeVisible();
  await expect(dialog.getByText('Quick reply 2')).toBeVisible();
  await expect(dialog.getByText('Pay now')).toBeVisible();
  await expect(dialog.getByText('Talk to us')).toBeVisible();

  await expect(dialog.getByText('Fee reminder').filter({ visible: true })).toHaveCount(2);
  await expect(
    dialog.getByText('Hello {{1}}, your {{2}} fee is ready.').filter({ visible: true }),
  ).toHaveCount(2);
  await expect(dialog.getByText('Reply STOP to opt out').filter({ visible: true })).toHaveCount(2);
  await expect(dialog.getByText('Open fee page').filter({ visible: true })).toHaveCount(2);
  await expect(
    dialog.getByText('See all options', { exact: true }).filter({ visible: true }),
  ).toHaveCount(1);
  await expect(dialog).not.toContainText('Asha Sharma');

  await dialog.getByRole('button', { name: 'iOS' }).click();
  await expect(dialog.getByRole('button', { name: 'iOS' })).toHaveAttribute('aria-pressed', 'true');
  await expectNoAccessibilityViolations(page, 'template list preview');
  await expectNoHorizontalScroll(page, 'template list preview');

  await dialog.getByRole('button', { name: 'Close preview' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(previewAction).toBeFocused();

  await page
    .getByText('e2e_campaign_preview', { exact: true })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole('dialog', { name: 'Preview: e2e_campaign_preview' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await previewAction.click();
  await expect(page.getByRole('dialog', { name: 'Preview: e2e_campaign_preview' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(previewAction).toBeFocused();
});
