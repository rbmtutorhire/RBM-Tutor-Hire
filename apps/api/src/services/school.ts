import type {
  AdminSchoolBlockRequest,
  AdminSchoolDetail,
  AdminSchoolListQuery,
  AdminSchoolListResponse,
  AdminSchoolVerifyRequest,
  PipelineCard,
  RequirementSummary,
  SchoolCompleteResponse,
  SchoolProfileUpdateRequest,
  SchoolSummary,
} from '@rbm/contracts';
import type { Prisma } from '../generated/prisma/client.js';

import { webBaseUrl } from '../config.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { presignTeacherDocumentPreview } from '../lib/storage.js';
import { requirementSummaryInclude, serializeRequirement } from './requirement.js';
import { serializeSchoolDocument } from './school-documents.js';
import { schoolForUser } from './school-access.js';
import { serializeSchool } from './teacher.js';

const sharedPipelineStatuses = [
  'sent_to_school',
  'selected',
  'interview_scheduled',
  'interview_completed',
  'final_selected',
  'joined',
];

async function loadSchoolSummary(id: string): Promise<SchoolSummary> {
  const school = await getDb().schools.findUnique({ where: { id } });

  if (school === null) {
    throw ApiError.notFound('School not found.');
  }

  return serializeSchool(school);
}

async function enqueueSchoolSubmitted(
  tx: Prisma.TransactionClient,
  input: {
    schoolId: string;
    schoolName: string;
    contactPerson: string;
    phone: string;
    email: string;
    documentCount: number;
    historyId: string;
    now: Date;
  },
): Promise<void> {
  const admins = await tx.users.findMany({
    where: { role: 'admin', account_status: 'active' },
    select: { id: true, email: true },
  });

  const payload: Prisma.InputJsonObject = {
    school_name: input.schoolName,
    contact_person: input.contactPerson,
    phone: input.phone,
    email: input.email,
    document_count: input.documentCount,
    url: `${webBaseUrl()}/admin/schools/${input.schoolId}`,
  };

  for (const admin of admins) {
    const entityRef = `${input.schoolId}:${input.historyId}:${admin.id}`;

    await tx.notification_logs.create({
      data: {
        user_id: admin.id,
        channel: 'email',
        template_key: 'admin_school_submitted',
        to_address: admin.email,
        payload,
        status: 'pending',
        entity_ref: entityRef,
        created_at: input.now,
      },
    });

    await tx.notification_logs.create({
      data: {
        user_id: admin.id,
        channel: 'in_app',
        template_key: 'admin_school_submitted',
        to_address: admin.id,
        payload,
        status: 'pending',
        entity_ref: entityRef,
        created_at: input.now,
      },
    });
  }
}

async function resolveBoardSelection(
  input: SchoolProfileUpdateRequest,
  currentId: string | null,
): Promise<{ id: string; name: string } | undefined> {
  if (input.board_id !== undefined) {
    const board = await getDb().boards.findUnique({
      where: { id: input.board_id },
      select: { id: true, name: true, is_active: true },
    });

    if (board === null) {
      throw ApiError.validation([{ field: 'board_id', issue: 'does not exist' }]);
    }

    if (!board.is_active && board.id !== currentId) {
      throw ApiError.validation([{ field: 'board_id', issue: 'is not active' }]);
    }

    return { id: board.id, name: board.name };
  }

  if (input.board === undefined) {
    return undefined;
  }

  const name = input.board.trim();

  if (name.length === 0) {
    throw ApiError.validation([{ field: 'board', issue: 'is required' }]);
  }

  const board = await getDb().boards.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
    select: { id: true, name: true, is_active: true },
  });

  if (board === null) {
    throw ApiError.validation([{ field: 'board', issue: 'is not a recognised board' }]);
  }

  if (!board.is_active && board.id !== currentId) {
    throw ApiError.validation([{ field: 'board', issue: 'is not active' }]);
  }

  return { id: board.id, name: board.name };
}

async function resolveSchoolTypeSelection(
  input: SchoolProfileUpdateRequest,
  currentId: string | null,
): Promise<{ id: string; name: string } | undefined> {
  if (input.school_type_id !== undefined) {
    const schoolType = await getDb().school_types.findUnique({
      where: { id: input.school_type_id },
      select: { id: true, name: true, is_active: true },
    });

    if (schoolType === null) {
      throw ApiError.validation([{ field: 'school_type_id', issue: 'does not exist' }]);
    }

    if (!schoolType.is_active && schoolType.id !== currentId) {
      throw ApiError.validation([{ field: 'school_type_id', issue: 'is not active' }]);
    }

    return { id: schoolType.id, name: schoolType.name };
  }

  if (input.school_type === undefined) {
    return undefined;
  }

  const name = input.school_type.replaceAll('_', '-');
  const schoolType = await getDb().school_types.findFirst({
    where: { name: { equals: name, mode: 'insensitive' } },
    select: { id: true, name: true, is_active: true },
  });

  if (schoolType === null) {
    throw ApiError.validation([{ field: 'school_type', issue: 'is not recognised' }]);
  }

  if (!schoolType.is_active && schoolType.id !== currentId) {
    throw ApiError.validation([{ field: 'school_type', issue: 'is not active' }]);
  }

  return { id: schoolType.id, name: schoolType.name };
}

export async function updateSchoolProfile(
  userId: string,
  input: SchoolProfileUpdateRequest,
): Promise<SchoolSummary> {
  const school = await schoolForUser(userId);

  const version = school.onboarding_version ?? 1;
  let resolvedDistrictId = input.district_id;
  if (input.pincode !== undefined) {
    const pin = await getDb().pincodes.findFirst({
      where: { pincode: input.pincode, is_active: true },
      select: { district_id: true },
    });
    if (!pin) {
      throw ApiError.validation([{ field: 'pincode', issue: 'PIN code not found' }]);
    }
    resolvedDistrictId = pin.district_id;
  } else if (input.district_id !== undefined) {
    if (version === 2) {
      throw ApiError.validation([{ field: 'pincode', issue: 'is required to set district' }]);
    }
    const district = await getDb().districts.findUnique({
      where: { id: input.district_id },
      select: { id: true },
    });

    if (district === null) {
      throw ApiError.notFound('District not found.');
    }
  }

  const boardSelection = await resolveBoardSelection(input, school.board_id);
  const schoolTypeSelection = await resolveSchoolTypeSelection(input, school.school_type_id);
  const phoneChanged = version === 2 && input.phone !== undefined && input.phone !== school.phone;
  const emailChanged = version === 2 && input.email !== undefined && input.email !== school.email;
  const criticalChanged =
    version === 2 &&
    school.approval_status === 'approved' &&
    (input.name !== school.name ||
      (boardSelection !== undefined && boardSelection.id !== school.board_id) ||
      (schoolTypeSelection !== undefined && schoolTypeSelection.id !== school.school_type_id) ||
      (input.address !== undefined && input.address !== school.address) ||
      (resolvedDistrictId !== undefined && resolvedDistrictId !== school.district_id) ||
      (input.phone !== undefined && input.phone !== school.phone) ||
      (input.email !== undefined && input.email !== school.email));

  const now = new Date();
  const updated = await getDb().$transaction(async (tx) => {
    const row = await tx.schools.update({
      where: { id: school.id },
      data: {
        name: input.name,
        ...(input.contact_person === undefined ? {} : { contact_person: input.contact_person }),
        ...(input.phone === undefined ? {} : { phone: input.phone }),
        ...(input.email === undefined ? {} : { email: input.email }),
        ...(input.address === undefined ? {} : { address: input.address }),
        ...(input.pincode === undefined ? {} : { pincode: input.pincode }),
        ...(resolvedDistrictId === undefined ? {} : { district_id: resolvedDistrictId }),
        ...(schoolTypeSelection === undefined
          ? {}
          : { school_type_id: schoolTypeSelection.id, school_type: schoolTypeSelection.name }),
        ...(boardSelection === undefined
          ? {}
          : { board_id: boardSelection.id, board: boardSelection.name }),
        ...(input.website === undefined ? {} : { website: input.website }),
        ...(input.established_year === undefined
          ? {}
          : { established_year: input.established_year }),
        ...(phoneChanged ? { contact_phone_verified_at: null } : {}),
        ...(emailChanged
          ? {
              contact_email_verified_at: null,
              contact_email_token_hash: null,
              contact_email_token_expires_at: null,
              contact_email_token_sent_at: null,
            }
          : {}),
        ...(criticalChanged
          ? {
              approval_status: 'draft',
              verification_required: true,
              submitted_at: null,
            }
          : {}),
        updated_at: now,
      },
    });

    if (criticalChanged) {
      await tx.school_verification_history.create({
        data: {
          school_id: school.id,
          admin_id: null,
          previous_status: 'approved',
          new_status: 'draft',
          remarks: 'critical_edit',
          created_at: now,
        },
      });
    }

    return row;
  });

  return serializeSchool(updated);
}

export async function completeSchoolProfile(userId: string): Promise<SchoolCompleteResponse> {
  const school = await schoolForUser(userId);
  const version = school.onboarding_version ?? 1;
  const fields: { field: string; issue: string }[] = [];

  if (school.name.trim().length === 0) {
    fields.push({ field: 'name', issue: 'is required' });
  }

  if (school.contact_person === null || school.contact_person.trim().length === 0) {
    fields.push({ field: 'contact_person', issue: 'is required' });
  }

  if (school.phone === null || school.phone.trim().length === 0) {
    fields.push({ field: 'phone', issue: 'is required' });
  }

  if (school.email === null || school.email.trim().length === 0) {
    fields.push({ field: 'email', issue: 'is required' });
  }

  if (school.address === null || school.address.trim().length === 0) {
    fields.push({ field: 'address', issue: 'is required' });
  }

  if (school.pincode === null || !/^\d{6}$/.test(school.pincode)) {
    fields.push({ field: 'pincode', issue: 'is required' });
  }

  if (school.district_id === null) {
    fields.push({ field: 'district_id', issue: 'is required' });
  }

  if (school.school_type_id === null) {
    fields.push({ field: 'school_type_id', issue: 'is required' });
  }

  if (school.board_id === null) {
    fields.push({ field: 'board_id', issue: 'is required' });
  }

  if (version === 2 && school.contact_phone_verified_at === null) {
    fields.push({ field: 'phone', issue: 'must be verified before submitting' });
  }

  if (version === 2 && school.contact_email_verified_at === null) {
    fields.push({ field: 'email', issue: 'must be verified before submitting' });
  }

  if (fields.length > 0) {
    throw ApiError.validation(fields);
  }

  const now = new Date();
  const documentCount = await getDb().school_documents.count({
    where: { school_id: school.id, is_current: true },
  });

  await getDb().$transaction(async (tx) => {
    await tx.schools.update({
      where: { id: school.id },
      data: {
        profile_completed: true,
        approval_status: 'pending',
        submitted_at: now,
        verification_required: false,
        rejection_reason: null,
        updated_at: now,
      },
    });

    const history = await tx.school_verification_history.create({
      data: {
        school_id: school.id,
        admin_id: null,
        previous_status: school.approval_status,
        new_status: 'pending',
        remarks: 'submitted',
        created_at: now,
      },
    });

    await enqueueSchoolSubmitted(tx, {
      schoolId: school.id,
      schoolName: school.name,
      contactPerson: school.contact_person ?? '',
      phone: school.phone ?? '',
      email: school.email ?? '',
      documentCount,
      historyId: history.id,
      now,
    });
  });

  return {
    profile_completed: true,
    approval_status: 'pending',
    account_status: 'active',
    submitted_at: now.toISOString(),
    onboarding_version: version === 1 ? 1 : 2,
  };
}

export async function listAdminSchools(
  query: AdminSchoolListQuery,
): Promise<AdminSchoolListResponse> {
  const db = getDb();
  const where: Prisma.schoolsWhereInput = {};

  if (query.status === 'active') {
    where.is_active = true;
  } else if (query.status === 'blocked') {
    where.is_active = false;
  }

  if (query.district_id !== undefined) {
    where.district_id = query.district_id;
  }

  if (query.pincode !== undefined) {
    where.pincode = query.pincode;
  }

  if (query.state_id !== undefined) {
    where.districts = { state_id: query.state_id };
  }

  if (query.board !== undefined) {
    where.board = { contains: query.board, mode: 'insensitive' };
  }

  if (query.name !== undefined) {
    where.name = { contains: query.name, mode: 'insensitive' };
  }

  if (query.approval_status !== undefined) {
    where.approval_status = query.approval_status;

    if (query.approval_status === 'pending') {
      where.submitted_at = { not: null };
    }
  }

  const skip = (query.page - 1) * query.limit;
  const [rows, total] = await db.$transaction([
    db.schools.findMany({
      where,
      orderBy:
        query.approval_status === 'pending' ? { submitted_at: 'asc' } : { created_at: 'desc' },
      skip,
      take: query.limit,
    }),
    db.schools.count({ where }),
  ]);

  return {
    items: rows.map(serializeSchool),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

async function loadBacklog(schoolId: string): Promise<PipelineCard[]> {
  const db = getDb();
  const requirements = await db.requirements.findMany({
    where: { school_id: schoolId },
    select: { id: true },
  });
  const requirementIds = requirements.map((requirement) => requirement.id);

  if (requirementIds.length === 0) {
    return [];
  }

  const rows = await db.requirement_teachers.findMany({
    where: {
      requirement_id: { in: requirementIds },
      status: { in: sharedPipelineStatuses },
    },
    include: {
      teachers: {
        include: {
          teacher_class_subjects: {
            include: {
              class_subjects: {
                include: {
                  classes: { select: { id: true, name: true } },
                  subjects: { select: { id: true, name: true } },
                },
              },
            },
          },
          teacher_districts: {
            include: { districts: { select: { id: true, name: true } } },
          },
          teacher_documents: {
            where: { is_current: true, document_type: 'photo' },
            select: { file_url: true },
          },
        },
      },
      messages: {
        orderBy: { sent_at: 'asc' },
        include: { users: { select: { role: true } } },
      },
    },
    orderBy: { created_at: 'desc' },
  });

  return Promise.all(
    rows.flatMap((row) => {
      const teacher = row.teachers;

      if (teacher === null || row.status === null) {
        return [];
      }

      const subjects = new Map<string, { id: string; name: string }>();
      const classes = new Map<string, { id: string; name: string }>();

      for (const pair of teacher.teacher_class_subjects) {
        const subject = pair.class_subjects.subjects;
        const teachingClass = pair.class_subjects.classes;

        subjects.set(subject.id, { id: subject.id, name: subject.name });
        classes.set(teachingClass.id, { id: teachingClass.id, name: teachingClass.name });
      }

      const districts = teacher.teacher_districts.map((mapping) => ({
        id: mapping.districts.id,
        name: mapping.districts.name,
      }));

      return [
        (async (): Promise<PipelineCard> => {
          const photo = teacher.teacher_documents[0];
          const photoUrl =
            photo === undefined
              ? null
              : (await presignTeacherDocumentPreview(photo.file_url)).previewUrl;

          return {
            id: row.id,
            status: row.status as PipelineCard['status'],
            teacher: {
              full_name: teacher.full_name,
              photo_url: photoUrl,
              subjects: [...subjects.values()],
              classes: [...classes.values()],
              districts,
              experience_months: teacher.experience_months ?? 0,
              expected_salary: Number(teacher.expected_salary ?? 0),
              salary_type:
                teacher.salary_type === 'hourly' ||
                teacher.salary_type === 'monthly' ||
                teacher.salary_type === 'both'
                  ? teacher.salary_type
                  : null,
              verification_status: 'verified',
            },
            interview: {
              date:
                row.interview_date === null ? null : row.interview_date.toISOString().slice(0, 10),
              time:
                row.interview_time === null ? null : row.interview_time.toISOString().slice(11, 19),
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
            stage_history: [],
            messages: row.messages.map((message) => ({
              id: message.id,
              sent_by_role:
                message.users?.role === 'teacher' ||
                message.users?.role === 'school' ||
                message.users?.role === 'admin'
                  ? message.users.role
                  : 'admin',
              message_body: message.message_body ?? '',
              sent_at: (message.sent_at ?? new Date()).toISOString(),
              seen_at: message.seen_at === null ? null : message.seen_at.toISOString(),
            })),
          };
        })(),
      ];
    }),
  );
}

export async function getAdminSchool(schoolId: string): Promise<AdminSchoolDetail> {
  const db = getDb();
  const school = await db.schools.findUnique({ where: { id: schoolId } });

  if (school === null) {
    throw ApiError.notFound('School not found.');
  }

  const [requirementRows, documents, history] = await Promise.all([
    db.requirements.findMany({
      where: { school_id: schoolId, status: { not: 'draft' } },
      include: requirementSummaryInclude,
      orderBy: { created_at: 'desc' },
    }),
    db.school_documents.findMany({
      where: { school_id: schoolId },
      orderBy: { uploaded_at: 'desc' },
    }),
    db.school_verification_history.findMany({
      where: { school_id: schoolId },
      orderBy: { created_at: 'desc' },
    }),
  ]);

  const requirements: RequirementSummary[] = requirementRows.map(serializeRequirement);

  return {
    school: serializeSchool(school),
    documents: documents.map(serializeSchoolDocument),
    verification_history: history.map((row) => ({
      id: row.id,
      admin_id: row.admin_id,
      previous_status:
        row.previous_status === 'draft' ||
        row.previous_status === 'pending' ||
        row.previous_status === 'approved' ||
        row.previous_status === 'rejected'
          ? row.previous_status
          : null,
      new_status:
        row.new_status === 'draft' || row.new_status === 'approved' || row.new_status === 'rejected'
          ? row.new_status
          : 'pending',
      remarks: row.remarks,
      created_at: row.created_at.toISOString(),
    })),
    requirements,
    backlog: await loadBacklog(schoolId),
  };
}

async function enqueueVerificationResult(
  tx: Prisma.TransactionClient,
  input: {
    schoolId: string;
    userId: string | null;
    email: string | null;
    response: 'approved' | 'rejected';
    reason: string | null;
    now: Date;
  },
): Promise<void> {
  if (input.userId === null) {
    return;
  }

  const payload: Prisma.InputJsonObject = {
    response: input.response,
    reason: input.reason ?? '',
    next_step:
      input.response === 'approved'
        ? 'You can publish requirements and receive teacher profiles now.'
        : 'Correct the profile and resubmit for verification.',
    url: `${webBaseUrl()}/school/profile`,
  };
  const entityRef = `${input.schoolId}:${input.response}`;

  if (input.email !== null && input.email.length > 0) {
    await tx.notification_logs.create({
      data: {
        user_id: input.userId,
        channel: 'email',
        template_key: 'school_verification_result',
        to_address: input.email,
        payload,
        status: 'pending',
        entity_ref: entityRef,
        created_at: input.now,
      },
    });
  }

  await tx.notification_logs.create({
    data: {
      user_id: input.userId,
      channel: 'in_app',
      template_key: 'school_verification_result',
      to_address: input.userId,
      payload,
      status: 'pending',
      entity_ref: entityRef,
      created_at: input.now,
    },
  });
}

export async function verifyAdminSchool(
  schoolId: string,
  adminId: string,
  input: AdminSchoolVerifyRequest,
): Promise<SchoolSummary> {
  const db = getDb();
  const school = await db.schools.findUnique({
    where: { id: schoolId },
    select: {
      id: true,
      user_id: true,
      approval_status: true,
      submitted_at: true,
      users: { select: { email: true } },
    },
  });

  if (school === null) {
    throw ApiError.notFound('School not found.');
  }

  if (school.approval_status !== 'pending' || school.submitted_at === null) {
    throw new ApiError(
      'INVALID_STAGE_TRANSITION',
      'Only a submitted, pending school can be verified.',
    );
  }

  const now = new Date();

  await db.$transaction(async (tx) => {
    await tx.schools.update({
      where: { id: schoolId },
      data: {
        approval_status: input.approval_status,
        rejection_reason: input.approval_status === 'rejected' ? (input.reason ?? null) : null,
        verification_required: false,
        updated_at: now,
      },
    });

    await tx.school_verification_history.create({
      data: {
        school_id: school.id,
        admin_id: adminId,
        previous_status: school.approval_status,
        new_status: input.approval_status,
        remarks: input.reason ?? null,
        created_at: now,
      },
    });

    await enqueueVerificationResult(tx, {
      schoolId: school.id,
      userId: school.user_id,
      email: school.users?.email ?? null,
      response: input.approval_status,
      reason: input.reason ?? null,
      now,
    });
  });

  return loadSchoolSummary(schoolId);
}

export async function blockAdminSchool(
  schoolId: string,
  input: AdminSchoolBlockRequest,
): Promise<SchoolSummary> {
  const school = await getDb().schools.findUnique({
    where: { id: schoolId },
    select: { id: true },
  });

  if (school === null) {
    throw ApiError.notFound('School not found.');
  }

  const now = new Date();

  await getDb().schools.update({
    where: { id: schoolId },
    data: {
      is_active: false,
      blocked_at: now,
      block_reason: input.reason,
      updated_at: now,
    },
  });

  return loadSchoolSummary(schoolId);
}

export async function unblockAdminSchool(schoolId: string): Promise<SchoolSummary> {
  const school = await getDb().schools.findUnique({
    where: { id: schoolId },
    select: { id: true },
  });

  if (school === null) {
    throw ApiError.notFound('School not found.');
  }

  await getDb().schools.update({
    where: { id: schoolId },
    data: {
      is_active: true,
      blocked_at: null,
      block_reason: null,
      updated_at: new Date(),
    },
  });

  return loadSchoolSummary(schoolId);
}
