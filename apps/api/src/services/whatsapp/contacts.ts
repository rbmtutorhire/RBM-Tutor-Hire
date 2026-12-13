import type {
  WhatsappContact,
  WhatsappContactArchive,
  WhatsappContactArchiveResponse,
  WhatsappContactBulkTags,
  WhatsappContactBulkTagsResponse,
  WhatsappContactDetail,
  WhatsappContactListQuery,
  WhatsappContactListResponse,
  WhatsappContactRestore,
  WhatsappContactRestoreResponse,
  WhatsappContactTagListResponse,
  WhatsappContactTagUsage,
  WhatsappContactUpdate,
  WhatsappRecipient,
  WhatsappTagAction,
  WhatsappTagActionResponse,
  WhatsappTagCreate,
} from '@rbm/contracts';

import type { Db } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';
import { toWhatsappConversation } from './conversations.js';
import { getResolvedWhatsappSettings } from './settings.js';

type ContactRow = Awaited<ReturnType<Db['wa_contacts']['findMany']>>[number];
type RecipientRow = Awaited<ReturnType<Db['wa_campaign_recipients']['findMany']>>[number];

function stringRecord(value: unknown): Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return {};
  }

  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) =>
      typeof entry === 'string' ? [[key, entry]] : [],
    ),
  );
}

export function toWhatsappContact(row: ContactRow): WhatsappContact {
  return {
    contact_id: row.id,
    phone_e164: row.phone_e164,
    full_name: row.full_name,
    email: row.email,
    city: row.city,
    tags: row.tags,
    attributes: stringRecord(row.attributes),
    opt_in: row.opt_in,
    opt_in_source: row.opt_in_source as WhatsappContact['opt_in_source'],
    is_suppressed: row.is_suppressed,
    suppression_reason: row.suppression_reason,
    last_interaction_at: row.last_interaction_at?.toISOString() ?? null,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}

function toRecipient(row: RecipientRow): WhatsappRecipient {
  return {
    recipient_id: row.id,
    contact_id: row.contact_id,
    phone_e164: row.phone_e164,
    status: row.status,
    replied: row.replied,
    wamid: row.wamid,
    error_code: row.error_code,
    error_message: row.error_message,
    sent_at: row.sent_at?.toISOString() ?? null,
    status_at: row.status_at?.toISOString() ?? null,
  };
}

export async function listWhatsappContacts(
  db: Db,
  query: WhatsappContactListQuery,
): Promise<WhatsappContactListResponse> {
  const where = {
    archived_at: query.archived === 'true' ? { not: null } : null,
    ...(query.q !== undefined
      ? {
          OR: [
            { full_name: { contains: query.q, mode: 'insensitive' as const } },
            { phone_e164: { contains: query.q } },
          ],
        }
      : {}),
    ...(query.tag !== undefined && query.tag.length > 0
      ? { tags: { hasSome: query.tag.map((tag) => tag.toLowerCase()) } }
      : {}),
    ...(query.opt_in !== undefined ? { opt_in: query.opt_in === 'true' } : {}),
    ...(query.suppressed !== undefined ? { is_suppressed: query.suppressed === 'true' } : {}),
  };

  const orderBy =
    query.sort === 'full_name'
      ? [{ full_name: 'asc' as const }, { id: 'desc' as const }]
      : [{ [query.sort]: 'desc' as const }, { id: 'desc' as const }];

  const [total, rows] = await Promise.all([
    db.wa_contacts.count({ where }),
    db.wa_contacts.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    items: rows.map(toWhatsappContact),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

export async function listWhatsappContactTags(db: Db): Promise<WhatsappContactTagListResponse> {
  const rows = await db.$queryRaw<
    Array<{
      tag: string;
      contact_count: number;
      archived_count: number;
      color: string | null;
      description: string | null;
    }>
  >`
    WITH active AS (
      SELECT tag, COUNT(*)::int AS contact_count
      FROM "wa_contacts", LATERAL unnest("tags") AS tag
      WHERE "archived_at" IS NULL
      GROUP BY tag
    ),
    archived AS (
      SELECT tag, COUNT(*)::int AS archived_count
      FROM "wa_contacts", LATERAL unnest("tags") AS tag
      WHERE "archived_at" IS NOT NULL
      GROUP BY tag
    ),
    known AS (
      SELECT tag FROM active
      UNION
      SELECT tag FROM "wa_tags"
    )
    SELECT
      known.tag,
      COALESCE(active.contact_count, 0)::int AS contact_count,
      COALESCE(archived.archived_count, 0)::int AS archived_count,
      registry.color,
      registry.description
    FROM known
    LEFT JOIN active ON active.tag = known.tag
    LEFT JOIN archived ON archived.tag = known.tag
    LEFT JOIN "wa_tags" AS registry ON registry.tag = known.tag
    ORDER BY contact_count DESC, known.tag ASC
  `;

  return {
    tags: rows.map((row) => ({
      tag: row.tag,
      contact_count: row.contact_count,
      archived_count: row.archived_count,
      color: row.color as WhatsappContactTagUsage['color'],
      description: row.description,
    })),
  };
}

function normalizeWhatsappTag(tag: string): string {
  return tag.trim().toLowerCase();
}

export async function ensureWhatsappTags(db: Db, tags: string[]): Promise<string[]> {
  const normalized = normalizeWhatsappTags(tags);

  if (normalized.length > 0) {
    await db.wa_tags.createMany({
      data: normalized.map((tag) => ({ tag })),
      skipDuplicates: true,
    });
  }

  return normalized;
}

export async function createWhatsappTag(
  db: Db,
  input: WhatsappTagCreate,
): Promise<WhatsappContactTagUsage> {
  const tag = normalizeWhatsappTag(input.tag);
  const color = input.color ?? null;
  const description = input.description ?? null;

  if (tag.length === 0 || tag.length > 40) {
    throw ApiError.validation([{ field: 'tag', issue: 'must be 1 to 40 characters' }]);
  }

  const existing = await db.$queryRaw<Array<{ exists: boolean }>>`
    SELECT (
      EXISTS (SELECT 1 FROM "wa_tags" WHERE "tag" = ${tag})
      OR EXISTS (
        SELECT 1 FROM "wa_contacts"
        WHERE "archived_at" IS NULL AND ${tag} = ANY("tags")
      )
    ) AS "exists"
  `;

  if (existing[0]?.exists === true) {
    throw new ApiError('TAG_ALREADY_EXISTS', `Tag "${tag}" already exists.`);
  }

  const inserted = await db.$queryRaw<Array<{ tag: string }>>`
    INSERT INTO "wa_tags" ("tag", "color", "description")
    VALUES (${tag}, ${color}, ${description})
    ON CONFLICT ("tag") DO NOTHING
    RETURNING "tag"
  `;

  if (inserted.length === 0) {
    throw new ApiError('TAG_ALREADY_EXISTS', `Tag "${tag}" already exists.`);
  }

  return { tag, contact_count: 0, archived_count: 0, color, description };
}

export async function archiveWhatsappContacts(
  db: Db,
  input: WhatsappContactArchive,
): Promise<WhatsappContactArchiveResponse> {
  if (input.mode === 'tag') {
    const tag = normalizeWhatsappTag(input.tag);

    if (normalizeWhatsappTag(input.confirm_tag) !== tag) {
      throw ApiError.validation([
        { field: 'confirm_tag', issue: 'must match the tag being archived' },
      ]);
    }

    const updated = await db.$transaction(async (transaction) => {
      const result = await transaction.wa_contacts.updateMany({
        where: { archived_at: null, tags: { has: tag } },
        data: { archived_at: new Date(), updated_at: new Date() },
      });

      if (result.count === 0) {
        const existing = await transaction.$queryRaw<Array<{ exists: boolean }>>`
          SELECT (
            EXISTS (SELECT 1 FROM "wa_tags" WHERE "tag" = ${tag})
            OR EXISTS (SELECT 1 FROM "wa_contacts" WHERE ${tag} = ANY("tags"))
          ) AS "exists"
        `;

        if (existing[0]?.exists !== true) {
          throw new ApiError('TAG_NOT_FOUND', 'Tag not found.');
        }
      }

      await transaction.wa_tags.upsert({
        where: { tag },
        update: {},
        create: { tag },
      });

      return result.count;
    });

    return { archived: updated, skipped: 0 };
  }

  const contactIds = [...new Set(input.contact_ids)];

  if (contactIds.length !== input.confirm_count) {
    throw ApiError.validation([
      { field: 'confirm_count', issue: 'must match the number of selected contacts' },
    ]);
  }

  const active = await db.wa_contacts.count({
    where: { id: { in: contactIds }, archived_at: null },
  });

  if (active !== input.confirm_count) {
    throw ApiError.validation([
      { field: 'confirm_count', issue: 'the selected contacts changed; refresh and try again' },
    ]);
  }

  const updated = await db.$transaction(async (transaction) => {
    const selected = await transaction.wa_contacts.findMany({
      where: { id: { in: contactIds }, archived_at: null },
      select: { tags: true },
    });

    const result = await transaction.wa_contacts.updateMany({
      where: { id: { in: contactIds }, archived_at: null },
      data: { archived_at: new Date(), updated_at: new Date() },
    });

    const retainedTags = normalizeWhatsappTags(selected.flatMap((contact) => contact.tags));

    if (retainedTags.length > 0) {
      await transaction.wa_tags.createMany({
        data: retainedTags.map((tag) => ({ tag })),
        skipDuplicates: true,
      });
    }

    return result.count;
  });

  return { archived: updated, skipped: contactIds.length - updated };
}

export async function restoreWhatsappContacts(
  db: Db,
  input: WhatsappContactRestore,
): Promise<WhatsappContactRestoreResponse> {
  const contactIds = [...new Set(input.contact_ids)];
  const tags = normalizeWhatsappTags(input.tags);

  if (tags.length === 0) {
    throw ApiError.validation([{ field: 'tags', issue: 'must contain at least one tag' }]);
  }

  const archived = await db.wa_contacts.findMany({
    where: { id: { in: contactIds }, archived_at: { not: null } },
    select: { id: true },
  });

  if (archived.length === 0) {
    throw new ApiError('CONTACT_NOT_FOUND', 'No archived contacts found.');
  }

  const result = await db.$transaction(async (transaction) => {
    const updated = await transaction.wa_contacts.updateMany({
      where: { id: { in: archived.map((contact) => contact.id) }, archived_at: { not: null } },
      data: { archived_at: null, tags, updated_at: new Date() },
    });

    await transaction.wa_tags.createMany({
      data: tags.map((tag) => ({ tag })),
      skipDuplicates: true,
    });

    return updated;
  });

  return { restored: result.count, skipped: contactIds.length - result.count };
}

export async function mutateWhatsappTag(
  db: Db,
  input: WhatsappTagAction,
): Promise<WhatsappTagActionResponse> {
  const tag = normalizeWhatsappTag(input.tag);

  if (tag.length === 0 || tag.length > 40) {
    throw ApiError.validation([{ field: 'tag', issue: 'must be 1 to 40 characters' }]);
  }

  if (input.action === 'delete') {
    const updated = await db.$transaction(async (transaction) => {
      const registryTag = await transaction.wa_tags.findUnique({ where: { tag } });
      const activeCount = await transaction.wa_contacts.count({
        where: { archived_at: null, tags: { has: tag } },
      });

      if (activeCount > 0) {
        throw new ApiError(
          'TAG_IN_USE',
          `Tag "${tag}" is used by ${activeCount} active ${
            activeCount === 1 ? 'contact' : 'contacts'
          }. Archive those contacts or rename the tag first.`,
        );
      }

      const contactsUpdated = await transaction.$executeRaw`
        UPDATE "wa_contacts"
        SET "tags" = array_remove("tags", ${tag}),
            "updated_at" = NOW()
        WHERE ${tag} = ANY("tags")
      `;

      if (contactsUpdated === 0 && registryTag === null) {
        throw new ApiError('TAG_NOT_FOUND', 'Tag not found.');
      }

      if (registryTag !== null) {
        await transaction.wa_tags.delete({ where: { tag } });
      }

      return contactsUpdated;
    });

    return {
      action: 'delete',
      tag,
      new_tag: null,
      contacts_updated: updated,
      color: null,
      description: null,
    };
  }

  if (input.action === 'update') {
    if (input.color === undefined && input.description === undefined) {
      throw ApiError.validation([
        { field: 'color', issue: 'provide color or description to update' },
      ]);
    }

    const updated = await db.$transaction(async (transaction) => {
      const registryTag = await transaction.wa_tags.findUnique({ where: { tag } });
      const contactCount = await transaction.wa_contacts.count({ where: { tags: { has: tag } } });

      if (registryTag === null && contactCount === 0) {
        throw new ApiError('TAG_NOT_FOUND', 'Tag not found.');
      }

      const data: Record<string, unknown> = {};

      if (input.color !== undefined) {
        data['color'] = input.color;
      }

      if (input.description !== undefined) {
        data['description'] = input.description;
      }

      const saved = await transaction.wa_tags.upsert({
        where: { tag },
        update: data as never,
        create: { tag, color: input.color ?? null, description: input.description ?? null },
      });

      return saved;
    });

    return {
      action: 'update',
      tag,
      new_tag: null,
      contacts_updated: 0,
      color: updated.color as WhatsappTagActionResponse['color'],
      description: updated.description,
    };
  }

  const newTag = normalizeWhatsappTag(input.new_tag);

  if (newTag.length === 0 || newTag.length > 40) {
    throw ApiError.validation([{ field: 'new_tag', issue: 'must be 1 to 40 characters' }]);
  }

  if (newTag === tag) {
    throw ApiError.validation([{ field: 'new_tag', issue: 'must differ from the current tag' }]);
  }

  const result = await db.$transaction(async (transaction) => {
    const registryTag = await transaction.wa_tags.findUnique({ where: { tag } });
    const contactsUpdated = await transaction.$executeRaw`
      UPDATE "wa_contacts"
      SET "tags" = ARRAY(
            SELECT DISTINCT item
            FROM unnest(array_append(array_remove("tags", ${tag}), ${newTag})) AS u(item)
            ORDER BY item
          ),
          "updated_at" = NOW()
      WHERE ${tag} = ANY("tags")
    `;

    if (contactsUpdated === 0 && registryTag === null) {
      throw new ApiError('TAG_NOT_FOUND', 'Tag not found.');
    }

    const saved = await transaction.wa_tags.upsert({
      where: { tag: newTag },
      update: {},
      create: { tag: newTag },
    });

    if (registryTag !== null) {
      await transaction.wa_tags.delete({ where: { tag } });
    }

    return { contactsUpdated, saved };
  });

  return {
    action: 'rename',
    tag,
    new_tag: newTag,
    contacts_updated: result.contactsUpdated,
    color: result.saved.color as WhatsappTagActionResponse['color'],
    description: result.saved.description,
  };
}

export async function bulkUpdateWhatsappContactTags(
  db: Db,
  input: WhatsappContactBulkTags,
): Promise<WhatsappContactBulkTagsResponse> {
  const contactIds = [...new Set(input.contact_ids)];
  const addTags = normalizeWhatsappTags(input.add_tags ?? []);
  const removeTags = normalizeWhatsappTags(input.remove_tags ?? []);

  if (addTags.length === 0 && removeTags.length === 0) {
    throw ApiError.validation([{ field: 'add_tags', issue: 'add or remove at least one tag' }]);
  }

  if (addTags.length > 0) {
    await db.wa_tags.createMany({
      data: addTags.map((tag) => ({ tag })),
      skipDuplicates: true,
    });
  }

  const updated = await db.$transaction(async (transaction) => {
    const contacts = await transaction.wa_contacts.findMany({
      where: { id: { in: contactIds }, archived_at: null },
      select: { id: true, tags: true },
    });

    let changed = 0;

    for (const contact of contacts) {
      const kept = contact.tags.filter((tag) => !removeTags.includes(tag));
      const next = [...new Set([...kept, ...addTags])];
      const same =
        next.length === contact.tags.length &&
        next.every((tag) => contact.tags.includes(tag));

      if (same) {
        continue;
      }

      await transaction.wa_contacts.update({
        where: { id: contact.id },
        data: { tags: next, updated_at: new Date() },
      });
      changed += 1;
    }

    return changed;
  });

  return {
    updated,
    skipped: contactIds.length - updated,
    added: addTags,
    removed: removeTags,
  };
}

export async function getWhatsappContact(
  db: Db,
  contactId: string,
): Promise<WhatsappContactDetail> {
  const row = await db.wa_contacts.findFirst({
    where: { id: contactId, archived_at: null },
    include: {
      conversations: true,
      campaign_recipients: {
        orderBy: [{ queued_at: 'desc' }, { id: 'desc' }],
        take: 20,
      },
    },
  });

  if (row === null) {
    throw new ApiError('CONTACT_NOT_FOUND', 'Contact not found.');
  }

  const settings = await getResolvedWhatsappSettings(db);
  const thread = row.conversations[0];
  const contact = toWhatsappContact(row);

  return {
    ...contact,
    recent_thread:
      thread === undefined
        ? null
        : toWhatsappConversation(
            {
              ...thread,
              contact: row,
            },
            settings.window_hours,
          ),
    campaign_history: row.campaign_recipients.map(toRecipient),
  };
}

export function normalizeWhatsappTags(tags: string[]): string[] {
  return [...new Set(tags.map((tag) => tag.trim().toLowerCase()).filter((tag) => tag.length > 0))];
}

export async function updateWhatsappContact(
  db: Db,
  contactId: string,
  input: WhatsappContactUpdate,
): Promise<WhatsappContact> {
  const existing = await db.wa_contacts.findFirst({
    where: { id: contactId, archived_at: null },
  });

  if (existing === null) {
    throw new ApiError('CONTACT_NOT_FOUND', 'Contact not found.');
  }

  const data: Record<string, unknown> = {};
  const nextTags = input.tags === undefined ? null : normalizeWhatsappTags(input.tags);

  if (input.full_name !== undefined) {
    data['full_name'] = input.full_name;
  }

  if (input.email !== undefined) {
    data['email'] = input.email === null ? null : input.email.toLowerCase();
  }

  if (input.city !== undefined) {
    data['city'] = input.city;
  }

  if (nextTags !== null) {
    data['tags'] = nextTags;
  }

  if (input.attributes !== undefined) {
    data['attributes'] = input.attributes;
  }

  if (input.opt_in === true) {
    data['opt_in'] = true;
    data['is_suppressed'] = false;
    data['suppression_reason'] = null;
    data['opt_in_source'] = input.opt_in_source ?? 'manual';
  } else if (input.opt_in === false) {
    data['opt_in'] = false;

    if (input.opt_in_source !== undefined) {
      data['opt_in_source'] = input.opt_in_source;
    }
  } else if (input.opt_in_source !== undefined) {
    data['opt_in_source'] = input.opt_in_source;
  }

  if (input.is_suppressed === true) {
    data['is_suppressed'] = true;
    data['suppression_reason'] = input.suppression_reason;
  } else if (input.is_suppressed === false) {
    data['is_suppressed'] = false;
    data['suppression_reason'] = null;
  } else if (input.suppression_reason !== undefined && existing.is_suppressed) {
    data['suppression_reason'] = input.suppression_reason;
  }

  const updated = await db.$transaction(async (transaction) => {
    const row = await transaction.wa_contacts.update({
      where: { id: contactId },
      data: data as never,
    });

    if (nextTags !== null && nextTags.length > 0) {
      await transaction.wa_tags.createMany({
        data: nextTags.map((tag) => ({ tag })),
        skipDuplicates: true,
      });
    }

    return row;
  });

  return toWhatsappContact(updated);
}
