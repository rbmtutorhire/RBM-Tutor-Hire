import { randomBytes } from 'node:crypto';

import type {
  WhatsappAccount,
  WhatsappAccountCreate,
  WhatsappAccountUpdate,
} from '@rbm/contracts';

import type { wa_accounts } from '../../generated/prisma/client.js';
import type { Db } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';

function webhookPath(account: Pick<wa_accounts, 'webhook_key'>): string {
  return `/whatsapp/webhook/${account.webhook_key}`;
}

export function toPublicWhatsappAccount(account: wa_accounts): WhatsappAccount {
  return {
    account_id: account.id,
    name: account.name,
    timezone: account.timezone,
    is_default: account.is_default,
    is_active: account.is_active,
    webhook_path: webhookPath(account),
    created_at: account.created_at.toISOString(),
    updated_at: account.updated_at.toISOString(),
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

export async function listWhatsappAccounts(db: Db): Promise<WhatsappAccount[]> {
  const accounts = await db.wa_accounts.findMany({
    orderBy: [{ is_default: 'desc' }, { name: 'asc' }],
  });

  return accounts.map(toPublicWhatsappAccount);
}

export async function getDefaultWhatsappAccount(db: Db): Promise<wa_accounts> {
  const account =
    (await db.wa_accounts.findFirst({ where: { is_default: true } })) ??
    (await db.wa_accounts.findFirst({ orderBy: { created_at: 'asc' } }));

  if (account === null) {
    throw new ApiError('ACCOUNT_NOT_FOUND', 'No WhatsApp account is configured.');
  }

  return account;
}

export async function resolveWhatsappAccount(
  db: Db,
  accountId: string | undefined,
): Promise<wa_accounts> {
  if (accountId === undefined) {
    return getDefaultWhatsappAccount(db);
  }

  const account = await db.wa_accounts.findUnique({ where: { id: accountId } });

  if (account === null) {
    throw new ApiError('ACCOUNT_NOT_FOUND', 'WhatsApp account not found.');
  }

  return account;
}

async function assertNameAvailable(db: Db, name: string, excludingId?: string): Promise<void> {
  const existing = await db.wa_accounts.findFirst({
    where: {
      name: { equals: name, mode: 'insensitive' },
      ...(excludingId === undefined ? {} : { id: { not: excludingId } }),
    },
    select: { id: true },
  });

  if (existing !== null) {
    throw new ApiError('ACCOUNT_NAME_EXISTS', 'A WhatsApp account with this name already exists.');
  }
}

export async function createWhatsappAccount(
  db: Db,
  input: WhatsappAccountCreate,
): Promise<WhatsappAccount> {
  await assertNameAvailable(db, input.name);

  try {
    const account = await db.$transaction(async (transaction) => {
      const created = await transaction.wa_accounts.create({
        data: {
          name: input.name,
          timezone: input.timezone,
          webhook_key: randomBytes(32).toString('hex'),
        },
      });

      await transaction.wa_audiences.create({
        data: { account_id: created.id, name: 'General', is_default: true },
      });

      return created;
    });

    return toPublicWhatsappAccount(account);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('ACCOUNT_NAME_EXISTS', 'A WhatsApp account with this name already exists.');
    }

    throw error;
  }
}

export async function updateWhatsappAccount(
  db: Db,
  accountId: string,
  input: WhatsappAccountUpdate,
): Promise<WhatsappAccount> {
  const existing = await resolveWhatsappAccount(db, accountId);

  if (input.name !== undefined) {
    await assertNameAvailable(db, input.name, accountId);
  }

  const nextIsDefault = input.is_default ?? existing.is_default;
  const nextIsActive = input.is_active ?? existing.is_active;

  if (existing.is_default && (!nextIsDefault || !nextIsActive)) {
    throw new ApiError(
      'ACCOUNT_DEFAULT_REQUIRED',
      'Make another active account the default before changing or deactivating this one.',
    );
  }

  if (input.is_default === true && !nextIsActive) {
    throw new ApiError('ACCOUNT_INACTIVE', 'Activate this account before making it the default.');
  }

  try {
    const updated = await db.$transaction(async (transaction) => {
      if (input.is_default === true && !existing.is_default) {
        await transaction.wa_accounts.updateMany({
          where: { is_default: true },
          data: { is_default: false, updated_at: new Date() },
        });
      }

      if (input.is_active === false && existing.is_active) {
        await transaction.wa_campaigns.updateMany({
          where: { account_id: accountId, status: 'running' },
          data: {
            status: 'paused',
            paused_reason: 'operator',
            paused_at: new Date(),
            updated_at: new Date(),
          },
        });
      }

      return transaction.wa_accounts.update({
        where: { id: accountId },
        data: {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.timezone === undefined ? {} : { timezone: input.timezone }),
          ...(input.is_active === undefined ? {} : { is_active: input.is_active }),
          is_default: nextIsDefault,
          updated_at: new Date(),
        },
      });
    });

    return toPublicWhatsappAccount(updated);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('ACCOUNT_NAME_EXISTS', 'A WhatsApp account with this name already exists.');
    }

    throw error;
  }
}
