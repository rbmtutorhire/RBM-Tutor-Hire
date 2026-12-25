import type {
  AdminPipelineResyncRequest,
  AdminRequestCard,
  PipelineCard,
  SchoolPipelineInterviewCompleteRequest,
  SchoolPipelineMarkJoinedRequest,
  SchoolPipelineMarkJoinedResponse,
  SchoolPipelineNoShowResponse,
  SchoolPipelineRejectRequest,
  SchoolPipelineScheduleInterviewRequest,
} from '@rbm/contracts';
import type { Prisma } from '../generated/prisma/client.js';
import { webBaseUrl } from '../config.js';
import { getDb, type Db } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { utcToIndiaDateAndTime } from '../lib/india-time.js';
import { notificationChannelAllowed } from './notifications.js';
import { isSharedStageRow, pipelineCardInclude, serializePipelineCard } from './pipeline.js';
import { getAdminRequestCard } from './request.js';
import type { schoolForUser } from './school-access.js';

type NotificationChannel = 'whatsapp' | 'email' | 'in_app';

const schoolActionInclude = {
  requirements: {
    select: {
      id: true,
      school_id: true,
      title: true,
      subjects: { select: { name: true } },
      classes: { select: { name: true } },
      schools: {
        select: {
          id: true,
          name: true,
          user_id: true,
          approval_status: true,
          is_active: true,
        },
      },
    },
  },
  teachers: {
    select: {
      id: true,
      full_name: true,
      approval_status: true,
      user_id: true,
      users_teachers_user_idTousers: {
        select: { id: true, email: true, mobile: true },
      },
    },
  },
} satisfies Prisma.requirement_teachersInclude;

type ActionRow = Prisma.requirement_teachersGetPayload<{
  include: typeof schoolActionInclude;
}>;

type NotificationRecipient = {
  id: string;
  email?: string | null;
  mobile?: string | null;
};

type Client = Db | Prisma.TransactionClient;

const preJoinedRejectableStatuses = new Set([
  'sent_to_school',
  'selected',
  'interview_scheduled',
  'interview_completed',
  'final_selected',
]);

function blockedSchoolError(): ApiError {
  return new ApiError(
    'SCHOOL_BLOCKED',
    'This school account is blocked. Reads stay open, but writes are refused.',
  );
}

function invalidTransitionError(): ApiError {
  return new ApiError('INVALID_STAGE_TRANSITION', 'This candidate cannot move to that stage.');
}

function assertSchoolWritable(school: { is_active: boolean | null }): void {
  if (school.is_active === false) {
    throw blockedSchoolError();
  }
}

async function schoolActionRow(
  client: Client,
  userId: string,
  id: string,
): Promise<{ school: Awaited<ReturnType<typeof schoolForUser>>; row: ActionRow }> {
  const school = await client.schools.findUnique({ where: { user_id: userId } });

  if (school === null) {
    throw ApiError.notFound('Candidate not found.');
  }

  const row = await client.requirement_teachers.findUnique({
    where: { id },
    include: schoolActionInclude,
  });

  if (
    row === null ||
    row.teachers === null ||
    row.requirements === null ||
    row.requirements.school_id !== school.id ||
    !isSharedStageRow(row)
  ) {
    throw ApiError.notFound('Candidate not found.');
  }

  return { school, row };
}

async function loadSchoolCard(id: string, userId: string): Promise<PipelineCard> {
  const row = await getDb().requirement_teachers.findUnique({
    where: { id },
    include: pipelineCardInclude,
  });

  if (row === null) {
    throw ApiError.notFound('Candidate not found.');
  }

  return serializePipelineCard(row, { role: 'school', userId });
}

async function enqueueNotification(
  tx: Prisma.TransactionClient,
  input: {
    role: 'admin' | 'teacher' | 'school';
    recipient: NotificationRecipient;
    templateKey: string;
    channels: readonly NotificationChannel[];
    payload: Prisma.InputJsonObject;
    entityRef: string;
    now: Date;
  },
): Promise<void> {
  const rows: Prisma.notification_logsCreateManyInput[] = [];

  for (const channel of input.channels) {
    if (
      !(await notificationChannelAllowed(tx, {
        role: input.role,
        channel,
        templateKey: input.templateKey,
      }))
    ) {
      continue;
    }

    const toAddress =
      channel === 'in_app'
        ? input.recipient.id
        : channel === 'email'
          ? input.recipient.email ?? null
          : input.recipient.mobile ?? null;

    if (toAddress === null || toAddress.length === 0) {
      continue;
    }

    rows.push({
      user_id: input.recipient.id,
      channel,
      template_key: input.templateKey,
      to_address: toAddress,
      payload: input.payload,
      status: 'pending',
      entity_ref: input.entityRef,
      created_at: input.now,
    });
  }

  if (rows.length > 0) {
    await tx.notification_logs.createMany({ data: rows, skipDuplicates: true });
  }
}

async function enqueueJoinedToAdmins(
  tx: Prisma.TransactionClient,
  input: {
    row: ActionRow;
    commissionAmount: number;
    now: Date;
  },
): Promise<void> {
  const requirement = input.row.requirements;
  const teacher = input.row.teachers;

  if (requirement === null || teacher === null) {
    return;
  }

  const admins = await tx.users.findMany({
    where: { role: 'admin', account_status: 'active' },
    select: { id: true, email: true, mobile: true },
  });
  const payload: Prisma.InputJsonObject = {
    teacher_name: teacher.full_name,
    subject_name: requirement.subjects?.name ?? '',
    class_name: requirement.classes?.name ?? '',
    commission_amount: `INR ${input.commissionAmount}`,
    url: `${webBaseUrl()}/admin/requests`,
  };

  for (const admin of admins) {
    await enqueueNotification(tx, {
      role: 'admin',
      recipient: admin,
      templateKey: 'teacher_joined',
      channels: ['email', 'in_app'],
      payload,
      entityRef: `${input.row.id}:${admin.id}`,
      now: input.now,
    });
  }
}

export async function assertSchoolActionAccess(userId: string, id: string): Promise<void> {
  const { school } = await schoolActionRow(getDb(), userId, id);
  assertSchoolWritable(school);
}

export async function sendPipelineToSchool(id: string): Promise<AdminRequestCard> {
  const db = getDb();
  const now = new Date();

  await db.$transaction(async (tx) => {
    const row = await tx.requirement_teachers.findUnique({
      where: { id },
      include: schoolActionInclude,
    });

    if (row === null || row.requirements === null || row.teachers === null) {
      throw ApiError.notFound('Request not found.');
    }

    const school = row.requirements.schools;

    if (school === null || school.approval_status !== 'approved') {
      throw new ApiError('SCHOOL_NOT_VERIFIED', 'This school is not verified.');
    }

    if (row.teachers.approval_status !== 'approved') {
      throw new ApiError('TEACHER_NOT_APPROVED', 'This teacher is not approved.');
    }

    if (row.status !== 'interested') {
      throw invalidTransitionError();
    }

    const updated = await tx.requirement_teachers.updateMany({
      where: { id, status: 'interested' },
      data: { status: 'sent_to_school' },
    });

    if (updated.count !== 1) {
      throw invalidTransitionError();
    }

    const schoolUser =
      school.user_id === null
        ? null
        : await tx.users.findUnique({
            where: { id: school.user_id },
            select: { id: true, email: true, mobile: true },
          });

    if (schoolUser !== null) {
      const payload: Prisma.InputJsonObject = {
        teacher_name: row.teachers.full_name,
        subject_name: row.requirements.subjects?.name ?? '',
        class_name: row.requirements.classes?.name ?? '',
        url: `${webBaseUrl()}/school/requirements/${row.requirements.id}/candidates/${row.id}`,
      };

      await enqueueNotification(tx, {
        role: 'school',
        recipient: schoolUser,
        templateKey: 'school_candidate_sent',
        channels: ['email', 'in_app'],
        payload,
        entityRef: row.id,
        now,
      });
    }
  });

  return getAdminRequestCard(id);
}

export async function selectSchoolCandidate(userId: string, id: string): Promise<PipelineCard> {
  const now = new Date();

  await getDb().$transaction(async (tx) => {
    const { school, row } = await schoolActionRow(tx, userId, id);
    assertSchoolWritable(school);

    if (row.status !== 'sent_to_school') {
      throw invalidTransitionError();
    }

    const updated = await tx.requirement_teachers.updateMany({
      where: { id, status: 'sent_to_school' },
      data: { status: 'selected' },
    });

    if (updated.count !== 1) {
      throw invalidTransitionError();
    }

    const teacher = row.teachers;
    const requirement = row.requirements;
    const teacherUser = teacher?.users_teachers_user_idTousers ?? null;

    if (teacher !== null && requirement !== null && teacherUser !== null) {
      const payload: Prisma.InputJsonObject = {
        teacher_name: teacher.full_name,
        subject_name: requirement.subjects?.name ?? '',
        class_name: requirement.classes?.name ?? '',
        url: `${webBaseUrl()}/teacher/requests/${row.id}`,
      };

      await enqueueNotification(tx, {
        role: 'teacher',
        recipient: teacherUser,
        templateKey: 'teacher_selected',
        channels: ['email', 'in_app'],
        payload,
        entityRef: row.id,
        now,
      });
    }
  });

  return loadSchoolCard(id, userId);
}

export async function rejectSchoolCandidate(
  userId: string,
  id: string,
  input: SchoolPipelineRejectRequest,
): Promise<PipelineCard> {
  const now = new Date();

  await getDb().$transaction(async (tx) => {
    const { school, row } = await schoolActionRow(tx, userId, id);
    assertSchoolWritable(school);

    if (row.status === null || !preJoinedRejectableStatuses.has(row.status)) {
      throw invalidTransitionError();
    }

    const updated = await tx.requirement_teachers.updateMany({
      where: { id, status: row.status },
      data: {
        status: 'rejected',
        reason: input.reason,
        reason_source: 'school',
        rejected_at: now,
      },
    });

    if (updated.count !== 1) {
      throw invalidTransitionError();
    }
  });

  return loadSchoolCard(id, userId);
}

export async function scheduleSchoolInterview(
  userId: string,
  id: string,
  input: SchoolPipelineScheduleInterviewRequest,
): Promise<PipelineCard> {
  const now = new Date();
  const { date, time } = utcToIndiaDateAndTime(new Date(input.scheduled_at));
  const interviewDate = new Date(`${date}T00:00:00.000Z`);
  const interviewTime = new Date(`1970-01-01T${time}.000Z`);

  await getDb().$transaction(async (tx) => {
    const { school, row } = await schoolActionRow(tx, userId, id);
    assertSchoolWritable(school);

    if (row.status !== 'selected') {
      throw invalidTransitionError();
    }

    const updated = await tx.requirement_teachers.updateMany({
      where: { id, status: 'selected' },
      data: {
        status: 'interview_scheduled',
        interview_date: interviewDate,
        interview_time: interviewTime,
        interview_mode: input.mode,
        interview_status: 'scheduled',
        interview_notes: input.notes ?? null,
      },
    });

    if (updated.count !== 1) {
      throw invalidTransitionError();
    }

    const teacher = row.teachers;
    const requirement = row.requirements;
    const teacherUser = teacher?.users_teachers_user_idTousers ?? null;

    if (teacher !== null && requirement !== null && teacherUser !== null) {
      const payload: Prisma.InputJsonObject = {
        teacher_name: teacher.full_name,
        subject_name: requirement.subjects?.name ?? '',
        class_name: requirement.classes?.name ?? '',
        interview_date: date,
        interview_time: time,
        interview_mode: input.mode,
        ...(input.notes === undefined ? {} : { notes: input.notes }),
        url: `${webBaseUrl()}/teacher/requests/${row.id}`,
      };

      await enqueueNotification(tx, {
        role: 'teacher',
        recipient: teacherUser,
        templateKey: 'teacher_interview_scheduled',
        channels: ['whatsapp', 'email', 'in_app'],
        payload,
        entityRef: `${row.id}:${date}:${time}`,
        now,
      });
    }
  });

  return loadSchoolCard(id, userId);
}

export async function completeSchoolInterview(
  userId: string,
  id: string,
  input: SchoolPipelineInterviewCompleteRequest,
): Promise<PipelineCard> {
  const now = new Date();

  await getDb().$transaction(async (tx) => {
    const { school, row } = await schoolActionRow(tx, userId, id);
    assertSchoolWritable(school);

    if (row.status !== 'interview_scheduled') {
      throw invalidTransitionError();
    }

    const updated = await tx.requirement_teachers.updateMany({
      where: { id, status: 'interview_scheduled' },
      data:
        input.result === 'selected'
          ? {
              status: 'interview_completed',
              interview_status: 'completed',
              interview_feedback: input.feedback ?? null,
            }
          : {
              status: 'rejected',
              reason: input.feedback ?? null,
              reason_source: 'school',
              rejected_at: now,
              interview_status: 'completed',
              interview_feedback: input.feedback ?? null,
            },
    });

    if (updated.count !== 1) {
      throw invalidTransitionError();
    }

    const teacher = row.teachers;
    const requirement = row.requirements;
    const teacherUser = teacher?.users_teachers_user_idTousers ?? null;

    if (teacher !== null && requirement !== null && teacherUser !== null) {
      const payload: Prisma.InputJsonObject = {
        teacher_name: teacher.full_name,
        subject_name: requirement.subjects?.name ?? '',
        class_name: requirement.classes?.name ?? '',
        result: input.result === 'selected' ? 'selected' : 'not selected',
        ...(input.feedback === undefined ? {} : { feedback: input.feedback }),
        url: `${webBaseUrl()}/teacher/requests/${row.id}`,
      };

      await enqueueNotification(tx, {
        role: 'teacher',
        recipient: teacherUser,
        templateKey: 'teacher_interview_result',
        channels: ['whatsapp', 'email', 'in_app'],
        payload,
        entityRef: `${row.id}:${input.result}`,
        now,
      });
    }
  });

  return loadSchoolCard(id, userId);
}

export async function reportSchoolInterviewNoShow(
  userId: string,
  id: string,
): Promise<SchoolPipelineNoShowResponse> {
  const now = new Date();

  const result = await getDb().$transaction(async (tx) => {
    const { school, row } = await schoolActionRow(tx, userId, id);
    assertSchoolWritable(school);

    if (
      row.status !== 'interview_scheduled' ||
      row.teachers === null ||
      row.requirements === null
    ) {
      throw invalidTransitionError();
    }

    const interviewDate = row.interview_date?.toISOString().slice(0, 10);
    const interviewTime = row.interview_time?.toISOString().slice(11, 19);
    const reason =
      interviewDate !== undefined && interviewTime !== undefined
        ? `No-show for the interview scheduled on ${interviewDate} at ${interviewTime}`
        : 'No-show for the scheduled interview';

    const updated = await tx.requirement_teachers.updateMany({
      where: { id, status: 'interview_scheduled' },
      data: {
        status: 'rejected',
        interview_status: 'no_show',
        reason,
        reason_source: 'school',
        rejected_at: now,
      },
    });

    if (updated.count !== 1) {
      throw invalidTransitionError();
    }

    const strike = await tx.teacher_strikes.create({
      data: {
        teacher_id: row.teachers.id,
        strike_type: 'no_show',
        reason,
        added_by: null,
        created_at: now,
      },
      select: { id: true },
    });

    const teacher = await tx.teachers.update({
      where: { id: row.teachers.id },
      data: { strike_count: { increment: 1 }, updated_at: now },
      select: { strike_count: true, user_id: true },
    });
    const strikeCount = teacher.strike_count ?? 1;
    const autoBanned = strikeCount >= 3;

    if (autoBanned) {
      await tx.teachers.update({
        where: { id: row.teachers.id },
        data: {
          is_banned: true,
          account_status: 'suspended',
          banned_at: now,
        },
      });

      if (teacher.user_id !== null) {
        await tx.users.updateMany({
          where: { id: teacher.user_id },
          data: { account_status: 'suspended' },
        });

        await tx.auth_sessions.updateMany({
          where: { user_id: teacher.user_id, revoked_at: null },
          data: { revoked_at: now },
        });
      }
    }

    const teacherUser = row.teachers.users_teachers_user_idTousers;

    if (teacherUser !== null) {
      const payload: Prisma.InputJsonObject = {
        teacher_name: row.teachers.full_name,
        strike_type: 'no-show',
        strike_count: strikeCount,
        url: `${webBaseUrl()}/teacher/requests/${row.id}`,
      };

      await enqueueNotification(tx, {
        role: 'teacher',
        recipient: teacherUser,
        templateKey: 'strike_warning',
        channels: ['whatsapp', 'email', 'in_app'],
        payload,
        entityRef: strike.id,
        now,
      });
    }

    const admins = await tx.users.findMany({
      where: { role: 'admin', account_status: 'active' },
      select: { id: true, email: true, mobile: true },
    });
    const adminPayload: Prisma.InputJsonObject = {
      teacher_name: row.teachers.full_name,
      subject_name: row.requirements.subjects?.name ?? '',
      class_name: row.requirements.classes?.name ?? '',
      school_name: row.requirements.schools?.name ?? school.name,
      strike_count: strikeCount,
      url: `${webBaseUrl()}/admin/requests`,
    };

    for (const admin of admins) {
      await enqueueNotification(tx, {
        role: 'admin',
        recipient: admin,
        templateKey: 'admin_interview_no_show',
        channels: ['email', 'in_app'],
        payload: adminPayload,
        entityRef: `${row.id}:no_show:${admin.id}`,
        now,
      });
    }

    return {
      strike_id: strike.id,
      strike_count: strikeCount,
      auto_banned: autoBanned,
    };
  });

  return {
    pipeline_id: id,
    status: 'rejected',
    strike_id: result.strike_id,
    strike_count: result.strike_count,
    auto_banned: result.auto_banned,
  };
}

export async function finalSelectSchoolCandidate(
  userId: string,
  id: string,
): Promise<PipelineCard> {
  await getDb().$transaction(async (tx) => {
    const { school, row } = await schoolActionRow(tx, userId, id);
    assertSchoolWritable(school);

    if (row.status !== 'interview_completed') {
      throw invalidTransitionError();
    }

    const updated = await tx.requirement_teachers.updateMany({
      where: { id, status: 'interview_completed' },
      data: { status: 'final_selected' },
    });

    if (updated.count !== 1) {
      throw invalidTransitionError();
    }
  });

  return loadSchoolCard(id, userId);
}

export async function markSchoolCandidateJoined(
  userId: string,
  id: string,
  input: SchoolPipelineMarkJoinedRequest,
): Promise<{ created: boolean; data: SchoolPipelineMarkJoinedResponse }> {
  const now = new Date();
  const joinedOn = new Date(`${input.joined_on}T00:00:00.000Z`);

  const result = await getDb().$transaction(async (tx) => {
    const { school, row } = await schoolActionRow(tx, userId, id);
    assertSchoolWritable(school);

    if (row.requirements === null || row.teachers === null) {
      throw ApiError.notFound('Candidate not found.');
    }

    const existingCommission = await tx.commissions.findUnique({
      where: {
        requirement_id_teacher_id: {
          requirement_id: row.requirements.id,
          teacher_id: row.teachers.id,
        },
      },
      select: { id: true, status: true },
    });

    if (row.status === 'joined') {
      if (existingCommission === null) {
        throw invalidTransitionError();
      }

      return { created: false };
    }

    const acceptance = await tx.teacher_agreement_acceptances.findFirst({
      where: { teacher_id: row.teachers.id, is_current: true },
      select: {
        id: true,
        terms_version: true,
        commission_rate_shown: true,
        min_commission_shown: true,
      },
    });

    if (acceptance === null) {
      throw new ApiError(
        'AGREEMENT_REQUIRED',
        'The teacher must accept the current commission agreement.',
      );
    }

    if (row.status !== 'final_selected') {
      throw invalidTransitionError();
    }

    const rate = Number(acceptance.commission_rate_shown);
    const minimum = Number(acceptance.min_commission_shown);

    if (!Number.isFinite(rate) || rate < 30 || rate > 50) {
      throw new ApiError(
        'COMMISSION_RANGE',
        'The accepted commission rate is outside the allowed range.',
      );
    }

    const updated = await tx.requirement_teachers.updateMany({
      where: { id, status: 'final_selected' },
      data: {
        status: 'joined',
        joined_on: joinedOn,
        salary_confirmed: input.salary_confirmed,
        salary_amount: input.salary_amount,
      },
    });

    if (updated.count !== 1) {
      throw invalidTransitionError();
    }

    if (existingCommission === null) {
      const commissionAmount = Math.max(
        Math.round((input.salary_amount * rate) / 100),
        minimum,
      );

      await tx.commissions.create({
        data: {
          requirement_id: row.requirements.id,
          teacher_id: row.teachers.id,
          school_id: row.requirements.school_id,
          payer_role: 'teacher',
          total_salary: input.salary_amount,
          commission_rate: rate,
          commission_amount: commissionAmount,
          min_commission: minimum,
          status: 'pending',
          first_salary_received: false,
          retention_period_completed: false,
          teacher_still_active: true,
          joined_at: now,
          agreement_acceptance_id: acceptance.id,
          created_at: now,
          updated_at: now,
        },
      });

      const teacherUser = row.teachers.users_teachers_user_idTousers;
      const requirement = row.requirements;
      const schoolRow = requirement.schools;

      if (teacherUser !== null && schoolRow !== null) {
        const revealPayload: Prisma.InputJsonObject = {
          teacher_name: row.teachers.full_name,
          school_name: schoolRow.name,
          subject_name: requirement.subjects?.name ?? '',
          class_name: requirement.classes?.name ?? '',
          commission_rate: rate,
          min_commission: minimum,
          terms_version: acceptance.terms_version,
          url: `${webBaseUrl()}/teacher/requests/${row.id}`,
        };

        await enqueueNotification(tx, {
          role: 'teacher',
          recipient: teacherUser,
          templateKey: 'teacher_joined_reveal',
          channels: ['whatsapp', 'email', 'in_app'],
          payload: revealPayload,
          entityRef: row.id,
          now,
        });
      }

      await enqueueJoinedToAdmins(tx, {
        row,
        commissionAmount,
        now,
      });
    }

    return { created: existingCommission === null };
  });

  const card = await loadSchoolCard(id, userId);

  return {
    created: result.created,
    data: {
      ...card,
      commission_created: result.created,
      commission_status: 'pending',
    },
  };
}

export async function resyncPipelineStatus(
  adminUserId: string,
  id: string,
  input: AdminPipelineResyncRequest,
): Promise<{ card: AdminRequestCard; previousStatus: string | null }> {
  const db = getDb();
  const now = new Date();

  const previousStatus = await db.$transaction(async (tx) => {
    const existing = await tx.requirement_teachers.findUnique({
      where: { id },
      select: { status: true },
    });

    if (existing === null) {
      throw ApiError.notFound('Request not found.');
    }

    await tx.requirement_teachers.update({
      where: { id },
      data: { status: input.status },
    });

    if (existing.status !== input.status) {
      await tx.pipeline_status_history.create({
        data: {
          requirement_teacher_id: id,
          previous_status: existing.status,
          new_status: input.status,
          changed_by: adminUserId,
          created_at: now,
        },
      });
    }

    return existing.status;
  });

  return {
    card: await getAdminRequestCard(id),
    previousStatus,
  };
}
