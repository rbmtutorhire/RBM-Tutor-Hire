import type {
  AdminTeacherBulkRequest,
  AdminTeacherBulkResponse,
  AdminTeacherBulkResult,
  AdminTeacherCorrectionRequest,
  AdminTeacherDetail,
  AdminTeacherListQuery,
  AdminTeacherListResponse,
  AdminTeacherStrikeRequest,
  AdminTeacherStrikeResponse,
  TeacherStrike,
  TeacherSummary,
  TeacherVerificationHistory,
} from '@rbm/contracts';
import type { Prisma } from '../generated/prisma/client.js';

import { webBaseUrl } from '../config.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { setTeacherBan } from './admin.js';
import { notificationChannelAllowed } from './notifications.js';
import { createAdminDocumentPreviewUrl, serializeTeacherDocument } from './documents.js';
import {
  loadTeacherSummaryById,
  serializeTeacher,
  teacherSummaryInclude,
  uniqueClassSubjects,
  validateClassSubjects,
  type TeacherSummaryRow,
} from './teacher.js';

function stateConflict(message: string): ApiError {
  return new ApiError('ALREADY_EXISTS', message);
}

type AdminTeacherScope = {
  pendingOnly?: boolean;
};

function assertTeacherScope(
  teacher: { approval_status: string | null },
  options: AdminTeacherScope,
): void {
  if (options.pendingOnly === true && teacher.approval_status !== 'pending') {
    throw ApiError.notFound('Teacher not found.');
  }
}

async function teacherForAdmin(teacherId: string, options: AdminTeacherScope = {}) {
  const teacher = await getDb().teachers.findUnique({
    where: { id: teacherId },
    select: { id: true, is_deleted: true, approval_status: true },
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher not found.');
  }

  if (teacher.is_deleted === true) {
    throw new ApiError('TEACHER_DELETED', 'This teacher profile has been deleted.');
  }

  assertTeacherScope(teacher, options);
  return teacher;
}

function serializeStrike(strike: {
  id: string;
  strike_type: string | null;
  reason: string | null;
  added_by: string | null;
  created_at: Date | null;
}): TeacherStrike {
  return {
    id: strike.id,
    strike_type: strike.strike_type,
    reason: strike.reason,
    added_by: strike.added_by,
    created_at: (strike.created_at ?? new Date()).toISOString(),
  };
}

function serializeHistory(entry: {
  id: string;
  admin_id: string | null;
  previous_status: string | null;
  new_status: string | null;
  remarks: string | null;
  created_at: Date | null;
}): TeacherVerificationHistory {
  return {
    id: entry.id,
    admin_id: entry.admin_id,
    previous_status: entry.previous_status,
    new_status: entry.new_status,
    remarks: entry.remarks,
    created_at: (entry.created_at ?? new Date()).toISOString(),
  };
}

async function enqueueDecisionNotifications(
  tx: Prisma.TransactionClient,
  input: {
    teacherId: string;
    userId: string | null;
    email: string | null;
    teacherName: string;
    decision: 'approved' | 'rejected';
    reason: string | null;
    entityRef: string;
    now: Date;
  },
): Promise<void> {
  const templateKey = input.decision === 'approved' ? 'teacher_approved' : 'teacher_rejected';
  const payload: Prisma.InputJsonObject =
    input.decision === 'rejected'
      ? {
          teacher_name: input.teacherName,
          rejection_reason: input.reason ?? '',
          url: `${webBaseUrl()}/teacher/profile`,
        }
      : {
          teacher_name: input.teacherName,
          url: `${webBaseUrl()}/teacher/profile`,
        };

  if (
    input.email !== null &&
    input.email.length > 0 &&
    (await notificationChannelAllowed(tx, {
      role: 'teacher',
      channel: 'email',
      templateKey,
    }))
  ) {
    await tx.notification_logs.create({
      data: {
        user_id: input.userId,
        channel: 'email',
        template_key: templateKey,
        to_address: input.email,
        payload,
        status: 'pending',
        entity_ref: input.entityRef,
        created_at: input.now,
      },
    });
  }

  if (
    input.userId !== null &&
    (await notificationChannelAllowed(tx, {
      role: 'teacher',
      channel: 'in_app',
      templateKey,
    }))
  ) {
    await tx.notification_logs.create({
      data: {
        user_id: input.userId,
        channel: 'in_app',
        template_key: templateKey,
        to_address: input.userId,
        payload,
        status: 'pending',
        entity_ref: input.entityRef,
        created_at: input.now,
      },
    });
  }
}

export async function listAdminTeachers(
  query: AdminTeacherListQuery,
  options: AdminTeacherScope = {},
): Promise<AdminTeacherListResponse> {
  const db = getDb();
  const where: Prisma.teachersWhereInput = { is_deleted: false };

  if (options.pendingOnly === true) {
    where.approval_status = 'pending';
  }

  if (query.name !== undefined) {
    where.full_name = { contains: query.name, mode: 'insensitive' };
  }

  if (query.mobile !== undefined) {
    const users = await db.users.findMany({
      where: { role: 'teacher', mobile: { contains: query.mobile } },
      select: { id: true },
    });
    where.user_id = { in: users.map((user) => user.id) };
  }

  const districtIds =
    query.district_ids ?? (query.district_id === undefined ? undefined : [query.district_id]);

  if (districtIds !== undefined || query.state_id !== undefined) {
    where.teacher_districts = {
      some: {
        ...(districtIds === undefined ? {} : { district_id: { in: districtIds } }),
        ...(query.state_id === undefined ? {} : { districts: { state_id: query.state_id } }),
      },
    };
  }

  if (query.home_pincode !== undefined) {
    where.home_pincode = query.home_pincode;
  }

  if (query.subject_id !== undefined && query.class_id !== undefined) {
    where.teacher_class_subjects = {
      some: { subject_id: query.subject_id, class_id: query.class_id },
    };
  } else if (query.subject_id !== undefined) {
    where.teacher_subjects = { some: { subject_id: query.subject_id } };
  } else if (query.class_id !== undefined) {
    where.teacher_classes = { some: { class_id: query.class_id } };
  }

  if (query.experience_level_id !== undefined) {
    const level = await db.experience_levels.findUnique({
      where: { id: query.experience_level_id },
      select: { min_months: true, is_active: true },
    });

    if (level === null || !level.is_active || level.min_months === null) {
      throw ApiError.validation([
        {
          field: 'experience_level_id',
          issue: 'Choose an active experience level with a starting month.',
        },
      ]);
    }

    const nextLevel = await db.experience_levels.findFirst({
      where: { min_months: { gt: level.min_months } },
      orderBy: { min_months: 'asc' },
      select: { min_months: true },
    });
    const upperBound = nextLevel?.min_months ?? null;

    where.experience_months = {
      gte: level.min_months,
      ...(upperBound === null ? {} : { lt: upperBound }),
    };
  }

  if (query.status !== undefined) {
    where.account_status = query.status;
  }

  if (options.pendingOnly !== true && query.approved === 'true') {
    where.approval_status = 'approved';
  } else if (options.pendingOnly !== true && query.approved === 'false') {
    where.approval_status = { not: 'approved' };
  }

  if (options.pendingOnly !== true && query.approval_status !== undefined) {
    where.approval_status = query.approval_status;
  }

  if (query.submitted_before !== undefined) {
    where.submitted_for_review_at = { lte: new Date(query.submitted_before) };
  }

  const skip = (query.page - 1) * query.limit;
  const orderBy: Prisma.teachersOrderByWithRelationInput =
    query.sort === 'submitted_for_review_at:asc'
      ? { submitted_for_review_at: { sort: 'asc', nulls: 'last' } }
      : { created_at: 'desc' };

  const [rows, total] = await db.$transaction([
    db.teachers.findMany({
      where,
      include: teacherSummaryInclude,
      orderBy,
      skip,
      take: query.limit,
    }),
    db.teachers.count({ where }),
  ]);

  return {
    items: rows.map((row: TeacherSummaryRow) => serializeTeacher(row)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

export async function getAdminTeacher(
  teacherId: string,
  options: AdminTeacherScope = {},
): Promise<AdminTeacherDetail> {
  const db = getDb();
  const teacher = await db.teachers.findUnique({
    where: { id: teacherId },
    include: teacherSummaryInclude,
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher not found.');
  }

  assertTeacherScope(teacher, options);

  const [documents, strikes, verificationHistory] = await Promise.all([
    db.teacher_documents.findMany({
      where: { teacher_id: teacherId },
      orderBy: { uploaded_at: 'desc' },
    }),
    db.teacher_strikes.findMany({
      where: { teacher_id: teacherId },
      orderBy: { created_at: 'desc' },
    }),
    db.teacher_verification_history.findMany({
      where: { teacher_id: teacherId },
      orderBy: { created_at: 'desc' },
    }),
  ]);

  const user = teacher.users_teachers_user_idTousers;

  return {
    teacher: serializeTeacher(teacher),
    documents: documents.map((document) => serializeTeacherDocument(document)),
    strikes: strikes.map(serializeStrike),
    verification_history: verificationHistory.map(serializeHistory),
    user:
      user === null
        ? null
        : {
            user_id: user.id,
            email: user.email,
            mobile: user.mobile,
            whatsapp_verified: user.whatsapp_verified ?? false,
            account_status: user.account_status as 'draft' | 'inactive' | 'active' | 'suspended',
          },
  };
}

export async function approveAdminTeacher(
  teacherId: string,
  adminId: string,
  options: AdminTeacherScope = {},
): Promise<TeacherSummary> {
  const db = getDb();
  const now = new Date();

  await db.$transaction(async (tx) => {
    const teacher = await tx.teachers.findUnique({
      where: { id: teacherId },
      select: {
        id: true,
        user_id: true,
        full_name: true,
        approval_status: true,
        is_deleted: true,
        users_teachers_user_idTousers: { select: { email: true } },
      },
    });

    if (teacher === null) {
      throw ApiError.notFound('Teacher not found.');
    }

    if (teacher.is_deleted === true) {
      throw new ApiError('TEACHER_DELETED', 'This teacher profile has been deleted.');
    }

    if (options.pendingOnly === true && teacher.approval_status !== 'pending') {
      throw ApiError.notFound('Teacher not found.');
    }

    if (teacher.approval_status === 'approved') {
      return;
    }

    if (teacher.approval_status !== 'pending') {
      throw stateConflict('Only a pending teacher can be approved.');
    }

    await tx.teachers.update({
      where: { id: teacherId },
      data: {
        approval_status: 'approved',
        approved_by: adminId,
        approved_at: now,
        rejection_reason: null,
        account_status: 'active',
        updated_at: now,
      },
    });

    const history = await tx.teacher_verification_history.create({
      data: {
        teacher_id: teacherId,
        admin_id: adminId,
        previous_status: teacher.approval_status,
        new_status: 'approved',
        remarks: 'Teacher approved.',
        created_at: now,
      },
    });

    await enqueueDecisionNotifications(tx, {
      teacherId,
      userId: teacher.user_id,
      email: teacher.users_teachers_user_idTousers?.email ?? null,
      teacherName: teacher.full_name,
      decision: 'approved',
      reason: null,
      entityRef: history.id,
      now,
    });

    if (teacher.user_id !== null) {
      await tx.onboarding_events.create({
        data: {
          user_id: teacher.user_id,
          role: 'teacher',
          teacher_id: teacherId,
          event_name: 'approved',
          step: 'status',
          properties: {},
          created_at: now,
        },
      });
    }
  });

  return loadTeacherSummaryById(teacherId);
}

export async function rejectAdminTeacher(
  teacherId: string,
  adminId: string,
  reason: string,
  options: AdminTeacherScope = {},
): Promise<TeacherSummary> {
  const db = getDb();
  const now = new Date();

  await db.$transaction(async (tx) => {
    const teacher = await tx.teachers.findUnique({
      where: { id: teacherId },
      select: {
        id: true,
        user_id: true,
        full_name: true,
        approval_status: true,
        is_deleted: true,
        users_teachers_user_idTousers: { select: { email: true } },
      },
    });

    if (teacher === null) {
      throw ApiError.notFound('Teacher not found.');
    }

    if (teacher.is_deleted === true) {
      throw new ApiError('TEACHER_DELETED', 'This teacher profile has been deleted.');
    }

    if (options.pendingOnly === true && teacher.approval_status !== 'pending') {
      throw ApiError.notFound('Teacher not found.');
    }

    if (teacher.approval_status !== 'pending') {
      throw stateConflict('Only a pending teacher can be rejected.');
    }

    await tx.teachers.update({
      where: { id: teacherId },
      data: {
        approval_status: 'rejected',
        rejection_reason: reason,
        approved_by: adminId,
        approved_at: now,
        account_status: 'inactive',
        updated_at: now,
      },
    });

    const history = await tx.teacher_verification_history.create({
      data: {
        teacher_id: teacherId,
        admin_id: adminId,
        previous_status: teacher.approval_status,
        new_status: 'rejected',
        remarks: reason,
        created_at: now,
      },
    });

    await enqueueDecisionNotifications(tx, {
      teacherId,
      userId: teacher.user_id,
      email: teacher.users_teachers_user_idTousers?.email ?? null,
      teacherName: teacher.full_name,
      decision: 'rejected',
      reason,
      entityRef: history.id,
      now,
    });

    if (teacher.user_id !== null) {
      await tx.onboarding_events.create({
        data: {
          user_id: teacher.user_id,
          role: 'teacher',
          teacher_id: teacherId,
          event_name: 'rejected',
          step: 'status',
          properties: { rejection_reason: reason },
          created_at: now,
        },
      });
    }
  });

  return loadTeacherSummaryById(teacherId);
}

export async function bulkAdminTeachers(
  adminId: string,
  input: AdminTeacherBulkRequest,
  options: AdminTeacherScope = {},
): Promise<AdminTeacherBulkResponse> {
  const results: AdminTeacherBulkResult[] = [];

  for (const teacherId of input.teacher_ids) {
    try {
      if (input.action === 'approve') {
        await approveAdminTeacher(teacherId, adminId, options);
        results.push({ teacher_id: teacherId, status: 'approved' });
      } else {
        await rejectAdminTeacher(teacherId, adminId, input.reason ?? '', options);
        results.push({ teacher_id: teacherId, status: 'rejected' });
      }
    } catch (error) {
      if (error instanceof ApiError) {
        results.push({
          teacher_id: teacherId,
          status: 'failed',
          error_code: error.code,
        });
        continue;
      }

      throw error;
    }
  }

  return { results };
}

export async function previewAdminTeacherDocument(
  teacherId: string,
  documentId: string,
  options: AdminTeacherScope = {},
): Promise<{ preview_url: string; expires_in: number }> {
  await teacherForAdmin(teacherId, options);
  return createAdminDocumentPreviewUrl(teacherId, documentId);
}

export async function strikeAdminTeacher(
  teacherId: string,
  adminId: string,
  input: AdminTeacherStrikeRequest,
): Promise<AdminTeacherStrikeResponse> {
  const db = getDb();
  const now = new Date();

  const result = await db.$transaction(async (tx) => {
    const teacher = await tx.teachers.findUnique({
      where: { id: teacherId },
      select: {
        id: true,
        user_id: true,
        strike_count: true,
        is_deleted: true,
      },
    });

    if (teacher === null) {
      throw ApiError.notFound('Teacher not found.');
    }

    if (teacher.is_deleted === true) {
      throw new ApiError('TEACHER_DELETED', 'This teacher profile has been deleted.');
    }

    const strike = await tx.teacher_strikes.create({
      data: {
        teacher_id: teacherId,
        strike_type: input.strike_type,
        reason: input.reason,
        added_by: adminId,
        created_at: now,
      },
    });

    const updated = await tx.teachers.update({
      where: { id: teacherId },
      data: { strike_count: { increment: 1 }, updated_at: now },
      select: { strike_count: true },
    });

    return {
      strike_id: strike.id,
      strike_count: updated.strike_count ?? (teacher.strike_count ?? 0) + 1,
      user_id: teacher.user_id,
    };
  });

  const autoBanned = result.strike_count >= 3;

  if (autoBanned && result.user_id !== null) {
    await setTeacherBan(result.user_id, true);
  }

  return {
    strike_id: result.strike_id,
    strike_count: result.strike_count,
    auto_banned: autoBanned,
  };
}

async function validateIds(
  ids: string[],
  loader: (ids: string[]) => Promise<{ id: string }[]>,
  field: string,
): Promise<void> {
  const uniqueIds = [...new Set(ids)];
  const found = await loader(uniqueIds);

  if (found.length !== uniqueIds.length) {
    throw ApiError.validation([{ field, issue: 'contains unknown ids' }]);
  }
}

export async function correctAdminTeacher(
  teacherId: string,
  adminId: string,
  input: AdminTeacherCorrectionRequest,
): Promise<TeacherSummary> {
  await teacherForAdmin(teacherId);
  const db = getDb();
  const now = new Date();

  const pairs =
    input.class_subjects === undefined ? undefined : uniqueClassSubjects(input.class_subjects);

  if (pairs !== undefined) {
    await validateClassSubjects(pairs);
  }

  if (input.qualifications !== undefined) {
    await validateIds(
      input.qualifications.map((item) => item.qualification_id),
      (ids) =>
        db.qualifications.findMany({
          where: { id: { in: ids } },
          select: { id: true },
        }),
      'qualifications',
    );
  }

  if (input.district_ids !== undefined) {
    await validateIds(
      input.district_ids,
      (ids) =>
        db.districts.findMany({
          where: { id: { in: ids } },
          select: { id: true },
        }),
      'district_ids',
    );
  }

  await db.$transaction(async (tx) => {
    await tx.teachers.update({
      where: { id: teacherId },
      data: {
        full_name: input.full_name,
        gender: input.gender,
        date_of_birth:
          input.date_of_birth === undefined
            ? undefined
            : new Date(`${input.date_of_birth}T00:00:00.000Z`),
        marital_status: input.marital_status,
        english_level: input.english_level,
        has_conveyance: input.has_conveyance,
        experience_months: input.experience_months,
        expected_salary: input.expected_salary,
        salary_type: input.salary_type,
        about: input.about,
        updated_at: now,
      },
    });

    if (pairs !== undefined) {
      const subjectIds = [...new Set(pairs.map((pair) => pair.subject_id))];
      const classIds = [...new Set(pairs.map((pair) => pair.class_id))];

      await tx.teacher_class_subjects.deleteMany({ where: { teacher_id: teacherId } });
      await tx.teacher_class_subjects.createMany({
        data: pairs.map((pair) => ({
          teacher_id: teacherId,
          class_id: pair.class_id,
          subject_id: pair.subject_id,
        })),
      });

      await tx.teacher_subjects.deleteMany({ where: { teacher_id: teacherId } });
      await tx.teacher_subjects.createMany({
        data: subjectIds.map((subjectId) => ({ teacher_id: teacherId, subject_id: subjectId })),
      });

      await tx.teacher_classes.deleteMany({ where: { teacher_id: teacherId } });
      await tx.teacher_classes.createMany({
        data: classIds.map((classId) => ({ teacher_id: teacherId, class_id: classId })),
      });
    }

    if (input.qualifications !== undefined) {
      await tx.teacher_qualifications.deleteMany({ where: { teacher_id: teacherId } });
      if (input.qualifications.length > 0) {
        await tx.teacher_qualifications.createMany({
          data: input.qualifications.map((qualification) => ({
            teacher_id: teacherId,
            qualification_id: qualification.qualification_id,
            specialization: qualification.specialization,
            institute_name: qualification.institute_name,
            board_university: qualification.board_university,
            passing_year: qualification.passing_year,
            percentage: qualification.percentage,
          })),
        });
      }
    }

    if (input.district_ids !== undefined) {
      const districtIds = [...new Set(input.district_ids)];
      await tx.teacher_districts.deleteMany({ where: { teacher_id: teacherId } });
      await tx.teacher_districts.createMany({
        data: districtIds.map((districtId) => ({
          teacher_id: teacherId,
          district_id: districtId,
        })),
      });
    }

    await tx.teacher_verification_history.create({
      data: {
        teacher_id: teacherId,
        admin_id: adminId,
        previous_status: null,
        new_status: null,
        remarks: 'Manual profile correction.',
        created_at: now,
      },
    });
  });

  return loadTeacherSummaryById(teacherId);
}
