import type {
  WhatsappAudience,
  WhatsappAudienceCreate,
  WhatsappAudienceUpdate,
} from '@rbm/contracts';

import type { wa_accounts, wa_audiences } from '../../generated/prisma/client.js';
import type { Db } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function toPublicWhatsappAudience(
  row: wa_audiences,
  contactsTotal: number,
): WhatsappAudience {
  return {
    audience_id: row.id,
    name: row.name,
    is_default: row.is_default,
    is_active: row.is_active,
    contacts_total: contactsTotal,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

function audienceNotFound(): ApiError {
  return new ApiError('AUDIENCE_NOT_FOUND', 'Audience not found.');
}

export async function ensureDefaultWhatsappAudience(
  db: Db,
  accountId: string,
): Promise<wa_audiences> {
  const existing = await db.wa_audiences.findFirst({
    where: { account_id: accountId },
    orderBy: [{ is_default: 'desc' }, { created_at: 'asc' }],
  });

  if (existing !== null) {
    return existing;
  }

  try {
    return await db.wa_audiences.create({
      data: {
        account_id: accountId,
        name: 'General',
        is_default: true,
        is_active: true,
      },
    });
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }

    const raced = await db.wa_audiences.findFirst({
      where: { account_id: accountId },
      orderBy: [{ is_default: 'desc' }, { created_at: 'asc' }],
    });

    if (raced === null) {
      throw error;
    }

    return raced;
  }
}

export async function resolveWhatsappAudience(
  db: Db,
  accountId: string,
  audienceId: string | undefined,
): Promise<wa_audiences> {
  if (audienceId === undefined) {
    return ensureDefaultWhatsappAudience(db, accountId);
  }

  const audience = await db.wa_audiences.findFirst({
    where: { id: audienceId, account_id: accountId },
  });

  if (audience === null) {
    throw audienceNotFound();
  }

  return audience;
}

export async function assertActiveWhatsappAudience(
  db: Pick<Db, 'wa_audiences'>,
  accountId: string,
  audienceId: string,
): Promise<wa_audiences> {
  const audience = await db.wa_audiences.findFirst({
    where: { id: audienceId, account_id: accountId },
  });

  if (audience === null) {
    throw audienceNotFound();
  }

  if (!audience.is_active) {
    throw new ApiError('AUDIENCE_INACTIVE', 'This audience is inactive.');
  }

  return audience;
}

async function assertNameAvailable(
  db: Db,
  accountId: string,
  name: string,
  excludingId?: string,
): Promise<void> {
  const existing = await db.wa_audiences.findFirst({
    where: {
      account_id: accountId,
      name: { equals: name, mode: 'insensitive' },
      ...(excludingId === undefined ? {} : { id: { not: excludingId } }),
    },
    select: { id: true },
  });

  if (existing !== null) {
    throw new ApiError('AUDIENCE_NAME_EXISTS', 'An audience with this name already exists.');
  }
}

export async function listWhatsappAudiences(
  db: Db,
  accountId: string,
): Promise<WhatsappAudience[]> {
  const rows = await db.wa_audiences.findMany({
    where: { account_id: accountId },
    orderBy: [{ is_default: 'desc' }, { created_at: 'asc' }],
  });
  const counts = await db.wa_contacts.groupBy({
    by: ['audience_id'],
    where: { account_id: accountId, archived_at: null },
    _count: { _all: true },
  });
  const countsByAudience = new Map(
    counts.flatMap((group) =>
      group.audience_id === null ? [] : [[group.audience_id, group._count._all] as const],
    ),
  );

  return rows.map((row) => toPublicWhatsappAudience(row, countsByAudience.get(row.id) ?? 0));
}

export async function getWhatsappAudienceById(
  db: Db,
  accountId: string,
  audienceId: string,
): Promise<wa_audiences> {
  const row = await db.wa_audiences.findFirst({
    where: { id: audienceId, account_id: accountId },
  });

  if (row === null) {
    throw audienceNotFound();
  }

  return row;
}

export async function createWhatsappAudience(
  db: Db,
  accountId: string,
  input: WhatsappAudienceCreate,
): Promise<WhatsappAudience> {
  await assertNameAvailable(db, accountId, input.name);

  try {
    const row = await db.wa_audiences.create({
      data: { account_id: accountId, name: input.name },
    });

    return toPublicWhatsappAudience(row, 0);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('AUDIENCE_NAME_EXISTS', 'An audience with this name already exists.');
    }

    throw error;
  }
}

export async function updateWhatsappAudience(
  db: Db,
  accountId: string,
  audienceId: string,
  input: WhatsappAudienceUpdate,
): Promise<WhatsappAudience> {
  const existing = await getWhatsappAudienceById(db, accountId, audienceId);

  if (input.name !== undefined) {
    await assertNameAvailable(db, accountId, input.name, audienceId);
  }

  if (input.is_active === false && existing.is_active) {
    const activeCount = await db.wa_audiences.count({
      where: { account_id: accountId, is_active: true },
    });

    if (activeCount <= 1) {
      throw new ApiError(
        'AUDIENCE_LAST_ACTIVE',
        'At least one active audience is required for this account.',
      );
    }
  }

  try {
    const updated = await db.$transaction(async (transaction) => {
      const now = new Date();

      if (input.is_active === false && existing.is_active) {
        await transaction.wa_campaigns.updateMany({
          where: { account_id: accountId, audience_id: audienceId, status: 'running' },
          data: {
            status: 'paused',
            paused_reason: 'operator',
            paused_at: now,
            updated_at: now,
          },
        });
      }

      return transaction.wa_audiences.update({
        where: { id: audienceId },
        data: {
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.is_active === undefined ? {} : { is_active: input.is_active }),
          updated_at: now,
        },
      });
    });
    const contactsTotal = await db.wa_contacts.count({
      where: { account_id: accountId, audience_id: audienceId, archived_at: null },
    });

    return toPublicWhatsappAudience(updated, contactsTotal);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('AUDIENCE_NAME_EXISTS', 'An audience with this name already exists.');
    }

    throw error;
  }
}

export async function seedGeneralAudience(
  transaction: Pick<Db, 'wa_audiences'>,
  accountId: wa_accounts['id'],
): Promise<void> {
  await transaction.wa_audiences.create({
    data: { account_id: accountId, name: 'General', is_default: true },
  });
}
