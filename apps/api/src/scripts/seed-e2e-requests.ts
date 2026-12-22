import { hashPassword } from '../lib/auth.js';
import { closeDb, getDb } from '../lib/db.js';

const password = 'E2ePassword123!';
const adminEmail = 'e2e-requests-admin@example.com';
const schoolEmail = 'e2e-requests-school@example.com';
const teacherEmail = 'e2e-requests-teacher@example.com';

const adminUserId = '10000000-0000-4000-8000-000000000001';
const schoolUserId = '10000000-0000-4000-8000-000000000002';
const schoolId = '10000000-0000-4000-8000-000000000003';
const teacherUserId = '10000000-0000-4000-8000-000000000004';
const teacherId = '10000000-0000-4000-8000-000000000005';
const stateId = '10000000-0000-4000-8000-000000000006';
const districtId = '10000000-0000-4000-8000-000000000007';
const subjectId = '10000000-0000-4000-8000-000000000008';
const classId = '10000000-0000-4000-8000-000000000009';

const requirementIds = {
  waiting: '30000000-0000-4000-8000-000000000001',
  interested: '30000000-0000-4000-8000-000000000002',
  rejected: '30000000-0000-4000-8000-000000000003',
  linked: '30000000-0000-4000-8000-000000000004',
  interview: '30000000-0000-4000-8000-000000000005',
  joined: '30000000-0000-4000-8000-000000000006',
  sendable: '30000000-0000-4000-8000-000000000007',
} as const;

const requestIds = {
  waiting: '40000000-0000-4000-8000-000000000001',
  interested: '40000000-0000-4000-8000-000000000002',
  rejected: '40000000-0000-4000-8000-000000000003',
  linked: '40000000-0000-4000-8000-000000000004',
  interview: '40000000-0000-4000-8000-000000000005',
  joined: '40000000-0000-4000-8000-000000000006',
} as const;

async function main(): Promise<void> {
  const db = getDb();
  const passwordHash = await hashPassword(password);
  const now = new Date();

  await db.auth_rate_events.deleteMany({
    where: {
      OR: [
        { scope: 'auth.login.ip' },
        { scope: 'auth.login.email', key: { in: [adminEmail, schoolEmail, teacherEmail] } },
      ],
    },
  });

  let settings = await db.platform_settings.findUnique({ where: { id: 1 } });
  if (settings === null) {
    settings = await db.platform_settings.create({
      data: {
        id: 1,
        terms_version: 'e2e-requests-terms',
        terms_text: 'E2E request fixture terms.',
      },
    });
  }

  await db.users.upsert({
    where: { id: adminUserId },
    create: {
      id: adminUserId,
      email: adminEmail,
      mobile: '9000000011',
      role: 'admin',
      password_hash: passwordHash,
      email_verified_at: now,
      whatsapp_verified: true,
      account_status: 'active',
      is_active: true,
    },
    update: {
      email: adminEmail,
      mobile: '9000000011',
      role: 'admin',
      password_hash: passwordHash,
      email_verified_at: now,
      whatsapp_verified: true,
      account_status: 'active',
      is_active: true,
      failed_login_attempts: 0,
      locked_until: null,
    },
  });

  await db.users.upsert({
    where: { id: schoolUserId },
    create: {
      id: schoolUserId,
      email: schoolEmail,
      mobile: '9000000012',
      role: 'school',
      password_hash: passwordHash,
      email_verified_at: now,
      whatsapp_verified: true,
      account_status: 'active',
      is_active: true,
    },
    update: {
      email: schoolEmail,
      mobile: '9000000012',
      role: 'school',
      password_hash: passwordHash,
      email_verified_at: now,
      whatsapp_verified: true,
      account_status: 'active',
      is_active: true,
      failed_login_attempts: 0,
      locked_until: null,
    },
  });

  await db.users.upsert({
    where: { id: teacherUserId },
    create: {
      id: teacherUserId,
      email: teacherEmail,
      mobile: '9000000013',
      role: 'teacher',
      password_hash: passwordHash,
      email_verified_at: now,
      whatsapp_verified: true,
      account_status: 'active',
      is_active: true,
    },
    update: {
      email: teacherEmail,
      mobile: '9000000013',
      role: 'teacher',
      password_hash: passwordHash,
      email_verified_at: now,
      whatsapp_verified: true,
      account_status: 'active',
      is_active: true,
      failed_login_attempts: 0,
      locked_until: null,
    },
  });

  await db.schools.upsert({
    where: { id: schoolId },
    create: {
      id: schoolId,
      user_id: schoolUserId,
      name: 'E2E Requests School',
      school_code: 'E2EREQSCHOOL',
      contact_person: 'E2E Requests Admin',
      phone: '9000000012',
      email: schoolEmail,
      approval_status: 'approved',
      profile_completed: true,
      onboarding_version: 2,
      verification_required: false,
      submitted_at: now,
      is_active: true,
    },
    update: {
      user_id: schoolUserId,
      name: 'E2E Requests School',
      school_code: 'E2EREQSCHOOL',
      approval_status: 'approved',
      profile_completed: true,
      onboarding_version: 2,
      verification_required: false,
      submitted_at: now,
      is_active: true,
      blocked_at: null,
      block_reason: null,
      updated_at: now,
    },
  });

  await db.states.upsert({
    where: { id: stateId },
    create: {
      id: stateId,
      name: 'E2E Requests State',
      is_active: true,
      display_order: 998,
    },
    update: { name: 'E2E Requests State', is_active: true },
  });

  await db.districts.upsert({
    where: { id: districtId },
    create: {
      id: districtId,
      state_id: stateId,
      name: 'E2E Requests District',
      is_active: true,
      is_launched: true,
      display_order: 1,
    },
    update: {
      state_id: stateId,
      name: 'E2E Requests District',
      is_active: true,
      is_launched: true,
    },
  });

  await db.subjects.upsert({
    where: { id: subjectId },
    create: {
      id: subjectId,
      name: 'E2E Requests Mathematics',
      is_active: true,
      display_order: 998,
    },
    update: { name: 'E2E Requests Mathematics', is_active: true },
  });

  await db.classes.upsert({
    where: { id: classId },
    create: {
      id: classId,
      name: 'E2E Requests Class 10',
      is_active: true,
      display_order: 998,
    },
    update: { name: 'E2E Requests Class 10', is_active: true },
  });

  await db.teachers.upsert({
    where: { id: teacherId },
    create: {
      id: teacherId,
      user_id: teacherUserId,
      teacher_code: 'E2EREQTEACHER',
      full_name: 'E2E Requests Teacher',
      current_step: 5,
      approval_status: 'approved',
      approved_by: adminUserId,
      approved_at: now,
      submitted_for_review_at: now,
      account_status: 'active',
      profile_completed: true,
      is_deleted: false,
      is_banned: false,
      strike_count: 0,
      agreement_terms_version: settings.terms_version,
      agreement_accepted_at: now,
    },
    update: {
      user_id: teacherUserId,
      full_name: 'E2E Requests Teacher',
      current_step: 5,
      approval_status: 'approved',
      approved_by: adminUserId,
      approved_at: now,
      submitted_for_review_at: now,
      account_status: 'active',
      profile_completed: true,
      is_deleted: false,
      is_banned: false,
      strike_count: 0,
      rejection_reason: null,
      agreement_terms_version: settings.terms_version,
      agreement_accepted_at: now,
      updated_at: now,
    },
  });

  await db.teacher_agreement_acceptances.deleteMany({ where: { teacher_id: teacherId } });
  await db.teacher_agreement_acceptances.create({
    data: {
      teacher_id: teacherId,
      terms_version: settings.terms_version,
      commission_rate_shown: settings.commission_rate_applicable,
      min_commission_shown: settings.min_commission,
      accepted_at: now,
      is_current: true,
    },
  });

  const allRequirementIds = Object.values(requirementIds);
  const fixtureShortCodes = ['WAT234', 'NTR234', 'REJ234', 'LTR234', 'NTV234', 'JN2345'];
  await db.notification_logs.deleteMany({
    where: {
      OR: [
        { user_id: { in: [adminUserId, teacherUserId] } },
        ...fixtureShortCodes.map((shortCode) => ({
          entity_ref: { startsWith: shortCode },
        })),
      ],
    },
  });
  await db.messages.deleteMany({ where: { requirement_id: { in: allRequirementIds } } });
  await db.requirement_teachers.deleteMany({
    where: {
      OR: [{ requirement_id: { in: allRequirementIds } }, { teacher_id: teacherId }],
    },
  });

  const requirements = [
    {
      id: requirementIds.waiting,
      title: 'E2E Requests Waiting',
      sourceCount: 1,
      open: true,
    },
    {
      id: requirementIds.interested,
      title: 'E2E Requests Interested',
      sourceCount: 1,
      open: true,
    },
    {
      id: requirementIds.rejected,
      title: 'E2E Requests Not Interested',
      sourceCount: 1,
      open: true,
    },
    {
      id: requirementIds.linked,
      title: 'E2E Requests In Progress',
      sourceCount: 1,
      open: true,
    },
    {
      id: requirementIds.interview,
      title: 'E2E Requests Interview',
      sourceCount: 1,
      open: true,
    },
    {
      id: requirementIds.joined,
      title: 'E2E Requests Joined',
      sourceCount: 1,
      open: true,
    },
    {
      id: requirementIds.sendable,
      title: 'E2E Requests Sendable',
      sourceCount: 0,
      open: true,
    },
  ];

  for (const requirement of requirements) {
    await db.requirements.upsert({
      where: { id: requirement.id },
      create: {
        id: requirement.id,
        school_id: schoolId,
        title: requirement.title,
        subject_id: subjectId,
        class_id: classId,
        district_id: districtId,
        pincode: '110099',
        address: 'E2E Requests Address',
        experience_required: '2 years',
        salary_min: 30000,
        salary_max: 45000,
        hiring_type: 'Full time',
        extra_notes: 'E2E requests fixture requirement.',
        number_of_teachers: 1,
        status: 'open',
        source_count: requirement.sourceCount,
      },
      update: {
        school_id: schoolId,
        title: requirement.title,
        subject_id: subjectId,
        class_id: classId,
        district_id: districtId,
        pincode: '110099',
        address: 'E2E Requests Address',
        experience_required: '2 years',
        salary_min: 30000,
        salary_max: 45000,
        hiring_type: 'Full time',
        extra_notes: 'E2E requests fixture requirement.',
        number_of_teachers: 1,
        status: 'open',
        source_count: requirement.sourceCount,
        updated_at: now,
      },
    });
  }

  await db.requirement_teachers.createMany({
    data: [
      {
        id: requestIds.waiting,
        requirement_id: requirementIds.waiting,
        teacher_id: teacherId,
        status: 'sent',
        short_code: 'WAT234',
        expires_at: new Date(now.getTime() + 48 * 60 * 60 * 1000),
        created_at: now,
      },
      {
        id: requestIds.interested,
        requirement_id: requirementIds.interested,
        teacher_id: teacherId,
        status: 'interested',
        response: 'yes',
        responded_at: new Date(now.getTime() - 2 * 60 * 60 * 1000),
        short_code: 'NTR234',
        created_at: new Date(now.getTime() - 3 * 60 * 60 * 1000),
      },
      {
        id: requestIds.rejected,
        requirement_id: requirementIds.rejected,
        teacher_id: teacherId,
        status: 'rejected',
        response: 'no',
        responded_at: new Date(now.getTime() - 3 * 60 * 60 * 1000),
        reason: 'Not interested',
        reason_source: 'teacher',
        rejected_at: new Date(now.getTime() - 3 * 60 * 60 * 1000),
        short_code: 'REJ234',
        created_at: new Date(now.getTime() - 4 * 60 * 60 * 1000),
      },
      {
        id: requestIds.linked,
        requirement_id: requirementIds.linked,
        teacher_id: teacherId,
        status: 'sent_to_school',
        response: 'yes',
        responded_at: new Date(now.getTime() - 5 * 60 * 60 * 1000),
        short_code: 'LTR234',
        created_at: new Date(now.getTime() - 6 * 60 * 60 * 1000),
      },
      {
        id: requestIds.interview,
        requirement_id: requirementIds.interview,
        teacher_id: teacherId,
        status: 'interview_scheduled',
        response: 'yes',
        responded_at: new Date(now.getTime() - 7 * 60 * 60 * 1000),
        interview_date: new Date('2026-12-22T00:00:00.000Z'),
        interview_time: new Date('1970-01-01T10:30:00.000Z'),
        interview_mode: 'online',
        interview_status: 'scheduled',
        short_code: 'NTV234',
        created_at: new Date(now.getTime() - 8 * 60 * 60 * 1000),
      },
      {
        id: requestIds.joined,
        requirement_id: requirementIds.joined,
        teacher_id: teacherId,
        status: 'joined',
        response: 'yes',
        responded_at: new Date(now.getTime() - 9 * 60 * 60 * 1000),
        joined_on: new Date('2026-12-01T00:00:00.000Z'),
        salary_confirmed: true,
        salary_amount: 45000,
        short_code: 'JN2345',
        created_at: new Date(now.getTime() - 10 * 60 * 60 * 1000),
      },
    ],
  });

  process.stdout.write('E2E request fixtures ready.\n');
}

main()
  .catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : 'E2E request seed failed.'}\n`,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
