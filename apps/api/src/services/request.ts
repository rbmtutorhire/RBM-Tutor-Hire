import type {
  AdminRequestCard,
  AdminRequestCardListResponse,
  RequestCreateResponse,
  RequestListQuery,
  RequestSourceResponse,
  RequestRespondRequest,
  TeacherInterviewResponseRequest,
  TeacherRequest,
  TeacherRequestListResponse,
} from '@rbm/contracts';
import { requestCreateRequestSchema, requestSourceRequestSchema } from '@rbm/contracts';
import { randomInt } from 'node:crypto';
import { z } from 'zod';

import { webBaseUrl } from '../config.js';
import type { Prisma } from '../generated/prisma/client.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { notificationChannelAllowed } from './notifications.js';
import { stageHistory } from './pipeline.js';

const shortCodeAlphabet = 'ABCDEFGHJKLMNPQRTUVWXYZ2346789';
const shortCodeLength = 6;
const requestExpiryMs = 48 * 60 * 60 * 1000;
const emptyUuid = '00000000-0000-0000-0000-000000000000';
const pipelineStatuses = [
  'sourced',
  'sent',
  'interested',
  'sent_to_school',
  'selected',
  'interview_scheduled',
  'interview_completed',
  'final_selected',
  'joined',
  'rejected',
  'expired',
] as const;

type PipelineStatus = (typeof pipelineStatuses)[number];
type RequestResponse = 'yes' | 'no';
type ReasonSource = 'teacher' | 'school' | 'admin';

const requirementInclude = {
  requirements: {
    include: {
      subjects: true,
      classes: true,
      districts: true,
      schools: true,
    },
  },
  teachers: {
    include: {
      users_teachers_user_idTousers: {
        select: { id: true, email: true, mobile: true },
      },
    },
  },
  pipeline_status_history: {
    orderBy: { created_at: 'desc' },
  },
} satisfies Prisma.requirement_teachersInclude;

type RequirementTeacherRow = Prisma.requirement_teachersGetPayload<{
  include: typeof requirementInclude;
}>;

function pipelineStatus(value: string | null): PipelineStatus {
  return pipelineStatuses.includes(value as PipelineStatus)
    ? (value as PipelineStatus)
    : 'sourced';
}

function requestResponse(value: string | null): RequestResponse | null {
  return value === 'yes' || value === 'no' ? value : null;
}

function reasonSource(value: string | null): ReasonSource | null {
  return value === 'teacher' || value === 'school' || value === 'admin' ? value : null;
}

function isoDate(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

function isoTime(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(11, 19);
}

function salaryAmount(value: Prisma.Decimal | null): number | null {
  return value === null ? null : Number(value);
}

function requirementProjection(row: RequirementTeacherRow) {
  const requirement = row.requirements;
  const subject = requirement?.subjects ?? {
    id: requirement?.subject_id ?? emptyUuid,
    name: 'Unknown subject',
  };
  const teachingClass = requirement?.classes ?? {
    id: requirement?.class_id ?? emptyUuid,
    name: 'Unknown class',
  };
  const district = requirement?.districts ?? {
    id: requirement?.district_id ?? emptyUuid,
    name: 'Unknown district',
  };

  return {
    requirement,
    projected: {
      title: requirement?.title ?? null,
      subject: { id: subject.id, name: subject.name },
      class: { id: teachingClass.id, name: teachingClass.name },
      district: { id: district.id, name: district.name },
      salary_min: salaryAmount(requirement?.salary_min ?? null),
      salary_max: salaryAmount(requirement?.salary_max ?? null),
      hiring_type: requirement?.hiring_type ?? null,
    },
  };
}

function serializeTeacherRequest(row: RequirementTeacherRow): TeacherRequest {
  const { requirement, projected } = requirementProjection(row);
  const status = pipelineStatus(row.status);
  const interviewDate = isoDate(row.interview_date);
  const interviewTime = isoTime(row.interview_time);

  return {
    id: row.id,
    status,
    response: requestResponse(row.response),
    responded_at: row.responded_at === null ? null : row.responded_at.toISOString(),
    expires_at: row.expires_at === null ? null : row.expires_at.toISOString(),
    short_code: row.short_code,
    requirement: projected,
    interview:
      interviewDate === null || interviewTime === null
        ? null
        : {
            date: interviewDate,
            time: interviewTime,
            mode:
              row.interview_mode === 'online' || row.interview_mode === 'offline'
                ? row.interview_mode
                : null,
            status:
              row.interview_status === 'scheduled' ||
              row.interview_status === 'completed' ||
              row.interview_status === 'no_show'
                ? row.interview_status
                : null,
          },
    school:
      status === 'joined' && requirement?.schools != null
        ? { name: requirement.schools.name }
        : null,
    rejection: {
      reason: row.reason,
      reason_source: reasonSource(row.reason_source),
      rejected_at: row.rejected_at === null ? null : row.rejected_at.toISOString(),
    },
  };
}

function serializePipelineCard(row: RequirementTeacherRow): AdminRequestCard {
  const { requirement, projected } = requirementProjection(row);
  const teacher = row.teachers;
  const user = teacher?.users_teachers_user_idTousers ?? null;
  const interviewDate = isoDate(row.interview_date);
  const interviewTime = isoTime(row.interview_time);
  const school = requirement?.schools ?? null;

  return {
    id: row.id,
    status: pipelineStatus(row.status),
    response: requestResponse(row.response),
    responded_at: row.responded_at === null ? null : row.responded_at.toISOString(),
    expires_at: row.expires_at === null ? null : row.expires_at.toISOString(),
    created_at: (row.created_at ?? new Date()).toISOString(),
    short_code: row.short_code,
    reason: row.reason,
    reason_source: reasonSource(row.reason_source),
    rejected_at: row.rejected_at === null ? null : row.rejected_at.toISOString(),
    stage_history: stageHistory(row),
    status_history: row.pipeline_status_history.map((history) => ({
      previous_status:
        history.previous_status === null ? null : pipelineStatus(history.previous_status),
      new_status: pipelineStatus(history.new_status),
      changed_by: history.changed_by,
      created_at: history.created_at.toISOString(),
    })),
    interview:
      interviewDate === null || interviewTime === null
        ? null
        : {
            date: interviewDate,
            time: interviewTime,
            mode:
              row.interview_mode === 'online' || row.interview_mode === 'offline'
                ? row.interview_mode
                : null,
            status:
              row.interview_status === 'scheduled' ||
              row.interview_status === 'completed' ||
              row.interview_status === 'no_show'
                ? row.interview_status
                : null,
          },
    interview_notes: row.interview_notes,
    interview_feedback: row.interview_feedback,
    joined_on: isoDate(row.joined_on),
    salary_confirmed: row.salary_confirmed ?? false,
    salary_amount: salaryAmount(row.salary_amount),
    requirement: {
      id: requirement?.id ?? emptyUuid,
      title: projected.title,
      status: requirement?.status ?? 'draft',
      subject: projected.subject,
      class: projected.class,
      district: projected.district,
      salary_min: projected.salary_min,
      salary_max: projected.salary_max,
      hiring_type: projected.hiring_type,
      school_id: requirement?.school_id ?? null,
    },
    teacher: {
      id: teacher?.id ?? emptyUuid,
      teacher_code: teacher?.teacher_code ?? '',
      full_name: teacher?.full_name ?? 'Unknown teacher',
      email: user?.email ?? null,
      mobile: user?.mobile ?? null,
    },
    school: school === null ? null : { id: school.id, name: school.name },
  };
}

export async function getAdminRequestCard(id: string): Promise<AdminRequestCard> {
  const row = await getDb().requirement_teachers.findUnique({
    where: { id },
    include: requirementInclude,
  });

  if (row === null) {
    throw ApiError.notFound('Request not found.');
  }

  return serializePipelineCard(row);
}

function validationFields(error: z.ZodError): Array<{ field: string; issue: string }> {
  return error.issues.map((issue) => ({
    field: issue.path.length === 0 ? 'body' : issue.path.join('.'),
    issue: issue.message,
  }));
}

function generateShortCode(): string {
  let code = '';

  for (let index = 0; index < shortCodeLength; index += 1) {
    code += shortCodeAlphabet[randomInt(shortCodeAlphabet.length)];
  }

  return code;
}

async function uniqueShortCode(): Promise<string> {
  const db = getDb();

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = generateShortCode();
    const existing = await db.requirement_teachers.findUnique({
      where: { short_code: code },
      select: { id: true },
    });

    if (existing === null) {
      return code;
    }
  }

  throw new ApiError('INTERNAL_ERROR', 'Could not generate a unique request code.');
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

async function enqueueTeacherNewRequest(
  tx: Prisma.TransactionClient,
  input: {
    row: RequirementTeacherRow;
    requirement: NonNullable<RequirementTeacherRow['requirements']>;
    now: Date;
    personalNote: string | undefined;
  },
): Promise<void> {
  const teacher = input.row.teachers;
  const user = teacher?.users_teachers_user_idTousers ?? null;

  if (teacher === null || user === null) {
    return;
  }

  const requirement = input.requirement;
  const subject = requirement.subjects ?? { name: 'Unknown subject' };
  const teachingClass = requirement.classes ?? { name: 'Unknown class' };
  const district = requirement.districts ?? { name: 'Unknown district' };
  const minimum = salaryAmount(requirement.salary_min);
  const maximum = salaryAmount(requirement.salary_max);
  const salary =
    minimum === null
      ? 'Not specified'
      : maximum === null || maximum === minimum
        ? String(minimum)
        : `${minimum} - ${maximum}`;
  const payload: Prisma.InputJsonObject = {
    teacher_name: teacher.full_name,
    subject_name: subject.name,
    class_name: teachingClass.name,
    district_name: district.name,
    salary,
    short_code: input.row.short_code ?? '',
    expires_at: (input.row.expires_at ?? input.now).toISOString(),
    url: `${webBaseUrl()}/teacher/requests/${input.row.id}`,
    ...(input.personalNote === undefined ? {} : { personal_note: input.personalNote }),
  };
  const entityRef = input.row.short_code ?? '';

  if (input.row.short_code !== null) {
    if (
      user.mobile !== null &&
      user.mobile.length > 0 &&
      (await notificationChannelAllowed(tx, {
        role: 'teacher',
        channel: 'whatsapp',
        templateKey: 'teacher_new_request',
      }))
    ) {
      await tx.notification_logs.create({
        data: {
          user_id: user.id,
          channel: 'whatsapp',
          template_key: 'teacher_new_request',
          to_address: user.mobile,
          payload,
          status: 'pending',
          entity_ref: entityRef,
          created_at: input.now,
        },
      });
    }

    if (
      user.email.length > 0 &&
      (await notificationChannelAllowed(tx, {
        role: 'teacher',
        channel: 'email',
        templateKey: 'teacher_new_request',
      }))
    ) {
      await tx.notification_logs.create({
        data: {
          user_id: user.id,
          channel: 'email',
          template_key: 'teacher_new_request',
          to_address: user.email,
          payload,
          status: 'pending',
          entity_ref: entityRef,
          created_at: input.now,
        },
      });
    }

    if (
      await notificationChannelAllowed(tx, {
        role: 'teacher',
        channel: 'in_app',
        templateKey: 'teacher_new_request',
      })
    ) {
      await tx.notification_logs.create({
        data: {
          user_id: user.id,
          channel: 'in_app',
          template_key: 'teacher_new_request',
          to_address: user.id,
          payload,
          status: 'pending',
          entity_ref: entityRef,
          created_at: input.now,
        },
      });
    }
  }
}

async function enqueueAdminTeacherResponse(
  tx: Prisma.TransactionClient,
  input: {
    row: RequirementTeacherRow;
    requirement: NonNullable<RequirementTeacherRow['requirements']>;
    response: RequestResponse;
    now: Date;
  },
): Promise<void> {
  const teacher = input.row.teachers;
  const school = input.requirement.schools;
  const admins = await tx.users.findMany({
    where: { role: 'admin', account_status: 'active' },
    select: { id: true, mobile: true },
  });
  const payload: Prisma.InputJsonObject = {
    teacher_name: teacher?.full_name ?? 'Teacher',
    response: input.response === 'yes' ? 'YES' : 'NO',
    school_name: school?.name ?? '',
    url: `${webBaseUrl()}/admin/requests`,
  };

  for (const admin of admins) {
    const entityRef = `${input.row.short_code ?? ''}:response:${admin.id}`;

    if (
      admin.mobile !== null &&
      admin.mobile.length > 0 &&
      (await notificationChannelAllowed(tx, {
        role: 'admin',
        channel: 'whatsapp',
        templateKey: 'admin_teacher_response',
      }))
    ) {
      await tx.notification_logs.create({
        data: {
          user_id: admin.id,
          channel: 'whatsapp',
          template_key: 'admin_teacher_response',
          to_address: admin.mobile,
          payload,
          status: 'pending',
          entity_ref: entityRef,
          created_at: input.now,
        },
      });
    }

    if (
      await notificationChannelAllowed(tx, {
        role: 'admin',
        channel: 'in_app',
        templateKey: 'admin_teacher_response',
      })
    ) {
      await tx.notification_logs.create({
        data: {
          user_id: admin.id,
          channel: 'in_app',
          template_key: 'admin_teacher_response',
          to_address: admin.id,
          payload,
          status: 'pending',
          entity_ref: entityRef,
          created_at: input.now,
        },
      });
    }
  }
}

async function enqueueSchoolInterviewResponse(
  tx: Prisma.TransactionClient,
  input: {
    row: RequirementTeacherRow;
    requirement: NonNullable<RequirementTeacherRow['requirements']>;
    accept: boolean;
    now: Date;
  },
): Promise<void> {
  const school = input.requirement.schools;

  if (school === null || school.user_id === null) {
    return;
  }

  const schoolUser = await tx.users.findUnique({
    where: { id: school.user_id },
    select: { id: true, email: true },
  });

  if (schoolUser === null) {
    return;
  }

  const response = input.accept ? 'accepted' : 'declined';
  const payload: Prisma.InputJsonObject = {
    teacher_name: input.row.teachers?.full_name ?? 'Teacher',
    school_name: school.name,
    response,
    requirement_title: input.requirement.title ?? 'Requirement',
    url: `${webBaseUrl()}/school/requirements/${input.requirement.id}/candidates/${input.row.id}`,
  };
  const entityRef = `${input.row.id}:interview:${response}`;
  const rows: Prisma.notification_logsCreateManyInput[] = [];

  if (
    schoolUser.email.length > 0 &&
    (await notificationChannelAllowed(tx, {
      role: 'school',
      channel: 'email',
      templateKey: 'school_interview_response',
    }))
  ) {
    rows.push({
      user_id: schoolUser.id,
      channel: 'email',
      template_key: 'school_interview_response',
      to_address: schoolUser.email,
      payload,
      status: 'pending',
      entity_ref: entityRef,
      created_at: input.now,
    });
  }

  if (
    await notificationChannelAllowed(tx, {
      role: 'school',
      channel: 'in_app',
      templateKey: 'school_interview_response',
    })
  ) {
    rows.push({
      user_id: schoolUser.id,
      channel: 'in_app',
      template_key: 'school_interview_response',
      to_address: schoolUser.id,
      payload,
      status: 'pending',
      entity_ref: entityRef,
      created_at: input.now,
    });
  }

  await tx.notification_logs.createMany({
    data: rows,
    skipDuplicates: true,
  });
}

export async function sendTeacherRequest(
  rawBody: unknown,
): Promise<{ created: boolean; data: RequestCreateResponse }> {
  const db = getDb();
  const idCheck = z
    .object({ requirement_id: z.uuid(), teacher_id: z.uuid() })
    .safeParse(rawBody);

  if (!idCheck.success) {
    const parsed = requestCreateRequestSchema.safeParse(rawBody);

    if (!parsed.success) {
      throw ApiError.validation(validationFields(parsed.error));
    }
  }

  const parsedIds = idCheck.success
    ? idCheck.data
    : requestCreateRequestSchema.parse(rawBody);
  const requirement = await db.requirements.findUnique({
    where: { id: parsedIds.requirement_id },
    include: {
      schools: true,
      subjects: true,
      classes: true,
      districts: true,
    },
  });

  if (requirement === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  if (requirement.schools === null || requirement.schools.approval_status !== 'approved') {
    throw new ApiError('SCHOOL_NOT_VERIFIED', 'This school is not verified.');
  }

  const teacher = await db.teachers.findUnique({
    where: { id: parsedIds.teacher_id },
    select: {
      id: true,
      approval_status: true,
      is_deleted: true,
    },
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher not found.');
  }

  if (teacher.approval_status !== 'approved') {
    throw new ApiError('TEACHER_NOT_APPROVED', 'This teacher is not approved.');
  }

  if (teacher.is_deleted === true) {
    throw new ApiError('TEACHER_DELETED', 'This teacher profile has been deleted.');
  }

  const settings = await db.platform_settings.findUnique({ where: { id: 1 } });
  const acceptance =
    settings === null
      ? null
      : await db.teacher_agreement_acceptances.findUnique({
          where: {
            teacher_id_terms_version: {
              teacher_id: teacher.id,
              terms_version: settings.terms_version,
            },
          },
          select: { id: true },
        });

  if (acceptance === null) {
    throw new ApiError(
      'AGREEMENT_REQUIRED',
      'The teacher must accept the current commission agreement.',
    );
  }

  if (requirement.status !== 'open') {
    throw new ApiError('REQUIREMENT_CLOSED', 'This requirement is not open.');
  }

  const existingRow = await db.requirement_teachers.findUnique({
    where: {
      requirement_id_teacher_id: {
        requirement_id: requirement.id,
        teacher_id: teacher.id,
      },
    },
    select: { id: true },
  });

  if (existingRow !== null) {
    throw new ApiError(
      'ALREADY_REQUESTED',
      'This teacher has already been requested for this requirement.',
    );
  }

  const parsed = requestCreateRequestSchema.safeParse(rawBody);

  if (!parsed.success) {
    throw ApiError.validation(validationFields(parsed.error));
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + requestExpiryMs);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const shortCode = await uniqueShortCode();

    try {
      const createdId = await db.$transaction(async (tx) => {
        const created = await tx.requirement_teachers.create({
          data: {
            requirement_id: requirement.id,
            teacher_id: teacher.id,
            status: 'sent',
            short_code: shortCode,
            expires_at: expiresAt,
            created_at: now,
          },
          select: { id: true },
        });

        await tx.requirements.update({
          where: { id: requirement.id },
          data: { source_count: { increment: 1 } },
        });

        const row = await tx.requirement_teachers.findUniqueOrThrow({
          where: { id: created.id },
          include: requirementInclude,
        });

        await enqueueTeacherNewRequest(tx, {
          row,
          requirement,
          now,
          personalNote: parsed.data.personal_note,
        });

        return created.id;
      });

      const row = await db.requirement_teachers.findUniqueOrThrow({
        where: { id: createdId },
        select: { id: true, status: true, short_code: true, expires_at: true },
      });

      return {
        created: true,
        data: {
          id: row.id,
          status: 'sent',
          short_code: row.short_code ?? shortCode,
          expires_at: (row.expires_at ?? expiresAt).toISOString(),
        },
      };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        const concurrentRow = await db.requirement_teachers.findUnique({
          where: {
            requirement_id_teacher_id: {
              requirement_id: requirement.id,
              teacher_id: teacher.id,
            },
          },
          select: { id: true },
        });

        if (concurrentRow !== null) {
          throw new ApiError(
            'ALREADY_REQUESTED',
            'This teacher has already been requested for this requirement.',
          );
        }

        if (attempt < 7) {
          continue;
        }
      }

      throw error;
    }
  }

  throw new ApiError('INTERNAL_ERROR', 'Could not create the request.');
}

export async function sourceTeacherRequest(
  rawBody: unknown,
): Promise<{ created: boolean; data: RequestSourceResponse }> {
  const db = getDb();
  const parsed = requestSourceRequestSchema.safeParse(rawBody);

  if (!parsed.success) {
    throw ApiError.validation(validationFields(parsed.error));
  }

  const requirement = await db.requirements.findUnique({
    where: { id: parsed.data.requirement_id },
    include: { schools: true },
  });

  if (requirement === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  if (requirement.schools === null || requirement.schools.approval_status !== 'approved') {
    throw new ApiError('SCHOOL_NOT_VERIFIED', 'This school is not verified.');
  }

  const teacher = await db.teachers.findUnique({
    where: { id: parsed.data.teacher_id },
    select: { id: true, approval_status: true, is_deleted: true },
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher not found.');
  }

  if (teacher.approval_status !== 'approved') {
    throw new ApiError('TEACHER_NOT_APPROVED', 'This teacher is not approved.');
  }

  if (teacher.is_deleted === true) {
    throw new ApiError('TEACHER_DELETED', 'This teacher profile has been deleted.');
  }

  if (requirement.status !== 'open') {
    throw new ApiError('REQUIREMENT_CLOSED', 'This requirement is not open.');
  }

  const existingRow = await db.requirement_teachers.findUnique({
    where: {
      requirement_id_teacher_id: {
        requirement_id: requirement.id,
        teacher_id: teacher.id,
      },
    },
    select: { id: true },
  });

  if (existingRow !== null) {
    throw new ApiError(
      'ALREADY_REQUESTED',
      'This teacher has already been requested for this requirement.',
    );
  }

  try {
    const row = await db.requirement_teachers.create({
      data: {
        requirement_id: requirement.id,
        teacher_id: teacher.id,
        status: 'sourced',
        created_at: new Date(),
      },
      select: { id: true },
    });

    return { created: true, data: { id: row.id, status: 'sourced' } };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError(
        'ALREADY_REQUESTED',
        'This teacher has already been requested for this requirement.',
      );
    }

    throw error;
  }
}

export async function sendSourcedRequest(
  id: string,
): Promise<{ created: boolean; data: RequestCreateResponse }> {
  const db = getDb();
  const row = await db.requirement_teachers.findUnique({
    where: { id },
    include: requirementInclude,
  });

  if (row === null) {
    throw ApiError.notFound('Request not found.');
  }

  if (row.status !== 'sourced') {
    throw new ApiError(
      'INVALID_STAGE_TRANSITION',
      'Only a sourced card can be sent as a request.',
    );
  }

  const requirement = row.requirements;

  if (requirement === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  if (requirement.schools === null || requirement.schools.approval_status !== 'approved') {
    throw new ApiError('SCHOOL_NOT_VERIFIED', 'This school is not verified.');
  }

  const teacher = row.teachers;

  if (teacher === null) {
    throw ApiError.notFound('Teacher not found.');
  }

  if (teacher.approval_status !== 'approved') {
    throw new ApiError('TEACHER_NOT_APPROVED', 'This teacher is not approved.');
  }

  if (teacher.is_deleted === true) {
    throw new ApiError('TEACHER_DELETED', 'This teacher profile has been deleted.');
  }

  const settings = await db.platform_settings.findUnique({ where: { id: 1 } });
  const acceptance =
    settings === null
      ? null
      : await db.teacher_agreement_acceptances.findUnique({
          where: {
            teacher_id_terms_version: {
              teacher_id: teacher.id,
              terms_version: settings.terms_version,
            },
          },
          select: { id: true },
        });

  if (acceptance === null) {
    throw new ApiError(
      'AGREEMENT_REQUIRED',
      'The teacher must accept the current commission agreement.',
    );
  }

  if (requirement.status !== 'open') {
    throw new ApiError('REQUIREMENT_CLOSED', 'This requirement is not open.');
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + requestExpiryMs);

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const shortCode = await uniqueShortCode();

    try {
      const result = await db.$transaction(async (tx) => {
        const updated = await tx.requirement_teachers.updateMany({
          where: { id, status: 'sourced' },
          data: {
            status: 'sent',
            short_code: shortCode,
            expires_at: expiresAt,
          },
        });

        if (updated.count !== 1) {
          throw new ApiError(
            'INVALID_STAGE_TRANSITION',
            'Only a sourced card can be sent as a request.',
          );
        }

        await tx.requirements.update({
          where: { id: requirement.id },
          data: { source_count: { increment: 1 } },
        });

        const updatedRow = await tx.requirement_teachers.findUniqueOrThrow({
          where: { id },
          include: requirementInclude,
        });

        await enqueueTeacherNewRequest(tx, {
          row: updatedRow,
          requirement,
          now,
          personalNote: undefined,
        });

        return updatedRow;
      });

      return {
        created: true,
        data: {
          id: result.id,
          status: 'sent',
          short_code: result.short_code ?? shortCode,
          expires_at: (result.expires_at ?? expiresAt).toISOString(),
        },
      };
    } catch (error) {
      if (isUniqueConstraintError(error) && attempt < 7) {
        continue;
      }

      throw error;
    }
  }

  throw new ApiError('INTERNAL_ERROR', 'Could not send the request.');
}

async function ownTeacher(userId: string): Promise<{ id: string }> {
  const teacher = await getDb().teachers.findUnique({
    where: { user_id: userId },
    select: { id: true },
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher profile not found.');
  }

  return teacher;
}

export async function listTeacherRequests(
  userId: string,
  query: { page?: number; limit?: number } = {},
): Promise<TeacherRequestListResponse> {
  const teacher = await ownTeacher(userId);
  const page = query.page ?? 1;
  const limit = query.limit ?? 50;
  const db = getDb();
  const where: Prisma.requirement_teachersWhereInput = { teacher_id: teacher.id };
  const [rows, total] = await db.$transaction([
    db.requirement_teachers.findMany({
      where,
      include: requirementInclude,
      orderBy: { created_at: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    db.requirement_teachers.count({ where }),
  ]);

  return {
    items: rows.map((row) => serializeTeacherRequest(row)),
    pagination: {
      page,
      limit,
      total,
      total_pages: Math.ceil(total / limit),
    },
  };
}

export async function getTeacherRequest(userId: string, id: string): Promise<TeacherRequest> {
  const teacher = await ownTeacher(userId);
  const row = await getDb().requirement_teachers.findFirst({
    where: { id, teacher_id: teacher.id },
    include: requirementInclude,
  });

  if (row === null) {
    throw ApiError.notFound('Request not found.');
  }

  return serializeTeacherRequest(row);
}

export async function respondToTeacherRequest(
  userId: string,
  id: string,
  input: RequestRespondRequest,
): Promise<TeacherRequest> {
  const teacher = await ownTeacher(userId);
  const db = getDb();

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.requirement_teachers.findFirst({
      where: { id, teacher_id: teacher.id },
      select: { id: true, status: true },
    });

    if (existing === null) {
      throw ApiError.notFound('Request not found.');
    }

    const now = new Date();

    if (existing.status !== 'sent') {
      throw new ApiError('INVALID_STAGE_TRANSITION', 'This request can no longer be answered.');
    }

    const updating =
      input.response === 'yes'
        ? {
            status: 'interested',
            response: 'yes',
            responded_at: now,
            expires_at: null,
          }
        : {
            status: 'rejected',
            response: 'no',
            responded_at: now,
            expires_at: null,
            reason: 'declined by teacher',
            reason_source: 'teacher',
            rejected_at: now,
          };

    const updated = await tx.requirement_teachers.updateMany({
      where: { id, teacher_id: teacher.id, status: 'sent' },
      data: updating,
    });

    if (updated.count !== 1) {
      throw new ApiError('INVALID_STAGE_TRANSITION', 'This request can no longer be answered.');
    }

    const row = await tx.requirement_teachers.findUniqueOrThrow({
      where: { id },
      include: requirementInclude,
    });

    if (row.requirements !== null) {
      await enqueueAdminTeacherResponse(tx, {
        row,
        requirement: row.requirements,
        response: input.response,
        now,
      });
    }

    return row;
  });

  return serializeTeacherRequest(result);
}

export async function respondToTeacherInterview(
  userId: string,
  id: string,
  input: TeacherInterviewResponseRequest,
): Promise<TeacherRequest> {
  const teacher = await ownTeacher(userId);
  const db = getDb();

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.requirement_teachers.findFirst({
      where: { id, teacher_id: teacher.id },
      select: { id: true, status: true },
    });

    if (existing === null) {
      throw ApiError.notFound('Request not found.');
    }

    if (existing.status !== 'interview_scheduled') {
      throw new ApiError(
        'INVALID_STAGE_TRANSITION',
        'This interview can no longer be answered.',
      );
    }

    const now = new Date();

    if (!input.accept) {
      const updated = await tx.requirement_teachers.updateMany({
        where: { id, teacher_id: teacher.id, status: 'interview_scheduled' },
        data: {
          status: 'rejected',
          reason: 'declined interview',
          reason_source: 'teacher',
          rejected_at: now,
        },
      });

      if (updated.count !== 1) {
        throw new ApiError(
          'INVALID_STAGE_TRANSITION',
          'This interview can no longer be answered.',
        );
      }
    }

    const row = await tx.requirement_teachers.findUniqueOrThrow({
      where: { id },
      include: requirementInclude,
    });

    if (row.requirements !== null) {
      await enqueueSchoolInterviewResponse(tx, {
        row,
        requirement: row.requirements,
        accept: input.accept,
        now,
      });
    }

    return row;
  });

  return serializeTeacherRequest(result);
}

export async function listAdminRequests(query: RequestListQuery): Promise<AdminRequestCardListResponse> {
  const db = getDb();
  const where: Prisma.requirement_teachersWhereInput = {};

  if (query.status !== undefined) {
    where.status = query.status;
  }

  if (query.requirement_id !== undefined) {
    where.requirement_id = query.requirement_id;
  }

  if (query.teacher_id !== undefined) {
    where.teacher_id = query.teacher_id;
  }

  if (query.date_from !== undefined || query.date_to !== undefined) {
    where.created_at = {
      ...(query.date_from === undefined ? {} : { gte: new Date(query.date_from) }),
      ...(query.date_to === undefined ? {} : { lte: new Date(query.date_to) }),
    };
  }

  const countWhere: Prisma.requirement_teachersWhereInput = { ...where };
  delete countWhere.status;

  const skip = (query.page - 1) * query.limit;
  const [rows, total, grouped] = await db.$transaction([
    db.requirement_teachers.findMany({
      where,
      include: requirementInclude,
      orderBy: { created_at: 'desc' },
      skip,
      take: query.limit,
    }),
    db.requirement_teachers.count({ where }),
    db.requirement_teachers.groupBy({
      by: ['status'],
      where: countWhere,
      orderBy: { status: 'asc' },
      _count: { _all: true },
    }),
  ]);

  const statusCounts: Record<PipelineStatus, number> = {
    sourced: 0,
    sent: 0,
    interested: 0,
    sent_to_school: 0,
    selected: 0,
    interview_scheduled: 0,
    interview_completed: 0,
    final_selected: 0,
    joined: 0,
    rejected: 0,
    expired: 0,
  };

  for (const group of grouped) {
    const key = pipelineStatus(group.status);
    const count = (group._count as { _all?: number } | undefined)?._all ?? 0;
    statusCounts[key] += count;
  }

  return {
    items: rows.map((row) => serializePipelineCard(row)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
    status_counts: statusCounts,
  };
}