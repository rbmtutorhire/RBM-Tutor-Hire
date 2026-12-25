import {
  notificationTypeCatalog,
  type NotificationHistoryItem,
  type NotificationHistoryListQuery,
  type NotificationHistoryListResponse,
  type NotificationReadAllResponse,
} from '@rbm/contracts';

import { Prisma } from '../generated/prisma/client.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { payloadValue, renderTemplate } from './outbox.js';

type RawHistoryRow = {
  id: string;
  template_key: string;
  status: string;
  sent_at: Date | null;
  created_at: Date | null;
  read_at: Date | null;
  payload: unknown;
  body: string;
};

type CountRow = {
  count: number;
};

const historyLabels = new Map<string, string>(
  notificationTypeCatalog
    .filter((entry) => entry.key !== 'otp_verification')
    .map((entry) => [entry.key, entry.label]),
);

const eligibleTemplateKeys = [...historyLabels.keys()];

const uuidPattern = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const teacherRequestLinkPattern = new RegExp(`^/teacher/requests/${uuidPattern}$`);
const schoolCandidateLinkPattern = new RegExp(
  `^/school/requirements/${uuidPattern}/candidates/${uuidPattern}$`,
);
const adminSchoolLinkPattern = new RegExp(`^/admin/schools/${uuidPattern}$`);

function eligibleWhere(userId: string): Prisma.Sql {
  return Prisma.sql`
    l.user_id = ${userId}::uuid
    AND l.channel = 'in_app'
    AND l.status IN ('sent', 'delivered')
    AND l.template_key IS NOT NULL
    AND l.template_key <> 'otp_verification'
    AND l.template_key IN (${Prisma.join(eligibleTemplateKeys)})
  `;
}

function safeDeepLink(role: string, payload: unknown): string | null {
  const rawUrl = payloadValue(payload, 'url');

  if (rawUrl.length === 0) {
    return null;
  }

  let parsed: URL;

  try {
    parsed = new URL(rawUrl);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }

  const path = parsed.pathname;

  if (role === 'teacher' && (path === '/teacher/profile' || teacherRequestLinkPattern.test(path))) {
    return path;
  }

  if (role === 'school' && (path === '/school/profile' || schoolCandidateLinkPattern.test(path))) {
    return path;
  }

  if (
    role === 'admin' &&
    (path === '/admin/requests' ||
      path === '/admin/requirements' ||
      adminSchoolLinkPattern.test(path))
  ) {
    return path;
  }

  return null;
}

function serializeHistoryRow(row: RawHistoryRow, role: string): NotificationHistoryItem {
  return {
    id: row.id,
    channel: 'in_app',
    template_key: row.template_key,
    title: historyLabels.get(row.template_key) ?? row.template_key,
    body: renderTemplate(row.body, row.payload),
    deep_link: safeDeepLink(role, row.payload),
    status: row.status === 'delivered' ? 'delivered' : 'sent',
    sent_at: row.sent_at?.toISOString() ?? null,
    created_at: (row.created_at ?? row.sent_at ?? new Date()).toISOString(),
    read_at: row.read_at?.toISOString() ?? null,
  };
}

export async function listNotificationHistory(
  userId: string,
  role: string,
  query: NotificationHistoryListQuery,
): Promise<NotificationHistoryListResponse> {
  const db = getDb();
  const where = eligibleWhere(userId);
  const offset = (query.page - 1) * query.limit;

  const [totalRows, unreadRows, rows] = await Promise.all([
    db.$queryRaw<CountRow[]>`
      SELECT COUNT(*)::int AS count
      FROM notification_logs AS l
      INNER JOIN notification_templates AS t
        ON t.key = l.template_key AND t.channel = l.channel
      WHERE ${where}
    `,
    db.$queryRaw<CountRow[]>`
      SELECT COUNT(*)::int AS count
      FROM notification_logs AS l
      INNER JOIN notification_templates AS t
        ON t.key = l.template_key AND t.channel = l.channel
      WHERE ${where}
        AND l.read_at IS NULL
    `,
    db.$queryRaw<RawHistoryRow[]>`
      SELECT
        l.id,
        l.template_key,
        l.status,
        l.sent_at,
        l.created_at,
        l.read_at,
        l.payload,
        t.body
      FROM notification_logs AS l
      INNER JOIN notification_templates AS t
        ON t.key = l.template_key AND t.channel = l.channel
      WHERE ${where}
      ORDER BY COALESCE(l.created_at, l.sent_at) DESC, l.id DESC
      LIMIT ${query.limit}
      OFFSET ${offset}
    `,
  ]);
  const total = totalRows[0]?.count ?? 0;

  return {
    items: rows.map((row) => serializeHistoryRow(row, role)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
    unread_count: unreadRows[0]?.count ?? 0,
  };
}

export async function markNotificationRead(
  userId: string,
  role: string,
  id: string,
): Promise<NotificationHistoryItem> {
  const rows = await getDb().$queryRaw<RawHistoryRow[]>`
    UPDATE notification_logs AS l
    SET read_at = COALESCE(l.read_at, now())
    FROM notification_templates AS t
    WHERE l.id = ${id}::uuid
      AND ${eligibleWhere(userId)}
      AND t.key = l.template_key
      AND t.channel = l.channel
    RETURNING
      l.id,
      l.template_key,
      l.status,
      l.sent_at,
      l.created_at,
      l.read_at,
      l.payload,
      t.body
  `;
  const row = rows[0];

  if (row === undefined) {
    throw ApiError.notFound('Notification not found.');
  }

  return serializeHistoryRow(row, role);
}

export async function markAllNotificationsRead(
  userId: string,
): Promise<NotificationReadAllResponse> {
  return getDb().$transaction(async (tx) => {
    const updatedCount = await tx.$executeRaw`
      UPDATE notification_logs AS l
      SET read_at = now()
      FROM notification_templates AS t
      WHERE ${eligibleWhere(userId)}
        AND l.read_at IS NULL
        AND t.key = l.template_key
        AND t.channel = l.channel
    `;
    const unreadRows = await tx.$queryRaw<CountRow[]>`
      SELECT COUNT(*)::int AS count
      FROM notification_logs AS l
      INNER JOIN notification_templates AS t
        ON t.key = l.template_key AND t.channel = l.channel
      WHERE ${eligibleWhere(userId)}
        AND l.read_at IS NULL
    `;

    return {
      updated_count: updatedCount,
      unread_count: unreadRows[0]?.count ?? 0,
    };
  });
}
