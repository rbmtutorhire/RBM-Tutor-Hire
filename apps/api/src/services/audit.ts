import type { AdminAuditCategory, AdminAuditLogDetail, AdminAuditLogListQuery, AdminAuditLogListResponse, AdminAuditLogSummary } from '@rbm/contracts';
import type { Prisma, PrismaClient } from '../generated/prisma/client.js';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { currentRequestContext } from '../lib/request-context.js';

type AuditClient = PrismaClient | Prisma.TransactionClient;

export type AdminAuditInput = {
  action: string;
  category: AdminAuditCategory;
  entityType?: string | null;
  entityId?: string | null;
  summary: string;
  before?: unknown;
  after?: unknown;
  actor?: {
    userId?: string | null;
    email?: string | null;
    full_name?: string | null;
  } | null;
  context?: {
    ip?: string | null;
    userAgent?: string | null;
    requestId?: string | null;
  };
};

const sensitiveKeyPattern = /(password|token|secret|authorization|cookie|hash|credential)/i;

export function redactAuditData(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value ?? null;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactAuditData(item));
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value !== 'object') {
    return value;
  }

  const result: Record<string, unknown> = {};

  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (sensitiveKeyPattern.test(key) && typeof entry !== 'boolean' && entry !== null) {
      result[key] = '[redacted]';
    } else if (entry !== undefined) {
      result[key] = redactAuditData(entry);
    }
  }

  return result;
}

function toJsonValue(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  return JSON.parse(JSON.stringify(redactAuditData(value))) as Prisma.InputJsonValue;
}

export async function recordAdminAudit(
  client: AuditClient,
  input: AdminAuditInput,
): Promise<void> {
  const store = currentRequestContext();
  const storeActor = store?.actor ?? null;
  const actor =
    input.actor !== undefined
      ? input.actor
      : storeActor !== null
        ? {
            userId: storeActor.userId,
            email: storeActor.email,
            full_name: storeActor.full_name,
          }
        : null;
  const actorUserId = actor?.userId ?? null;
  const actorEmail = actor?.email ?? null;
  const actorName = actor?.full_name ?? null;

  await client.admin_audit_logs.create({
    data: {
      actor_user_id: actorUserId,
      actor_email: actorEmail,
      actor_name: actorName,
      action: input.action,
      category: input.category,
      entity_type: input.entityType ?? null,
      entity_id: input.entityId ?? null,
      summary: input.summary,
      before_data: toJsonValue(input.before),
      after_data: toJsonValue(input.after),
      ip_address: input.context !== undefined ? (input.context.ip ?? null) : (store?.ip ?? null),
      user_agent:
        input.context !== undefined ? (input.context.userAgent ?? null) : (store?.userAgent ?? null),
      request_id:
        input.context !== undefined ? (input.context.requestId ?? null) : (store?.requestId ?? null),
    },
  });
}

function serializeSummary(row: {
  id: string;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  category: string;
  entity_type: string | null;
  entity_id: string | null;
  summary: string;
  created_at: Date;
}): AdminAuditLogSummary {
  return {
    id: row.id,
    actor: {
      user_id: row.actor_user_id,
      full_name: row.actor_name,
      email: row.actor_email,
    },
    action: row.action,
    category: row.category as AdminAuditCategory,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    summary: row.summary,
    created_at: row.created_at.toISOString(),
  };
}

export async function listAdminAuditLogs(
  query: AdminAuditLogListQuery,
): Promise<AdminAuditLogListResponse> {
  const db = getDb();
  const where: Prisma.admin_audit_logsWhereInput = {};

  if (query.category !== undefined) {
    where.category = query.category;
  }

  if (query.action !== undefined) {
    where.action = query.action;
  }

  if (query.actor_user_id !== undefined) {
    where.actor_user_id = query.actor_user_id;
  }

  if (query.entity_type !== undefined) {
    where.entity_type = query.entity_type;
  }

  if (query.entity_id !== undefined) {
    where.entity_id = query.entity_id;
  }

  if (query.date_from !== undefined || query.date_to !== undefined) {
    where.created_at = {
      ...(query.date_from === undefined ? {} : { gte: new Date(query.date_from) }),
      ...(query.date_to === undefined ? {} : { lte: new Date(query.date_to) }),
    };
  }

  if (query.q !== undefined) {
    where.OR = [
      { summary: { contains: query.q, mode: 'insensitive' } },
      { action: { contains: query.q, mode: 'insensitive' } },
      { actor_email: { contains: query.q, mode: 'insensitive' } },
      { actor_name: { contains: query.q, mode: 'insensitive' } },
      { entity_id: { contains: query.q, mode: 'insensitive' } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [rows, total] = await db.$transaction([
    db.admin_audit_logs.findMany({
      where,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      skip,
      take: query.limit,
      select: {
        id: true,
        actor_user_id: true,
        actor_name: true,
        actor_email: true,
        action: true,
        category: true,
        entity_type: true,
        entity_id: true,
        summary: true,
        created_at: true,
      },
    }),
    db.admin_audit_logs.count({ where }),
  ]);

  return {
    items: rows.map(serializeSummary),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

export async function getAdminAuditLog(id: string): Promise<AdminAuditLogDetail> {
  const row = await getDb().admin_audit_logs.findUnique({ where: { id } });

  if (row === null) {
    throw ApiError.notFound('Audit log entry not found.');
  }

  return {
    ...serializeSummary(row),
    before_data: row.before_data ?? null,
    after_data: row.after_data ?? null,
    ip_address: row.ip_address,
    user_agent: row.user_agent,
    request_id: row.request_id,
  };
}

const auditRetentionMs = 2 * 365 * 24 * 60 * 60 * 1000;

export async function purgeExpiredAdminAuditLogs(now: Date = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - auditRetentionMs);
  const result = await getDb().admin_audit_logs.deleteMany({
    where: { created_at: { lt: cutoff } },
  });

  return result.count;
}
