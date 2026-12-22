import type {
  MeResponse,
  SchoolSummary,
  TeacherAgreementAcceptance,
  TeacherAgreementAcceptRequest,
  TeacherAgreementCurrent,
  TeacherBaseRequest,
  TeacherClassSubject,
  TeacherCompleteResponse,
  TeacherDomainRequest,
  TeacherLocationsRequest,
  TeacherSummary,
} from '@rbm/contracts';
import type { Prisma, teacher_agreement_acceptances } from '../generated/prisma/client.js';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { sessionUser } from './auth.js';

export const teacherSummaryInclude = {
  teacher_subjects: {
    include: {
      subjects: { select: { id: true, name: true } },
    },
  },
  teacher_classes: {
    include: {
      classes: { select: { id: true, name: true } },
    },
  },
  teacher_class_subjects: {
    select: {
      class_id: true,
      subject_id: true,
    },
  },
  teacher_districts: {
    include: {
      districts: { select: { id: true, state_id: true, name: true } },
    },
  },
  teacher_qualifications: {
    include: {
      qualifications: { select: { id: true, name: true, category: true } },
    },
  },
  users_teachers_user_idTousers: {
    select: {
      id: true,
      email: true,
      mobile: true,
      whatsapp_verified: true,
      account_status: true,
    },
  },
} satisfies Prisma.teachersInclude;

export type TeacherSummaryRow = Prisma.teachersGetPayload<{
  include: typeof teacherSummaryInclude;
}>;

function dateOnly(value: Date | null): string | null {
  return value === null ? null : value.toISOString().slice(0, 10);
}

function approvalStatus(value: string | null): TeacherSummary['approval_status'] {
  return value === 'pending' || value === 'approved' || value === 'rejected' ? value : 'draft';
}

function teacherAccountStatus(value: string | null): TeacherSummary['account_status'] {
  return value === 'active' || value === 'suspended' ? value : 'inactive';
}

export function serializeTeacher(teacher: TeacherSummaryRow): TeacherSummary {
  return {
    teacher_id: teacher.id,
    teacher_code: teacher.teacher_code,
    full_name: teacher.full_name,
    gender:
      teacher.gender === 'male' || teacher.gender === 'female' || teacher.gender === 'other'
        ? teacher.gender
        : null,
    date_of_birth: dateOnly(teacher.date_of_birth),
    marital_status:
      teacher.marital_status === 'single' ||
      teacher.marital_status === 'married' ||
      teacher.marital_status === 'divorced' ||
      teacher.marital_status === 'widowed'
        ? teacher.marital_status
        : null,
    english_level:
      teacher.english_level === 'basic' ||
      teacher.english_level === 'intermediate' ||
      teacher.english_level === 'advanced' ||
      teacher.english_level === 'fluent'
        ? teacher.english_level
        : null,
    has_conveyance: teacher.has_conveyance ?? false,
    experience_months: teacher.experience_months ?? 0,
    expected_salary: teacher.expected_salary === null ? 0 : Number(teacher.expected_salary),
    salary_type:
      teacher.salary_type === 'hourly' ||
      teacher.salary_type === 'monthly' ||
      teacher.salary_type === 'both'
        ? teacher.salary_type
        : null,
    about: teacher.about,
    current_step: teacher.current_step ?? 1,
    approval_status: approvalStatus(teacher.approval_status),
    submitted_for_review_at:
      teacher.submitted_for_review_at === null
        ? null
        : teacher.submitted_for_review_at.toISOString(),
    rejection_reason: teacher.rejection_reason,
    account_status: teacherAccountStatus(teacher.account_status),
    contact: {
      email: teacher.users_teachers_user_idTousers?.email ?? '',
      mobile: teacher.users_teachers_user_idTousers?.mobile ?? null,
    },
    strike_count: teacher.strike_count ?? 0,
    is_banned: teacher.is_banned ?? false,
    is_deleted: teacher.is_deleted ?? false,
    subjects: teacher.teacher_subjects
      .map((row) => row.subjects)
      .filter((subject): subject is NonNullable<typeof subject> => subject !== null),
    classes: teacher.teacher_classes
      .map((row) => row.classes)
      .filter((subject): subject is NonNullable<typeof subject> => subject !== null),
    class_subjects: teacher.teacher_class_subjects.map((pair) => ({
      class_id: pair.class_id,
      subject_id: pair.subject_id,
    })),
    address: teacher.address ?? null,
    home_pincode: teacher.home_pincode ?? null,
    districts: teacher.teacher_districts
      .map((row) => row.districts)
      .filter((district): district is NonNullable<typeof district> => district !== null),
    qualifications: teacher.teacher_qualifications
      .filter((row) => row.qualifications !== null)
      .map((row) => ({
        id: row.qualifications!.id,
        name: row.qualifications!.name,
        category: row.qualifications!.category,
        specialization: row.specialization,
        institute_name: row.institute_name,
        passing_year: row.passing_year ?? 0,
        percentage: row.percentage === null ? 0 : Number(row.percentage),
      })),
  };
}

export function serializeSchool(school: {
  id: string;
  school_code: string;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  pincode: string | null;
  district_id: string | null;
  school_type_id: string | null;
  school_type: string | null;
  board_id: string | null;
  board: string | null;
  website: string | null;
  established_year: number | null;
  profile_completed: boolean | null;
  approval_status: string | null;
  onboarding_version: number | null;
  verification_required: boolean | null;
  submitted_at: Date | null;
  updated_at: Date | null;
  rejection_reason: string | null;
  contact_phone_verified_at: Date | null;
  contact_email_verified_at: Date | null;
  is_active: boolean | null;
  blocked_at: Date | null;
  block_reason: string | null;
}): SchoolSummary {
  return {
    school_id: school.id,
    school_code: school.school_code,
    name: school.name,
    contact_person: school.contact_person,
    phone: school.phone,
    email: school.email,
    address: school.address,
    pincode: school.pincode,
    district_id: school.district_id,
    school_type_id: school.school_type_id,
    school_type: school.school_type,
    board_id: school.board_id,
    board: school.board,
    website: school.website,
    established_year: school.established_year ?? 0,
    profile_completed: school.profile_completed ?? false,
    approval_status: approvalStatus(school.approval_status),
    onboarding_version: school.onboarding_version === 1 ? 1 : 2,
    verification_required: school.verification_required ?? false,
    contact_phone_verified: school.contact_phone_verified_at !== null,
    contact_email_verified: school.contact_email_verified_at !== null,
    submitted_at: school.submitted_at === null ? null : school.submitted_at.toISOString(),
    updated_at: school.updated_at === null ? null : school.updated_at.toISOString(),
    rejection_reason: school.rejection_reason,
    is_active: school.is_active ?? true,
    blocked_at: school.blocked_at === null ? null : school.blocked_at.toISOString(),
    block_reason: school.block_reason,
  };
}

async function teacherOrThrow(userId: string, select?: Prisma.teachersSelect) {
  const teacher = await getDb().teachers.findUnique({
    where: { user_id: userId },
    ...(select === undefined ? {} : { select }),
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher profile not found.');
  }

  return teacher;
}

async function loadTeacherSummary(userId: string): Promise<TeacherSummary> {
  const teacher = await getDb().teachers.findUnique({
    where: { user_id: userId },
    include: teacherSummaryInclude,
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher profile not found.');
  }

  return serializeTeacher(teacher);
}

export async function loadTeacherSummaryById(teacherId: string): Promise<TeacherSummary> {
  const teacher = await getDb().teachers.findUnique({
    where: { id: teacherId },
    include: teacherSummaryInclude,
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher not found.');
  }

  return serializeTeacher(teacher);
}

export async function assertTeacherWritable(
  userId: string,
): Promise<{ id: string; approval_status: string | null; current_step: number | null }> {
  const teacher = await getDb().teachers.findUnique({
    where: { user_id: userId },
    select: { id: true, is_deleted: true, approval_status: true, current_step: true },
  });

  if (teacher === null) {
    throw ApiError.notFound('Teacher profile not found.');
  }

  if (teacher.is_deleted === true) {
    throw new ApiError('TEACHER_DELETED', 'This teacher profile has been deleted.');
  }

  return teacher;
}

async function currentSettings() {
  const settings = await getDb().platform_settings.findUnique({ where: { id: 1 } });

  if (settings === null) {
    throw new ApiError('INTERNAL_ERROR', 'Commission terms are not configured.');
  }

  return settings;
}

async function currentAcceptance(teacherId: string, termsVersion: string) {
  return getDb().teacher_agreement_acceptances.findUnique({
    where: {
      teacher_id_terms_version: {
        teacher_id: teacherId,
        terms_version: termsVersion,
      },
    },
  });
}

function serializeAcceptance(
  acceptance: teacher_agreement_acceptances,
): TeacherAgreementAcceptance {
  return {
    id: acceptance.id,
    teacher_id: acceptance.teacher_id,
    terms_version: acceptance.terms_version,
    commission_rate_shown: Number(acceptance.commission_rate_shown),
    min_commission_shown: Number(acceptance.min_commission_shown),
    terms_text_snapshot: acceptance.terms_text_snapshot,
    accepted_at: acceptance.accepted_at.toISOString(),
    is_current: acceptance.is_current ?? false,
  };
}

export async function getMe(userId: string): Promise<MeResponse> {
  const user = await sessionUser(userId);
  const db = getDb();

  if (user.role === 'teacher') {
    const teacher = await db.teachers.findUnique({
      where: { user_id: userId },
      include: teacherSummaryInclude,
    });

    return {
      user,
      ...(teacher === null ? {} : { teacher: serializeTeacher(teacher) }),
    };
  }

  if (user.role === 'school') {
    const school = await db.schools.findUnique({
      where: { user_id: userId },
    });

    return {
      user,
      ...(school === null ? {} : { school: serializeSchool(school) }),
    };
  }

  return { user };
}

export async function updateTeacherBase(
  userId: string,
  input: TeacherBaseRequest,
): Promise<TeacherSummary> {
  const teacher = await assertTeacherWritable(userId);
  const db = getDb();
  const now = new Date();

  await db.$transaction(async (tx) => {
    await tx.teachers.update({
      where: { id: teacher.id },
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
        current_step: Math.max(teacher.current_step ?? 1, 2),
        updated_at: now,
      },
    });

    await tx.onboarding_events.create({
      data: {
        user_id: userId,
        role: 'teacher',
        teacher_id: teacher.id,
        event_name: 'step_saved',
        step: 'personal_details',
        properties: {},
        created_at: now,
      },
    });
  });

  return loadTeacherSummary(userId);
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export function uniqueClassSubjects(pairs: TeacherClassSubject[]): TeacherClassSubject[] {
  return [...new Map(pairs.map((pair) => [`${pair.class_id}:${pair.subject_id}`, pair])).values()];
}

export async function validateClassSubjects(pairs: TeacherClassSubject[]): Promise<void> {
  const mappings = await getDb().class_subjects.findMany({
    where: {
      OR: pairs.map((pair) => ({
        class_id: pair.class_id,
        subject_id: pair.subject_id,
      })),
    },
    select: { class_id: true, subject_id: true },
  });

  if (mappings.length !== pairs.length) {
    throw ApiError.validation([
      { field: 'class_subjects', issue: 'contains a subject that is not available for its class' },
    ]);
  }
}

export async function updateTeacherDomain(
  userId: string,
  input: TeacherDomainRequest,
): Promise<TeacherSummary> {
  const teacher = await assertTeacherWritable(userId);
  const db = getDb();
  const pairs = uniqueClassSubjects(input.class_subjects);
  const subjectIds = unique(pairs.map((pair) => pair.subject_id));
  const classIds = unique(pairs.map((pair) => pair.class_id));
  const qualificationIds = unique(
    (input.qualifications ?? []).map((qualification) => qualification.qualification_id),
  );

  const [, qualifications] = await Promise.all([
    validateClassSubjects(pairs),
    qualificationIds.length === 0
      ? Promise.resolve([])
      : db.qualifications.findMany({
          where: { id: { in: qualificationIds } },
          select: { id: true },
        }),
  ]);

  if (qualifications.length !== qualificationIds.length) {
    throw ApiError.notFound('Qualification not found.');
  }

  const now = new Date();

  await db.$transaction(async (tx) => {
    await tx.teacher_class_subjects.deleteMany({ where: { teacher_id: teacher.id } });
    await tx.teacher_class_subjects.createMany({
      data: pairs.map((pair) => ({
        teacher_id: teacher.id,
        class_id: pair.class_id,
        subject_id: pair.subject_id,
      })),
    });

    await tx.teacher_subjects.deleteMany({ where: { teacher_id: teacher.id } });
    await tx.teacher_subjects.createMany({
      data: subjectIds.map((subjectId) => ({ teacher_id: teacher.id, subject_id: subjectId })),
    });

    await tx.teacher_classes.deleteMany({ where: { teacher_id: teacher.id } });
    await tx.teacher_classes.createMany({
      data: classIds.map((classId) => ({ teacher_id: teacher.id, class_id: classId })),
    });

    if (input.qualifications !== undefined) {
      await tx.teacher_qualifications.deleteMany({ where: { teacher_id: teacher.id } });
      if (input.qualifications.length > 0) {
        await tx.teacher_qualifications.createMany({
          data: input.qualifications.map((qualification) => ({
            teacher_id: teacher.id,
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

    await tx.teachers.update({
      where: { id: teacher.id },
      data: {
        current_step: Math.max(teacher.current_step ?? 1, qualificationIds.length > 0 ? 4 : 3),
        updated_at: now,
      },
    });

    await tx.onboarding_events.create({
      data: {
        user_id: userId,
        role: 'teacher',
        teacher_id: teacher.id,
        event_name: 'step_saved',
        step: 'subjects_classes',
        properties: {},
        created_at: now,
      },
    });

    if (qualificationIds.length > 0) {
      await tx.onboarding_events.create({
        data: {
          user_id: userId,
          role: 'teacher',
          teacher_id: teacher.id,
          event_name: 'step_saved',
          step: 'qualifications',
          properties: {},
          created_at: now,
        },
      });
    }
  });

  return loadTeacherSummary(userId);
}

export async function updateTeacherLocations(
  userId: string,
  input: TeacherLocationsRequest,
): Promise<TeacherSummary> {
  const teacher = await assertTeacherWritable(userId);
  const db = getDb();
  const districtIds = unique(input.district_ids);
  const districts = await db.districts.findMany({
    where: { id: { in: districtIds } },
    select: { id: true },
  });

  if (districts.length !== districtIds.length) {
    throw ApiError.validation([{ field: 'district_ids', issue: 'contains unknown districts' }]);
  }

  const homePincode = input.home_pincode.trim();
  const pin = await db.pincodes.findFirst({
    where: { pincode: homePincode, is_active: true },
    select: { pincode: true },
  });
  if (!pin) {
    throw ApiError.validation([
      {
        field: 'home_pincode',
        issue: `We couldn't find PIN code ${homePincode}. Check the 6 digits and try again.`,
      },
    ]);
  }

  const address = input.address.trim();
  const now = new Date();

  await db.$transaction(async (tx) => {
    await tx.teacher_districts.deleteMany({ where: { teacher_id: teacher.id } });
    await tx.teacher_districts.createMany({
      data: districtIds.map((districtId) => ({
        teacher_id: teacher.id,
        district_id: districtId,
      })),
    });

    await tx.teachers.update({
      where: { id: teacher.id },
      data: {
        current_step: Math.max(teacher.current_step ?? 1, 5),
        home_pincode: homePincode,
        address,
        updated_at: now,
      },
    });

    await tx.onboarding_events.create({
      data: {
        user_id: userId,
        role: 'teacher',
        teacher_id: teacher.id,
        event_name: 'step_saved',
        step: 'locations',
        properties: {},
        created_at: now,
      },
    });
  });

  return loadTeacherSummary(userId);
}

export async function completeTeacherProfile(userId: string): Promise<TeacherCompleteResponse> {
  const teacher = await assertTeacherWritable(userId);
  const db = getDb();
  const settings = await currentSettings();
  const acceptance = await currentAcceptance(teacher.id, settings.terms_version);

  if (acceptance === null) {
    throw new ApiError(
      'AGREEMENT_REQUIRED',
      'Accept the current commission agreement before submitting your profile.',
    );
  }

  const [user, profile, pairCount, districtCount, qualificationCount, documents] =
    await Promise.all([
      db.users.findUnique({ where: { id: userId }, select: { whatsapp_verified: true } }),
      db.teachers.findUnique({
        where: { id: teacher.id },
        select: {
          full_name: true,
          gender: true,
          date_of_birth: true,
          marital_status: true,
          english_level: true,
          has_conveyance: true,
          experience_months: true,
          expected_salary: true,
          salary_type: true,
          address: true,
          home_pincode: true,
        },
      }),
      db.teacher_class_subjects.count({ where: { teacher_id: teacher.id } }),
      db.teacher_districts.count({ where: { teacher_id: teacher.id } }),
      db.teacher_qualifications.count({ where: { teacher_id: teacher.id } }),
      db.teacher_documents.findMany({
        where: {
          teacher_id: teacher.id,
          is_current: true,
          document_type: { in: ['photo', 'resume', 'qualification_certificate'] },
        },
        select: { document_type: true },
      }),
    ]);

  const documentTypes = new Set(documents.map((document) => document.document_type));
  const fields: { field: string; issue: string }[] = [];

  if (user?.whatsapp_verified !== true) {
    fields.push({ field: 'mobile', issue: 'must be verified' });
  }

  if (profile === null || profile.full_name.trim().length === 0) {
    fields.push({ field: 'full_name', issue: 'is required' });
  }

  if (profile?.gender === null || profile?.gender === undefined) {
    fields.push({ field: 'gender', issue: 'is required' });
  }

  if (profile?.date_of_birth === null || profile?.date_of_birth === undefined) {
    fields.push({ field: 'date_of_birth', issue: 'is required' });
  }

  if (profile?.marital_status === null || profile?.marital_status === undefined) {
    fields.push({ field: 'marital_status', issue: 'is required' });
  }

  if (profile?.english_level === null || profile?.english_level === undefined) {
    fields.push({ field: 'english_level', issue: 'is required' });
  }

  if (profile?.has_conveyance === null || profile?.has_conveyance === undefined) {
    fields.push({ field: 'has_conveyance', issue: 'is required' });
  }

  if (profile?.experience_months === null || profile?.experience_months === undefined) {
    fields.push({ field: 'experience_months', issue: 'is required' });
  }

  if (profile?.expected_salary === null || profile?.expected_salary === undefined) {
    fields.push({ field: 'expected_salary', issue: 'is required' });
  }

  if (profile?.salary_type === null || profile?.salary_type === undefined) {
    fields.push({ field: 'salary_type', issue: 'is required' });
  }

  const address = profile?.address ?? null;
  if (address === null || address.trim().length === 0) {
    fields.push({ field: 'address', issue: 'is required' });
  }

  const homePincode = profile?.home_pincode ?? null;
  if (homePincode === null || !/^\d{6}$/.test(homePincode)) {
    fields.push({ field: 'home_pincode', issue: 'is required' });
  }

  if (pairCount === 0) {
    fields.push({
      field: 'class_subjects',
      issue: 'at least one class and subject pair is required',
    });
  }

  if (qualificationCount === 0) {
    fields.push({ field: 'qualifications', issue: 'at least one qualification is required' });
  }

  if (districtCount === 0) {
    fields.push({ field: 'district_ids', issue: 'at least one district is required' });
  }

  if (!documentTypes.has('photo')) {
    fields.push({ field: 'documents.photo', issue: 'photo is required' });
  }

  if (!documentTypes.has('qualification_certificate')) {
    fields.push({
      field: 'documents.qualification_certificate',
      issue: 'qualification certificate is required',
    });
  }

  if (!documentTypes.has('resume')) {
    fields.push({ field: 'documents.resume', issue: 'resume is required' });
  }

  if (fields.length > 0) {
    throw ApiError.validation(fields);
  }

  const now = new Date();
  const resubmission = teacher.approval_status === 'rejected';

  await db.$transaction(async (tx) => {
    await tx.teachers.update({
      where: { id: teacher.id },
      data: {
        profile_completed: true,
        submitted_for_review_at: now,
        approval_status: 'pending',
        rejection_reason: null,
        current_step: 8,
        updated_at: now,
      },
    });

    if (resubmission) {
      await tx.teacher_verification_history.create({
        data: {
          teacher_id: teacher.id,
          previous_status: teacher.approval_status,
          new_status: 'pending',
          remarks: 'Teacher resubmitted the profile.',
          created_at: now,
        },
      });
    }

    await tx.onboarding_events.create({
      data: {
        user_id: userId,
        role: 'teacher',
        teacher_id: teacher.id,
        event_name: resubmission ? 'resubmitted' : 'submitted',
        step: 'review',
        properties: {},
        created_at: now,
      },
    });
  });

  return { profile_completed: true, approval_status: 'pending' };
}

export async function getCurrentAgreement(userId: string): Promise<TeacherAgreementCurrent> {
  const teacher = await useTeacherId(userId);
  const settings = await currentSettings();
  const acceptance = await currentAcceptance(teacher.id, settings.terms_version);

  return {
    terms_version: settings.terms_version,
    commission_rate_min: Number(settings.commission_rate_min),
    commission_rate_max: Number(settings.commission_rate_max),
    commission_rate_applicable: Number(settings.commission_rate_applicable),
    min_commission: Number(settings.min_commission),
    terms_text: settings.terms_text,
    accepted: acceptance !== null,
  };
}

async function useTeacherId(userId: string): Promise<{ id: string; is_deleted: boolean | null }> {
  const teacher = await teacherOrThrow(userId, { id: true, is_deleted: true });

  if (teacher.is_deleted === true) {
    throw new ApiError('TEACHER_DELETED', 'This teacher profile has been deleted.');
  }

  return teacher;
}

export async function acceptAgreement(
  userId: string,
  input: TeacherAgreementAcceptRequest,
  context: { ip: string | null; userAgent: string | null },
): Promise<{ acceptance: TeacherAgreementAcceptance; created: boolean }> {
  const teacher = await useTeacherId(userId);
  const settings = await currentSettings();

  if (input.terms_version !== settings.terms_version) {
    throw new ApiError(
      'TERMS_VERSION_STALE',
      'The commission terms have changed. Refresh and accept the current version.',
    );
  }

  const applicableRate = Number(settings.commission_rate_applicable);

  if (input.commission_rate !== applicableRate) {
    throw new ApiError(
      'COMMISSION_RATE_MISMATCH',
      `Commission rate must be ${applicableRate}% (received ${input.commission_rate}%).`,
    );
  }

  const existing = await currentAcceptance(teacher.id, settings.terms_version);

  if (existing !== null) {
    return { acceptance: serializeAcceptance(existing), created: false };
  }

  const current = await getDb().teachers.findUnique({
    where: { id: teacher.id },
    select: { current_step: true },
  });
  const now = new Date();
  const acceptance = await getDb().$transaction(async (tx) => {
    await tx.teacher_agreement_acceptances.updateMany({
      where: { teacher_id: teacher.id, is_current: true },
      data: { is_current: false, superseded_at: now },
    });

    const created = await tx.teacher_agreement_acceptances.create({
      data: {
        teacher_id: teacher.id,
        terms_version: settings.terms_version,
        commission_rate_shown: settings.commission_rate_applicable,
        min_commission_shown: settings.min_commission,
        terms_text_snapshot: settings.terms_text,
        accepted_at: now,
        ip_address: context.ip,
        user_agent: context.userAgent,
        is_current: true,
      },
    });

    await tx.teachers.update({
      where: { id: teacher.id },
      data: {
        agreement_terms_version: settings.terms_version,
        agreement_accepted_at: now,
        current_step: Math.max(current?.current_step ?? 1, 7),
        updated_at: now,
      },
    });

    await tx.onboarding_events.create({
      data: {
        user_id: userId,
        role: 'teacher',
        teacher_id: teacher.id,
        event_name: 'agreement_accepted',
        step: 'agreement',
        properties: {},
        created_at: now,
      },
    });

    return created;
  });

  return { acceptance: serializeAcceptance(acceptance), created: true };
}
