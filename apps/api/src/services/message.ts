import type {
  AdminMessageCreateRequest,
  AdminMessageInboxItem,
  AdminMessageInboxQuery,
  AdminMessageInboxResponse,
  AdminMessageListQuery,
  AdminMessageThreadSeenRequest,
  AdminMessageThreadSeenResponse,
  Message,
  MessageListResponse,
  SchoolMessageCreateRequest,
} from '@rbm/contracts';
import { Prisma } from '../generated/prisma/client.js';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { markRequestAudited } from '../lib/request-context.js';
import { recordAdminAudit } from './audit.js';
import { assertSchoolWritable, schoolForUser } from './school-access.js';
import { isSharedStageRow, serializeMessage } from './pipeline.js';

export async function createAdminMessage(
  adminId: string,
  input: AdminMessageCreateRequest,
): Promise<Message> {
  const db = getDb();
  const requirement = await db.requirements.findUnique({
    where: { id: input.requirement_id },
    select: { id: true },
  });

  if (requirement === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  let candidate: { id: string; teacher_id: string | null } | null = null;

  if (input.requirement_teacher_id !== undefined) {
    candidate = await db.requirement_teachers.findFirst({
      where: { id: input.requirement_teacher_id, requirement_id: requirement.id },
      select: { id: true, teacher_id: true },
    });

    if (candidate === null) {
      throw new ApiError('CANDIDATE_NOT_FOUND', 'Candidate not found on this requirement.');
    }
  }

  const row = await db.messages.create({
    data: {
      requirement_id: requirement.id,
      requirement_teacher_id: candidate?.id ?? null,
      teacher_id: candidate?.teacher_id ?? null,
      to_role: input.to_role,
      sent_by: adminId,
      message_body: input.message,
      sent_at: new Date(),
      seen_at: null,
    },
  });

  return serializeMessage(row);
}

export async function listAdminMessages(
  query: AdminMessageListQuery,
): Promise<MessageListResponse> {
  const db = getDb();
  const requirement = await db.requirements.findUnique({
    where: { id: query.requirement_id },
    select: { id: true },
  });

  if (requirement === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  if (query.requirement_teacher_id !== undefined) {
    const candidate = await db.requirement_teachers.findFirst({
      where: {
        id: query.requirement_teacher_id,
        requirement_id: requirement.id,
      },
      select: { id: true },
    });

    if (candidate === null) {
      throw ApiError.notFound('Candidate not found.');
    }
  }

  const rows = await db.messages.findMany({
    where: {
      requirement_id: requirement.id,
      ...(query.requirement_teacher_id === undefined
        ? {}
        : { requirement_teacher_id: query.requirement_teacher_id }),
    },
    orderBy: [{ sent_at: 'asc' }, { id: 'asc' }],
  });

  return { items: rows.map(serializeMessage) };
}

export async function listTeacherRequestMessages(
  userId: string,
  requestId: string,
): Promise<MessageListResponse> {
  const db = getDb();
  const teacher = await db.teachers.findUnique({
    where: { user_id: userId },
    select: { id: true },
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher profile not found.');
  }

  const row = await db.requirement_teachers.findFirst({
    where: { id: requestId, teacher_id: teacher.id },
    select: { id: true },
  });

  if (row === null) {
    throw ApiError.notFound('Request not found.');
  }

  const rows = await db.messages.findMany({
    where: {
      requirement_teacher_id: row.id,
      to_role: 'teacher',
    },
    orderBy: [{ sent_at: 'asc' }, { id: 'asc' }],
  });

  return { items: rows.map(serializeMessage) };
}

export async function createSchoolMessage(
  userId: string,
  requirementId: string,
  input: SchoolMessageCreateRequest,
): Promise<Message> {
  const db = getDb();
  const school = await schoolForUser(userId);
  const requirement = await db.requirements.findFirst({
    where: { id: requirementId, school_id: school.id },
    select: { id: true },
  });

  if (requirement === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  let candidate: { id: string; teacher_id: string | null } | null = null;

  if (input.requirement_teacher_id !== undefined) {
    const row = await db.requirement_teachers.findFirst({
      where: {
        id: input.requirement_teacher_id,
        requirement_id: requirement.id,
      },
      select: { id: true, teacher_id: true, status: true, reason_source: true },
    });

    if (row === null || !isSharedStageRow(row)) {
      throw new ApiError('CANDIDATE_NOT_FOUND', 'Candidate not found.');
    }

    candidate = row;
  }

  await assertSchoolWritable(userId);

  const row = await db.messages.create({
    data: {
      requirement_id: requirement.id,
      requirement_teacher_id: candidate?.id ?? null,
      teacher_id: candidate?.teacher_id ?? null,
      to_role: input.to_role,
      sent_by: userId,
      message_body: input.message,
      sent_at: new Date(),
      seen_at: null,
    },
  });

  return serializeMessage(row);
}

export async function listSchoolRequirementMessages(
  userId: string,
  requirementId: string,
): Promise<MessageListResponse> {
  const db = getDb();
  const school = await schoolForUser(userId);
  const requirement = await db.requirements.findFirst({
    where: { id: requirementId, school_id: school.id },
    select: { id: true },
  });

  if (requirement === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  const rows = await db.messages.findMany({
    where: {
      requirement_id: requirement.id,
      requirement_teacher_id: null,
      OR: [{ to_role: 'school' }, { sent_by: userId }],
    },
    orderBy: [{ sent_at: 'asc' }, { id: 'asc' }],
  });

  return { items: rows.map(serializeMessage) };
}

export async function markMessageSeen(
  userId: string,
  role: 'teacher' | 'school' | 'admin',
  messageId: string,
): Promise<Message> {
  const db = getDb();
  const message = await db.messages.findUnique({
    where: { id: messageId },
    include: {
      requirement_teachers: { select: { teacher_id: true } },
      requirements: { select: { school_id: true } },
    },
  });

  if (message === null) {
    throw ApiError.notFound('Message not found.');
  }

  let schoolBlocked = false;

  if (role === 'teacher') {
    const teacher = await db.teachers.findUnique({
      where: { user_id: userId },
      select: { id: true },
    });

    if (
      teacher === null ||
      message.to_role !== 'teacher' ||
      message.requirement_teacher_id === null ||
      message.requirement_teachers?.teacher_id !== teacher.id
    ) {
      throw ApiError.notFound('Message not found.');
    }
  } else if (role === 'school') {
    const school = await schoolForUser(userId);

    if (message.to_role !== 'school' || message.requirements?.school_id !== school.id) {
      throw ApiError.notFound('Message not found.');
    }

    schoolBlocked = school.is_active === false;
  } else if (message.to_role !== 'admin') {
    throw ApiError.notFound('Message not found.');
  }

  if (schoolBlocked) {
    throw new ApiError(
      'SCHOOL_BLOCKED',
      'This school account is blocked. Reads stay open, but writes are refused.',
    );
  }

  if (message.seen_at === null) {
    await db.messages.updateMany({
      where: { id: message.id, seen_at: null },
      data: { seen_at: new Date() },
    });
  }

  const updated = await db.messages.findUniqueOrThrow({ where: { id: message.id } });

  if (role === 'admin') {
    await recordAdminAudit(db, {
      action: 'messages.marked_seen',
      category: 'messages',
      entityType: 'message',
      entityId: message.id,
      summary: 'Marked an admin message as seen',
      after: { seen_at: updated.seen_at?.toISOString() ?? null },
    });
    markRequestAudited();
  }

  return serializeMessage(updated);
}

type InboxRow = {
  requirement_id: string;
  requirement_teacher_id: string | null;
  requirement_title: string | null;
  requirement_status: string;
  school_id: string | null;
  school_name: string | null;
  teacher_id: string | null;
  teacher_code: string | null;
  teacher_full_name: string | null;
  last_message_preview: string;
  last_message_at: Date;
  last_message_to_role: 'teacher' | 'school' | 'admin';
  unread_count: number;
  total_count: bigint;
};

function inboxFilters(query: AdminMessageInboxQuery): Prisma.Sql {
  const conditions: Prisma.Sql[] = [];

  if (query.kind === 'requirement') {
    conditions.push(Prisma.sql`t.requirement_teacher_id IS NULL`);
  } else if (query.kind === 'candidate') {
    conditions.push(Prisma.sql`t.requirement_teacher_id IS NOT NULL`);
  }

  if (query.requirement_id !== undefined) {
    conditions.push(Prisma.sql`t.requirement_id = ${query.requirement_id}::uuid`);
  }

  if (query.teacher_id !== undefined) {
    conditions.push(Prisma.sql`rt.teacher_id = ${query.teacher_id}::uuid`);
  }

  if (query.q !== undefined) {
    const pattern = `%${query.q}%`;
    conditions.push(Prisma.sql`(
      req.title ILIKE ${pattern}
      OR s.name ILIKE ${pattern}
      OR tch.full_name ILIKE ${pattern}
      OR tch.teacher_code ILIKE ${pattern}
    )`);
  }

  if (query.unread === 'true') {
    conditions.push(Prisma.sql`t.unread_count > 0`);
  } else if (query.unread === 'false') {
    conditions.push(Prisma.sql`t.unread_count = 0`);
  }

  if (conditions.length === 0) {
    return Prisma.empty;
  }

  return Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`;
}

const inboxCte = Prisma.sql`
  WITH threads AS (
    SELECT
      m.requirement_id,
      m.requirement_teacher_id,
      MAX(m.sent_at) AS last_message_at,
      COUNT(*) FILTER (WHERE m.to_role = 'admin' AND m.seen_at IS NULL)::int AS unread_count
    FROM messages m
    WHERE m.requirement_id IS NOT NULL
    GROUP BY m.requirement_id, m.requirement_teacher_id
  )
`;

export async function listAdminMessageThreads(
  query: AdminMessageInboxQuery,
): Promise<AdminMessageInboxResponse> {
  const db = getDb();
  const filters = inboxFilters(query);
  const countRows = await db.$queryRaw<{ total: bigint }[]>(Prisma.sql`
    ${inboxCte}
    SELECT COUNT(*)::bigint AS total
    FROM threads t
    JOIN requirements req ON req.id = t.requirement_id
    LEFT JOIN schools s ON s.id = req.school_id
    LEFT JOIN requirement_teachers rt ON rt.id = t.requirement_teacher_id
    LEFT JOIN teachers tch ON tch.id = rt.teacher_id
    ${filters}
  `);
  const total = Number(countRows[0]?.total ?? 0n);
  const offset = (query.page - 1) * query.limit;
  const rows = await db.$queryRaw<InboxRow[]>(Prisma.sql`
    ${inboxCte}
    SELECT
      t.requirement_id,
      t.requirement_teacher_id,
      req.title AS requirement_title,
      req.status AS requirement_status,
      req.school_id,
      s.name AS school_name,
      rt.teacher_id,
      tch.teacher_code,
      tch.full_name AS teacher_full_name,
      LEFT(COALESCE(last.message_body, ''), 160) AS last_message_preview,
      last.sent_at AS last_message_at,
      last.to_role AS last_message_to_role,
      t.unread_count,
      COUNT(*) OVER() AS total_count
    FROM threads t
    JOIN requirements req ON req.id = t.requirement_id
    LEFT JOIN schools s ON s.id = req.school_id
    LEFT JOIN requirement_teachers rt ON rt.id = t.requirement_teacher_id
    LEFT JOIN teachers tch ON tch.id = rt.teacher_id
    JOIN LATERAL (
      SELECT lm.message_body, lm.sent_at, lm.to_role
      FROM messages lm
      WHERE lm.requirement_id = t.requirement_id
        AND lm.requirement_teacher_id IS NOT DISTINCT FROM t.requirement_teacher_id
      ORDER BY lm.sent_at DESC, lm.id DESC
      LIMIT 1
    ) last ON TRUE
    ${filters}
    ORDER BY t.last_message_at DESC, t.requirement_id DESC, t.requirement_teacher_id DESC NULLS LAST
    LIMIT ${query.limit} OFFSET ${offset}
  `);

  const items: AdminMessageInboxItem[] = rows.map((row) => {
    const candidate = row.requirement_teacher_id !== null;

    return {
      requirement_teacher_id: row.requirement_teacher_id,
      thread_kind: candidate ? 'candidate' : 'requirement',
      requirement: {
        id: row.requirement_id,
        title: row.requirement_title,
        status: row.requirement_status,
      },
      school: {
        id: row.school_id,
        name: row.school_name,
      },
      teacher:
        candidate && row.teacher_id !== null && row.teacher_code !== null && row.teacher_full_name !== null
          ? {
              id: row.teacher_id,
              teacher_code: row.teacher_code,
              full_name: row.teacher_full_name,
            }
          : null,
      last_message_preview: row.last_message_preview,
      last_message_at: row.last_message_at.toISOString(),
      last_message_to_role: row.last_message_to_role,
      unread_count: Number(row.unread_count),
    };
  });

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

export async function markAdminMessageThreadSeen(
  input: AdminMessageThreadSeenRequest,
): Promise<AdminMessageThreadSeenResponse> {
  const db = getDb();
  const requirement = await db.requirements.findUnique({
    where: { id: input.requirement_id },
    select: { id: true },
  });

  if (requirement === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  if (input.requirement_teacher_id !== undefined) {
    const candidate = await db.requirement_teachers.findFirst({
      where: {
        id: input.requirement_teacher_id,
        requirement_id: requirement.id,
      },
      select: { id: true },
    });

    if (candidate === null) {
      throw ApiError.notFound('Candidate not found.');
    }
  }

  const now = new Date();
  const result = await db.messages.updateMany({
    where: {
      requirement_id: requirement.id,
      requirement_teacher_id: input.requirement_teacher_id ?? null,
      to_role: 'admin',
      seen_at: null,
    },
    data: { seen_at: now },
  });

  const threadKey = `${requirement.id}:${input.requirement_teacher_id ?? 'requirement'}`;
  await recordAdminAudit(db, {
    action: 'messages.thread_marked_seen',
    category: 'messages',
    entityType: 'message_thread',
    entityId: threadKey,
    summary: 'Marked admin message thread as seen',
    after: { marked_count: result.count, seen_at: result.count > 0 ? now.toISOString() : null },
  });
  markRequestAudited();

  return {
    requirement_id: requirement.id,
    requirement_teacher_id: input.requirement_teacher_id ?? null,
    marked_count: result.count,
    seen_at: result.count > 0 ? now.toISOString() : null,
  };
}
