import { execSync } from 'node:child_process';

import { expect, test, type Page } from '@playwright/test';

const password = 'E2ePassword123!';
const defaultAccountId = '00000000-0000-4000-8000-000000000001';
const testAccountName = 'E2E Brand Two';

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

function rowForAccount(page: Page, name: string) {
  return page.locator('tbody tr').filter({ hasText: name });
}

async function chooseAccount(page: Page, label: string): Promise<void> {
  const switcher = page.getByRole('combobox', { name: 'Account', exact: true });
  await switcher.click();
  await page.getByRole('option', { name: label, exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Account', exact: true })).toHaveValue(label);
}

test('account management and switching work end to end', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-1440', 'Account interactions are covered on desktop');

  await login(page, 'e2e-whatsapp@example.com');
  await page.goto('/admin/whatsapp/accounts');
  await expect(page.getByRole('heading', { name: 'WhatsApp accounts', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/account=/);

  const defaultRow = rowForAccount(page, 'RBMTutorHire');

  if ((await defaultRow.getByText('Default', { exact: true }).count()) === 0) {
    await defaultRow.getByRole('button', { name: 'Set as default' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Set as default' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(defaultRow.getByText('Default', { exact: true })).toBeVisible();
  }

  await page.getByRole('button', { name: 'New account' }).click();
  const validationDialog = page.getByRole('dialog', { name: 'New account' });
  await validationDialog.getByRole('button', { name: 'Create account' }).click();
  await expect(validationDialog.getByText('Enter an account name.')).toBeVisible();
  await validationDialog.getByLabel('Account name').fill('RBMTutorHire');
  await validationDialog.getByRole('button', { name: 'Create account' }).click();
  await expect(
    validationDialog.getByText('A WhatsApp account with this name already exists.').first(),
  ).toBeVisible();
  await validationDialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(validationDialog).toHaveCount(0);

  let accountRow = rowForAccount(page, testAccountName);

  if ((await accountRow.count()) === 0) {
    await page.getByRole('button', { name: 'New account' }).click();
    const dialog = page.getByRole('dialog', { name: 'New account' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Account name').fill(testAccountName);
    await dialog.getByRole('button', { name: 'Create account' }).click();
    await expect(dialog).toHaveCount(0);
  }

  accountRow = rowForAccount(page, testAccountName);
  await expect(accountRow).toBeVisible();

  if (await accountRow.getByRole('button', { name: 'Reactivate' }).isVisible()) {
    await accountRow.getByRole('button', { name: 'Reactivate' }).click();
  }
  await expect(accountRow.getByText('Active', { exact: true })).toBeVisible();

  await accountRow.getByRole('button', { name: 'Edit' }).click();
  const editDialog = page.getByRole('dialog', { name: 'Edit account' });
  await editDialog.getByLabel('Timezone').fill('Asia/Dubai');
  await page.getByRole('option', { name: 'Asia/Dubai', exact: true }).click();
  await editDialog.getByRole('button', { name: 'Save changes' }).click();
  await expect(editDialog).toHaveCount(0);
  await expect(accountRow).toContainText('Asia/Dubai');

  await accountRow.getByRole('button', { name: 'Set as default' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Set as default' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(accountRow.getByText('Default', { exact: true })).toBeVisible();

  await defaultRow.getByRole('button', { name: 'Set as default' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Set as default' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(defaultRow.getByText('Default', { exact: true })).toBeVisible();
  await expect(accountRow.getByText('Default', { exact: true })).toHaveCount(0);

  await accountRow.getByRole('button', { name: 'Deactivate' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Deactivate account' }).click();
  await expect(accountRow.getByText('Inactive', { exact: true })).toBeVisible();

  await accountRow.getByRole('button', { name: 'Reactivate' }).click();
  await expect(accountRow.getByText('Active', { exact: true })).toBeVisible();

  const sseAccountIds: Array<string | null> = [];
  page.on('request', (request) => {
    if (request.url().includes('/v1/admin/whatsapp/events')) {
      sseAccountIds.push(new URL(request.url()).searchParams.get('account_id'));
    }
  });

  await chooseAccount(page, testAccountName);
  await expect(page.getByRole('heading', { name: 'WhatsApp accounts', level: 1 })).toBeVisible();
  const accountId = new URL(page.url()).searchParams.get('account');
  expect(accountId).not.toBeNull();
  expect(accountId).not.toBe(defaultAccountId);
  await expect.poll(() => sseAccountIds.includes(accountId)).toBe(true);

  const dashboardAccountIds: Array<string | null> = [];
  page.on('request', (request) => {
    const url = new URL(request.url());

    if (
      url.pathname === '/v1/admin/whatsapp/summary' ||
      url.pathname === '/v1/admin/whatsapp/number-health'
    ) {
      dashboardAccountIds.push(url.searchParams.get('account_id'));
    }
  });

  await page.route('**/v1/admin/whatsapp/number-health**', async (route) => {
    const response = await route.fetch();
    const json = (await response.json()) as { data?: { checked_at?: string | null } };

    if (json.data !== undefined) {
      json.data.checked_at = '2026-12-22T00:00:00.000Z';
    }

    await route.fulfill({ response, json });
  });
  await page.goto(`/admin/whatsapp?account=${accountId}`);
  await expect(page.getByRole('heading', { name: 'WhatsApp Marketing', level: 1 })).toBeVisible();
  await expect(page.getByText(/Last checked .*GST/)).toBeVisible();
  await expect.poll(() => dashboardAccountIds.length).toBeGreaterThan(0);
  expect(dashboardAccountIds.every((id) => id === accountId)).toBe(true);
  await expect(page.getByRole('combobox', { name: 'Account', exact: true })).toHaveValue(
    testAccountName,
  );

  const contactsRequestPromise = page.waitForRequest(
    (request) =>
      request.method() === 'GET' &&
      new URL(request.url()).pathname === '/v1/admin/whatsapp/contacts',
  );
  await page
    .getByRole('navigation', { name: 'Admin navigation' })
    .getByRole('link', { name: 'Contacts', exact: true })
    .click();
  const contactsRequest = await contactsRequestPromise;
  expect(new URL(contactsRequest.url()).searchParams.get('account_id')).toBe(accountId);
  await expect(page.getByRole('heading', { name: 'Contacts', level: 1 })).toBeVisible();

  const defaultContactsRequestPromise = page.waitForRequest(
    (request) =>
      request.method() === 'GET' &&
      new URL(request.url()).pathname === '/v1/admin/whatsapp/contacts',
  );
  await chooseAccount(page, 'RBMTutorHire (default)');
  const defaultContactsRequest = await defaultContactsRequestPromise;
  expect(new URL(defaultContactsRequest.url()).searchParams.get('account_id')).toBe(
    defaultAccountId,
  );
  await expect(page).toHaveURL(new RegExp(`account=${defaultAccountId}`));

  await page.goto('/admin/whatsapp/accounts');
  await expect(page.getByRole('heading', { name: 'WhatsApp accounts', level: 1 })).toBeVisible();
  await expect(defaultRow.getByText('Current', { exact: true })).toBeVisible();

  await accountRow.getByRole('button', { name: `Switch to ${testAccountName}` }).click();
  await expect(page).toHaveURL(new RegExp(`account=${accountId}`));
  await expect(accountRow.getByText('Current', { exact: true })).toBeVisible();
});
