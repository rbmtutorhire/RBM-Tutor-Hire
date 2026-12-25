import type {
  ErrorField,
  RequirementCreateRequest,
  RequirementListQuery,
  RequirementListResponse,
  RequirementStatus,
  RequirementStatusRequest,
  RequirementSummary,
  RequirementUpdateRequest,
} from '@rbm/contracts';
import type { Prisma } from '../generated/prisma/client.js';

import { webBaseUrl } from '../config.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { notificationChannelAllowed } from './notifications.js';
import { assertSchoolWritable, assertSchoolVerified, schoolForUser } from './school-access.js';

const emptyUuid = '00000000-0000-0000-0000-000000000000';

export const requirementSummaryInclude = {
  subjects: { select: { id: true, name: true } },
  classes: { select: { id: true, name: true } },
  districts: { select: { id: true, name: true, state_id: true } },
} satisfies Prisma.requirementsInclude;

export type RequirementSummaryRow = Prisma.requirementsGetPayload<{
  include: typeof requirementSummaryInclude;
}>;

export function requirementStatus(value: string | null): RequirementStatus {
  return value === 'draft' || value === 'on_hold' || value === 'closed' ? value : 'open';
}

function amount(value: { toString(): string } | null): number {
  return value === null ? 0 : Number(value.toString());
}

export function serializeRequirement(row: RequirementSummaryRow): RequirementSummary {
  const subject = row.subjects ?? { id: row.subject_id ?? emptyUuid, name: 'Unknown subject' };
  const teachingClass = row.classes ?? { id: row.class_id ?? emptyUuid, name: 'Unknown class' };
  const district = row.districts ?? {
    id: row.district_id ?? emptyUuid,
    name: 'Unknown district',
    state_id: emptyUuid,
  };

  return {
    id: row.id,
    school_id: row.school_id ?? emptyUuid,
    title: row.title,
    subject: { id: subject.id, name: subject.name },
    class: { id: teachingClass.id, name: teachingClass.name },
    district: { id: district.id, name: district.name, state_id: district.state_id },
    pincode: row.pincode ?? null,
    address: row.address ?? null,
    experience_required: row.experience_required,
    salary_min: amount(row.salary_min),
    salary_max: amount(row.salary_max),
    hiring_type: row.hiring_type,
    extra_notes: row.extra_notes,
    number_of_teachers: row.number_of_teachers ?? 0,
    status: requirementStatus(row.status),
    source_count: row.source_count ?? 0,
    created_at: (row.created_at ?? new Date()).toISOString(),
    updated_at: row.updated_at === null ? null : row.updated_at.toISOString(),
  };
}

async function loadRequirement(id: string): Promise<RequirementSummary> {
  const row = await getDb().requirements.findUnique({
    where: { id },
    include: requirementSummaryInclude,
  });

  if (row === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  return serializeRequirement(row);
}

async function validateReferences(input: {
  subject_id: string;
  class_id: string;
  pincode: string;
}): Promise<{
  subject_name: string;
  class_name: string;
  district_id: string;
  district_name: string;
  is_launched: boolean;
}> {
  const db = getDb();
  const [subject, teachingClass, pin] = await Promise.all([
    db.subjects.findUnique({ where: { id: input.subject_id }, select: { id: true, name: true } }),
    db.classes.findUnique({ where: { id: input.class_id }, select: { id: true, name: true } }),
    db.pincodes.findFirst({
      where: { pincode: input.pincode, is_active: true },
      select: {
        district_id: true,
        districts: { select: { name: true, is_launched: true } },
      },
    }),
  ]);

  if (subject === null) {
    throw ApiError.notFound('Subject not found.');
  }

  if (teachingClass === null) {
    throw ApiError.notFound('Class not found.');
  }

  if (pin === null) {
    throw ApiError.validation([
      {
        field: 'pincode',
        issue: `We couldn't find PIN code ${input.pincode}. Check the 6 digits and try again.`,
      },
    ]);
  }

  return {
    subject_name: subject.name,
    class_name: teachingClass.name,
    district_id: pin.district_id,
    district_name: pin.districts.name,
    is_launched: pin.districts.is_launched,
  };
}

async function validateRequirementOptions(input: {
  hiring_type: string;
  experience_required: string;
}, current?: {
  hiring_type: string | null;
  experience_required: string | null;
}): Promise<void> {
  const db = getDb();
  const hiringTypeIsCurrent = input.hiring_type === current?.hiring_type;
  const experienceIsCurrent = input.experience_required === current?.experience_required;
  const [hiringType, experience] = await Promise.all([
    hiringTypeIsCurrent
      ? Promise.resolve(true)
      : db.hiring_types
          .findFirst({
            where: { name: input.hiring_type, is_active: true },
            select: { id: true },
          })
          .then((row) => row !== null),
    experienceIsCurrent
      ? Promise.resolve(true)
      : db.experience_levels
          .findFirst({
            where: { name: input.experience_required, is_active: true },
            select: { id: true },
          })
          .then((row) => row !== null),
  ]);
  const fields: ErrorField[] = [];

  if (!hiringType) {
    fields.push({ field: 'hiring_type', issue: 'Choose a hiring type from the list.' });
  }

  if (!experience) {
    fields.push({
      field: 'experience_required',
      issue: 'Choose an experience level from the list.',
    });
  }

  if (fields.length > 0) {
    throw ApiError.validation(fields);
  }
}

async function enqueueAdminNewRequirement(
  tx: Prisma.TransactionClient,
  input: {
    requirementId: string;
    schoolName: string;
    subjectName: string;
    className: string;
    now: Date;
  },
): Promise<void> {
  const admins = await tx.users.findMany({
    where: { role: 'admin', account_status: 'active' },
    select: { id: true, email: true },
  });

  const payload: Prisma.InputJsonObject = {
    subject_name: input.subjectName,
    class_name: input.className,
    school_name: input.schoolName,
    url: `${webBaseUrl()}/admin/requirements`,
  };

  for (const admin of admins) {
    const entityRef = `${input.requirementId}:${admin.id}`;

    if (
      await notificationChannelAllowed(tx, {
        role: 'admin',
        channel: 'email',
        templateKey: 'admin_new_requirement',
      })
    ) {
      await tx.notification_logs.create({
        data: {
          user_id: admin.id,
          channel: 'email',
          template_key: 'admin_new_requirement',
          to_address: admin.email,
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
        templateKey: 'admin_new_requirement',
      })
    ) {
      await tx.notification_logs.create({
        data: {
          user_id: admin.id,
          channel: 'in_app',
          template_key: 'admin_new_requirement',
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

export async function createRequirement(
  userId: string,
  input: RequirementCreateRequest,
): Promise<{ id: string; status: 'draft' | 'open' }> {
  const school = await assertSchoolWritable(userId);
  const status = input.status ?? 'draft';

  if (status === 'open') {
    assertSchoolVerified(school);
  }

  const names = await validateReferences(input);

  if (status === 'open' && !names.is_launched) {
    throw new ApiError(
      'DISTRICT_NOT_LAUNCHED',
      `We are not launched in ${names.district_name} yet. Save this requirement as a draft or choose a PIN in a launched district.`,
    );
  }

  await validateRequirementOptions(input);

  const now = new Date();

  const requirement = await getDb().$transaction(async (tx) => {
    const created = await tx.requirements.create({
      data: {
        school_id: school.id,
        title: input.title,
        subject_id: input.subject_id,
        class_id: input.class_id,
        district_id: names.district_id,
        pincode: input.pincode,
        address: input.address ?? null,
        experience_required: input.experience_required,
        salary_min: input.salary_min,
        salary_max: input.salary_max ?? null,
        hiring_type: input.hiring_type,
        extra_notes: input.extra_notes ?? null,
        number_of_teachers: input.number_of_teachers,
        status,
        source_count: 0,
        created_at: now,
        updated_at: now,
      },
    });

    if (status === 'open') {
      await enqueueAdminNewRequirement(tx, {
        requirementId: created.id,
        schoolName: school.name,
        subjectName: names.subject_name,
        className: names.class_name,
        now,
      });
    }

    return created;
  });

  return { id: requirement.id, status };
}

export async function listRequirements(
  role: 'school' | 'admin',
  userId: string,
  query: RequirementListQuery,
): Promise<RequirementListResponse> {
  const db = getDb();
  const where: Prisma.requirementsWhereInput = {};

  if (role === 'school') {
    const school = await schoolForUser(userId);
    where.school_id = school.id;

    if (query.status !== undefined) {
      where.status = query.status;
    }
  } else if (query.status === 'draft') {
    return {
      items: [],
      pagination: {
        page: query.page,
        limit: query.limit,
        total: 0,
        total_pages: 0,
      },
    };
  } else {
    where.status = query.status ?? { not: 'draft' };
  }

  if (query.subject_id !== undefined) {
    where.subject_id = query.subject_id;
  }

  if (query.district_id !== undefined) {
    where.district_id = query.district_id;
  }

  if (query.state_id !== undefined) {
    where.districts = { state_id: query.state_id };
  }

  if (query.pincode !== undefined) {
    where.OR = [
      { pincode: query.pincode },
      { pincode: null, schools: { pincode: query.pincode } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [rows, total] = await db.$transaction([
    db.requirements.findMany({
      where,
      include: requirementSummaryInclude,
      orderBy: { created_at: 'desc' },
      skip,
      take: query.limit,
    }),
    db.requirements.count({ where }),
  ]);

  return {
    items: rows.map(serializeRequirement),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

async function requirementForCaller(
  role: 'school' | 'admin',
  userId: string,
  id: string,
): Promise<{
  id: string;
  status: string | null;
  schoolId: string | null;
  districtId: string | null;
  hiringType: string | null;
  experienceRequired: string | null;
}> {
  const row = await getDb().requirements.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      school_id: true,
      district_id: true,
      hiring_type: true,
      experience_required: true,
    },
  });

  if (row === null) {
    throw ApiError.notFound('Requirement not found.');
  }

  if (role === 'school') {
    const school = await schoolForUser(userId);

    if (row.school_id !== school.id) {
      throw ApiError.notFound('Requirement not found.');
    }
  } else if (row.status === 'draft') {
    throw ApiError.notFound('Requirement not found.');
  }

  return {
    id: row.id,
    status: row.status,
    schoolId: row.school_id,
    districtId: row.district_id,
    hiringType: row.hiring_type,
    experienceRequired: row.experience_required,
  };
}

export async function getRequirement(
  role: 'school' | 'admin',
  userId: string,
  id: string,
): Promise<RequirementSummary> {
  await requirementForCaller(role, userId, id);

  return loadRequirement(id);
}

export async function updateRequirement(
  role: 'school' | 'admin',
  userId: string,
  id: string,
  input: RequirementUpdateRequest,
): Promise<RequirementSummary> {
  const row = await requirementForCaller(role, userId, id);

  if (role === 'school') {
    const school = await schoolForUser(userId);

    if (school.is_active === false) {
      throw new ApiError(
        'SCHOOL_BLOCKED',
        'This school account is blocked. Reads stay open, but writes are refused.',
      );
    }

    if (row.status === 'closed' || (row.status !== 'draft' && row.status !== 'open')) {
      throw new ApiError('REQUIREMENT_CLOSED', 'Only a draft or open requirement can be updated.');
    }

    if (row.status === 'open') {
      assertSchoolVerified(school);
    }
  } else if (row.status === 'closed' || (row.status !== 'open' && row.status !== 'on_hold')) {
    throw new ApiError('REQUIREMENT_CLOSED', 'Only an open or on-hold requirement can be updated.');
  }

  const refs = await validateReferences(input);

  if (row.status === 'open' && !refs.is_launched && refs.district_id !== row.districtId) {
    throw new ApiError(
      'DISTRICT_NOT_LAUNCHED',
      `We are not launched in ${refs.district_name} yet. Choose a PIN in a launched district.`,
    );
  }

  await validateRequirementOptions(input, {
    hiring_type: row.hiringType,
    experience_required: row.experienceRequired,
  });

  const now = new Date();

  await getDb().requirements.update({
    where: { id },
    data: {
      title: input.title,
      subject_id: input.subject_id,
      class_id: input.class_id,
      district_id: refs.district_id,
      pincode: input.pincode,
      address: input.address ?? null,
      number_of_teachers: input.number_of_teachers,
      salary_min: input.salary_min,
      salary_max: input.salary_max ?? null,
      experience_required: input.experience_required,
      hiring_type: input.hiring_type,
      extra_notes: input.extra_notes ?? null,
      updated_at: now,
    },
  });

  return loadRequirement(id);
}

export async function changeRequirementStatus(
  role: 'school' | 'admin',
  userId: string,
  id: string,
  input: RequirementStatusRequest,
): Promise<RequirementSummary> {
  const row = await requirementForCaller(role, userId, id);

  if (role === 'school') {
    const school = await schoolForUser(userId);

    if (school.is_active === false) {
      throw new ApiError(
        'SCHOOL_BLOCKED',
        'This school account is blocked. Reads stay open, but writes are refused.',
      );
    }

    if (input.status === 'open') {
      assertSchoolVerified(school);
    }
  } else if (input.status === 'draft') {
    throw ApiError.forbidden('An admin cannot move a requirement back to draft.');
  }

  if (input.status === 'open' && row.districtId !== null) {
    const district = await getDb().districts.findUnique({
      where: { id: row.districtId },
      select: { name: true, is_launched: true },
    });

    if (district !== null && !district.is_launched) {
      throw new ApiError(
        'DISTRICT_NOT_LAUNCHED',
        `We are not launched in ${district.name} yet. Choose a PIN in a launched district before publishing.`,
      );
    }
  }

  await getDb().requirements.update({
    where: { id },
    data: { status: input.status, updated_at: new Date() },
  });

  return loadRequirement(row.id);
}
