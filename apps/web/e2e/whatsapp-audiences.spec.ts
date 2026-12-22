import { execSync } from 'node:child_process';

import { expect, test, type Locator, type Page } from '@playwright/test';

const password = 'E2ePassword123!';
const scopedAudienceName = 'E2E NEET';
const scratchAudienceName = 'E2E Scratch';
const scratchRenamedAudienceName = 'E2E Scratch Renamed';
const unassignedTemplateName = 'e2e_unassigned_template';
const scopedPhone = '+919900009997';
const unassignedPhone = '+919900009996';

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

function audienceRow(page: Page, name: string): Locator {
  return page
    .locator('main li')
    .filter({ has: page.getByText(name, { exact: true }) });
}

async function ensureAudienceActive(page: Page, name: string): Promise<Locator> {
  const row = audienceRow(page, name);
  await expect(row).toBeVisible();

  if ((await row.getByText('Inactive', { exact: true }).count()) > 0) {
    await row.getByRole('button', { name: `Activate audience ${name}` }).click();
    await expect(row.getByText('Active', { exact: true })).toBeVisible();
  }

  return row;
}

async function chooseAudience(page: Page, label: string): Promise<void> {
  const switcher = page.getByRole('combobox', { name: 'Audience', exact: true });
  await switcher.click();
  await page.getByRole('option', { name: label, exact: true }).click();
  await expect(switcher).toHaveValue(label);
}

test('audience management, scoping and inactive states work end to end', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Audience interactions are covered on desktop');

  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/settings');
  await expect(page.getByRole('heading', { name: 'WhatsApp settings', level: 1 })).toBeVisible();
  await expect(audienceRow(page, 'General')).toBeVisible();

  const newAudienceInput = page.getByLabel('New audience name');
  await newAudienceInput.fill('General');
  await page.getByRole('button', { name: 'Add audience', exact: true }).click();
  await expect(
    page.getByText('An audience with this name already exists.').first(),
  ).toBeVisible();
  await newAudienceInput.fill('');

  const leftoverRenamedRow = audienceRow(page, scratchRenamedAudienceName);

  if ((await audienceRow(page, scratchAudienceName).count()) === 0 && (await leftoverRenamedRow.count()) > 0) {
    await leftoverRenamedRow
      .getByRole('button', { name: `Rename audience ${scratchRenamedAudienceName}` })
      .click();
    await page
      .getByLabel(`Audience name for ${scratchRenamedAudienceName}`, { exact: true })
      .fill(scratchAudienceName);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(audienceRow(page, scratchAudienceName)).toBeVisible();
  }

  if ((await audienceRow(page, scratchAudienceName).count()) === 0) {
    await newAudienceInput.fill(scratchAudienceName);
    await page.getByRole('button', { name: 'Add audience', exact: true }).click();
    await expect(audienceRow(page, scratchAudienceName)).toBeVisible();
  }

  await newAudienceInput.fill('');
  await ensureAudienceActive(page, scratchAudienceName);

  const scratchRow = audienceRow(page, scratchAudienceName);
  await scratchRow
    .getByRole('button', { name: `Rename audience ${scratchAudienceName}` })
    .click();
  await page
    .getByLabel(`Audience name for ${scratchAudienceName}`, { exact: true })
    .fill(scratchRenamedAudienceName);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const renamedRow = audienceRow(page, scratchRenamedAudienceName);
  await expect(renamedRow).toBeVisible();

  await renamedRow
    .getByRole('button', { name: `Rename audience ${scratchRenamedAudienceName}` })
    .click();
  await page
    .getByLabel(`Audience name for ${scratchRenamedAudienceName}`, { exact: true })
    .fill(scratchAudienceName);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(audienceRow(page, scratchAudienceName)).toBeVisible();

  const scopedRow = await ensureAudienceActive(page, scopedAudienceName);
  await scopedRow
    .getByRole('button', { name: `Deactivate audience ${scopedAudienceName}` })
    .click();
  const confirmDialog = page.getByRole('dialog');
  await confirmDialog.getByRole('button', { name: 'Deactivate audience', exact: true }).click();
  await expect(confirmDialog).toHaveCount(0);
  await expect(scopedRow.getByText('Inactive', { exact: true })).toBeVisible();

  await page.goto('/admin/whatsapp/contacts');
  await expect(page.getByRole('heading', { name: 'Contacts', level: 1 })).toBeVisible();
  const contactSearch = page.getByLabel('Search contacts');
  await contactSearch.fill('E2E Audience Contact');
  await expect(page.getByText('No contacts match these filters.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Open contact E2E Audience Contact', exact: true }),
  ).toHaveCount(0);
  await contactSearch.fill('');

  await page.goto('/admin/whatsapp/campaigns');
  await expect(page.getByRole('heading', { name: 'Campaigns', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: 'E2E Retry Ready', exact: true })).toBeVisible();

  await page.goto('/admin/whatsapp/contacts');
  const contactsAudienceIds: Array<string | null> = [];
  page.on('request', (request) => {
    const url = new URL(request.url());

    if (request.method() === 'GET' && url.pathname === '/v1/admin/whatsapp/contacts') {
      contactsAudienceIds.push(url.searchParams.get('audience_id'));
    }
  });
  await chooseAudience(page, `${scopedAudienceName} (inactive)`);
  const audienceId = new URL(page.url()).searchParams.get('audience');
  expect(audienceId).not.toBeNull();
  await expect.poll(() => contactsAudienceIds).toContain(audienceId);

  await expect(page.getByText('This audience is inactive', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add contact', exact: true })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'Import CSV', exact: true })).toHaveCount(0);

  const activeContactSearch = page.getByLabel('Search contacts');
  await activeContactSearch.fill('E2E Audience Contact');
  const scopedContactButton = page.getByRole('button', {
    name: 'Open contact E2E Audience Contact',
    exact: true,
  });
  await expect(scopedContactButton).toBeVisible();
  await scopedContactButton.click();
  const contactDialog = page.getByRole('dialog');
  await expect(contactDialog.getByLabel('Audience', { exact: true })).toHaveValue(
    audienceId ?? '',
  );
  await contactDialog.getByRole('button', { name: 'Close contact', exact: true }).click();
  await expect(contactDialog).toHaveCount(0);

  await page.goto(`/admin/whatsapp/campaigns?audience=${audienceId ?? ''}`);
  await expect(page.getByRole('heading', { name: 'Campaigns', level: 1 })).toBeVisible();
  await expect(page.getByText('This audience is inactive', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New broadcast', exact: true })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'E2E Retry Ready', exact: true })).toHaveCount(0);

  await page.goto(`/admin/whatsapp/templates?audience=${audienceId ?? ''}`);
  await expect(page.getByRole('heading', { name: 'Templates', level: 1 })).toBeVisible();
  await expect(page.getByText('This audience is inactive', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New template', exact: true })).toBeDisabled();

  await page.getByRole('button', { name: 'Unassigned templates', exact: true }).click();
  await expect(page.locator('table').getByText(unassignedTemplateName, { exact: true })).toBeVisible();

  await page.goto(`/admin/whatsapp/settings?audience=${audienceId ?? ''}`);
  await ensureAudienceActive(page, scopedAudienceName);

  await page.goto(`/admin/whatsapp/templates?audience=${audienceId ?? ''}`);
  await expect(page.getByRole('button', { name: 'New template', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: 'Unassigned templates', exact: true }).click();
  const templatesTable = page.locator('table');
  await expect(templatesTable.getByText(unassignedTemplateName, { exact: true })).toBeVisible();
  await templatesTable
    .getByLabel('Assign to audience', { exact: true })
    .selectOption({ label: scopedAudienceName });
  await templatesTable.getByRole('button', { name: 'Assign', exact: true }).click();
  await expect(page.getByText('Template assigned', { exact: true })).toBeVisible();
  await expect(page.getByText(unassignedTemplateName, { exact: true })).toHaveCount(0);

  await page.goto(`/admin/whatsapp/inbox?audience=${audienceId ?? ''}`);
  await expect(page.getByRole('heading', { name: 'Inbox', level: 1 })).toBeVisible();
  const scopeGroup = page.getByRole('group', { name: 'Inbox audience scope' });
  await scopeGroup.getByRole('button', { name: 'Unassigned', exact: true }).click();
  await expect(
    scopeGroup.getByRole('button', { name: 'Unassigned', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');

  await page
    .getByRole('button', { name: /Open conversation with E2E Unassigned Lead/ })
    .click();
  await expect(page.getByRole('heading', { name: 'E2E Unassigned Lead' })).toBeVisible();
  const contactPanel = page.getByRole('complementary', { name: 'Contact details' });
  await expect(contactPanel).toBeVisible();
  await expect(contactPanel.getByText('Unassigned contact', { exact: true })).toBeVisible();
  await expect(contactPanel.getByText(unassignedPhone).first()).toBeVisible();
  await contactPanel
    .getByLabel('Audience for E2E Unassigned Lead', { exact: true })
    .selectOption({ label: scopedAudienceName });
  await contactPanel
    .getByRole('button', { name: 'Assign to audience', exact: true })
    .click();
  await expect(page.getByText('Contact assigned', { exact: true })).toBeVisible();
  await expect(contactPanel.getByText('Unassigned contact', { exact: true })).toHaveCount(0);

  await scopeGroup.getByRole('button', { name: scopedAudienceName, exact: true }).click();
  await expect(
    page.getByRole('button', { name: /Open conversation with E2E Unassigned Lead/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Open conversation with E2E Audience Contact/ }),
  ).toBeVisible();
  await expect(page.getByText(scopedPhone, { exact: false }).first()).toBeVisible();
});
