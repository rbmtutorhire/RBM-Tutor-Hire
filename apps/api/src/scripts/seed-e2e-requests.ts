import { hashPassword } from '../lib/auth.js';
import { closeDb, getDb } from '../lib/db.js';

const password = 'E2ePassword123!';
const adminEmail = 'e2e-requests-admin@example.com';
const limitedAdminEmail = 'e2e-requests-limited@example.com';
const schoolEmail = 'e2e-requests-school@example.com';
const teacherEmail = 'e2e-requests-teacher@example.com';

const adminUserId = '10000000-0000-4000-8000-000000000001';
const limitedAdminUserId = '10000000-0000-4000-8000-000000000010';
const adminRoleId = '00000000-0000-4000-8000-000000000001';
const limitedRoleId = '20000000-0000-4000-8000-000000000001';
const limitedRoleName = 'E2E Dashboard Only';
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
  expired: '30000000-0000-4000-8000-000000000008',
  closedBeforeReply: '30000000-0000-4000-8000-000000000009',
} as const;

const requestIds = {
  waiting: '40000000-0000-4000-8000-000000000001',
  interested: '40000000-0000-4000-8000-000000000002',
  rejected: '40000000-0000-4000-8000-000000000003',
  linked: '40000000-0000-4000-8000-000000000004',
  interview: '40000000-0000-4000-8000-000000000005',
  joined: '40000000-0000-4000-8000-000000000006',
  expired: '40000000-0000-4000-8000-000000000007',
  closedBeforeReply: '40000000-0000-4000-8000-000000000008',
} as const;

const allRequirementIds = Object.values(requirementIds);

async function main(): Promise<void> {
  const db = getDb();
  const passwordHash = await hashPassword(password);
  const now = new Date();

  await db.auth_rate_events.deleteMany({
    where: {
      OR: [
        { scope: 'auth.login.ip' },
        {
          scope: 'auth.login.email',
          key: { in: [adminEmail, limitedAdminEmail, schoolEmail, teacherEmail] },
        },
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
      full_name: 'E2E Requests Admin',
      email: adminEmail,
      mobile: '9000000011',
      role: 'admin',
      admin_role_id: adminRoleId,
      member_status: 'active',
      must_change_password: false,
      revoked_at: null,
      password_hash: passwordHash,
      email_verified_at: now,
      whatsapp_verified: true,
      account_status: 'active',
      is_active: true,
    },
    update: {
      full_name: 'E2E Requests Admin',
      email: adminEmail,
      mobile: '9000000011',
      role: 'admin',
      admin_role_id: adminRoleId,
      member_status: 'active',
      must_change_password: false,
      revoked_at: null,
      password_hash: passwordHash,
      email_verified_at: now,
      whatsapp_verified: true,
      account_status: 'active',
      is_active: true,
      failed_login_attempts: 0,
      locked_until: null,
    },
  });

  const limitedRole = await db.admin_roles.upsert({
    where: { name: limitedRoleName },
    create: {
      id: limitedRoleId,
      name: limitedRoleName,
      description: 'E2E limited admin role with dashboard access only.',
    },
    update: { is_archived: false },
    select: { id: true },
  });
  await db.admin_role_permissions.deleteMany({ where: { role_id: limitedRole.id } });
  await db.admin_role_permissions.createMany({
    data: [{ role_id: limitedRole.id, permission: 'dashboard' }],
    skipDuplicates: true,
  });
  await db.users.upsert({
    where: { id: limitedAdminUserId },
    create: {
      id: limitedAdminUserId,
      full_name: 'E2E Requests Limited Admin',
      email: limitedAdminEmail,
      mobile: '9000000014',
      role: 'admin',
      admin_role_id: limitedRole.id,
      member_status: 'active',
      must_change_password: false,
      revoked_at: null,
      password_hash: passwordHash,
      email_verified_at: now,
      whatsapp_verified: true,
      account_status: 'active',
      is_active: true,
    },
    update: {
      full_name: 'E2E Requests Limited Admin',
      email: limitedAdminEmail,
      mobile: '9000000014',
      role: 'admin',
      admin_role_id: limitedRole.id,
      member_status: 'active',
      must_change_password: false,
      revoked_at: null,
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

  await db.commissions.deleteMany({
    where: {
      OR: [{ requirement_id: { in: allRequirementIds } }, { teacher_id: teacherId }],
    },
  });
  await db.teacher_strikes.deleteMany({ where: { teacher_id: teacherId } });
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

  const fixtureShortCodes = [
    'WAT234',
    'NTR234',
    'REJ234',
    'LTR234',
    'NTV234',
    'JN2345',
    'EXP234',
    'CLS234',
  ];
  await db.notification_logs.deleteMany({
    where: {
      OR: [
        { user_id: { in: [adminUserId, schoolUserId, teacherUserId] } },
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
    {
      id: requirementIds.expired,
      title: 'E2E Requests Expired',
      sourceCount: 1,
      open: true,
    },
    {
      id: requirementIds.closedBeforeReply,
      title: 'E2E Requests Closed Before Reply',
      sourceCount: 1,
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
        experience_required: '2–5 years',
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
        experience_required: '2–5 years',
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
      {
        id: requestIds.expired,
        requirement_id: requirementIds.expired,
        teacher_id: teacherId,
        status: 'expired',
        expires_at: new Date(now.getTime() - 6 * 60 * 60 * 1000),
        short_code: 'EXP234',
        created_at: new Date(now.getTime() - 54 * 60 * 60 * 1000),
      },
      {
        id: requestIds.closedBeforeReply,
        requirement_id: requirementIds.closedBeforeReply,
        teacher_id: teacherId,
        status: 'rejected',
        reason: 'Requirement withdrawn by school',
        reason_source: 'school',
        rejected_at: new Date(now.getTime() - 4 * 60 * 60 * 1000),
        expires_at: new Date(now.getTime() + 20 * 60 * 60 * 1000),
        short_code: 'CLS234',
        created_at: new Date(now.getTime() - 24 * 60 * 60 * 1000),
      },
    ],
  });

  const minutesAgo = (minutes: number): Date => new Date(now.getTime() - minutes * 60 * 1000);

  await db.notification_logs.createMany({
    data: [
      {
        id: '50000000-0000-4000-8000-000000000001',
        user_id: teacherUserId,
        channel: 'in_app',
        template_key: 'teacher_new_request',
        to_address: teacherEmail,
        payload: {
          subject_name: 'E2E Requests Mathematics',
          class_name: 'E2E Requests Class 10',
          district_name: 'E2E Requests District',
          salary: '30000',
          short_code: 'WAT234',
          expires_at: '31 Dec 2026, 11:59 PM',
          url: `http://localhost:3001/teacher/requests/${requestIds.waiting}`,
        },
        status: 'sent',
        sent_at: minutesAgo(1),
        created_at: minutesAgo(1),
        read_at: null,
      },
      {
        id: '50000000-0000-4000-8000-000000000002',
        user_id: teacherUserId,
        channel: 'in_app',
        template_key: 'teacher_selected',
        to_address: teacherEmail,
        payload: {
          subject_name: 'E2E Requests Mathematics',
          class_name: 'E2E Requests Class 10',
          url: 'http://localhost:3001/teacher/profile',
        },
        status: 'sent',
        sent_at: minutesAgo(2),
        created_at: minutesAgo(2),
        read_at: null,
      },
      {
        id: '50000000-0000-4000-8000-000000000003',
        user_id: teacherUserId,
        channel: 'in_app',
        template_key: 'teacher_interview_scheduled',
        to_address: teacherEmail,
        payload: {
          subject_name: 'E2E Requests Mathematics',
          class_name: 'E2E Requests Class 10',
          interview_date: '22 Dec 2026',
          interview_time: '10:30 AM',
          interview_mode: 'Online',
          url: `http://localhost:3001/teacher/requests/${requestIds.interview}`,
        },
        status: 'delivered',
        sent_at: minutesAgo(3),
        created_at: minutesAgo(3),
        read_at: null,
      },
    ],
  });

  for (let index = 4; index <= 23; index += 1) {
    const unread = index <= 10;
    const createdAt = minutesAgo(index);
    const suffix = String(index).padStart(12, '0');

    await db.notification_logs.create({
      data: {
        id: `50000000-0000-4000-8000-${suffix}`,
        user_id: teacherUserId,
        channel: 'in_app',
        template_key: 'teacher_approved',
        to_address: teacherEmail,
        payload: { teacher_name: 'E2E Requests Teacher' },
        status: 'sent',
        sent_at: createdAt,
        created_at: createdAt,
        read_at: unread ? null : new Date(createdAt.getTime() + 30 * 1000),
      },
    });
  }

  await db.notification_logs.createMany({
    data: [
      {
        id: '80000000-0000-4000-8000-000000000001',
        user_id: adminUserId,
        channel: 'in_app',
        template_key: 'admin_new_requirement',
        to_address: adminEmail,
        payload: {
          subject_name: 'E2E Requests Mathematics',
          class_name: 'E2E Requests Class 10',
          school_name: 'E2E Requests School',
          url: 'http://localhost:3001/admin/requirements',
        },
        status: 'sent',
        sent_at: minutesAgo(4),
        created_at: minutesAgo(4),
        read_at: null,
      },
      {
        id: '80000000-0000-4000-8000-000000000002',
        user_id: adminUserId,
        channel: 'in_app',
        template_key: 'admin_new_requirement',
        to_address: adminEmail,
        payload: {
          subject_name: 'E2E Requests Science',
          class_name: 'E2E Requests Class 9',
          school_name: 'E2E Requests School',
          url: 'http://localhost:3001/admin/requirements',
        },
        status: 'delivered',
        sent_at: minutesAgo(6),
        created_at: minutesAgo(6),
        read_at: minutesAgo(5),
      },
      {
        id: '60000000-0000-4000-8000-000000000001',
        user_id: schoolUserId,
        channel: 'in_app',
        template_key: 'school_candidate_sent',
        to_address: schoolEmail,
        payload: {
          teacher_name: 'E2E Requests Teacher',
          subject_name: 'E2E Requests Mathematics',
          class_name: 'E2E Requests Class 10',
          url: `http://localhost:3001/school/requirements/${requirementIds.linked}/candidates/${requestIds.linked}`,
        },
        status: 'delivered',
        sent_at: minutesAgo(1),
        created_at: minutesAgo(1),
        read_at: null,
      },
      {
        id: '60000000-0000-4000-8000-000000000002',
        user_id: schoolUserId,
        channel: 'in_app',
        template_key: 'school_interview_response',
        to_address: schoolEmail,
        payload: {
          school_name: 'E2E Requests School',
          teacher_name: 'E2E Requests Teacher',
          response: 'accepted',
          requirement_title: 'E2E Requests Interview',
          url: `http://localhost:3001/school/requirements/${requirementIds.interview}/candidates/${requestIds.interview}`,
        },
        status: 'sent',
        sent_at: minutesAgo(2),
        created_at: minutesAgo(2),
        read_at: null,
      },
      {
        id: '60000000-0000-4000-8000-000000000003',
        user_id: schoolUserId,
        channel: 'in_app',
        template_key: 'school_verification_result',
        to_address: schoolEmail,
        payload: {
          response: 'approved',
          reason: '',
          next_step: 'You can publish requirements.',
          url: 'http://localhost:3001/school/profile',
        },
        status: 'sent',
        sent_at: minutesAgo(3),
        created_at: minutesAgo(3),
        read_at: minutesAgo(2),
      },
    ],
  });

  await db.messages.createMany({
    data: [
      {
        id: '70000000-0000-4000-8000-000000000001',
        requirement_id: requirementIds.interview,
        requirement_teacher_id: requestIds.interview,
        teacher_id: teacherId,
        to_role: 'teacher',
        sent_by: adminUserId,
        message_body: 'Admin: Your interview is confirmed for 22 Dec at 10:30 AM.',
        sent_at: minutesAgo(50),
        seen_at: null,
      },
      {
        id: '70000000-0000-4000-8000-000000000002',
        requirement_id: requirementIds.interview,
        requirement_teacher_id: requestIds.interview,
        teacher_id: teacherId,
        to_role: 'teacher',
        sent_by: schoolUserId,
        message_body: 'School: Please join the online interview 5 minutes early.',
        sent_at: minutesAgo(40),
        seen_at: minutesAgo(35),
      },
      {
        id: '70000000-0000-4000-8000-000000000003',
        requirement_id: requirementIds.linked,
        requirement_teacher_id: null,
        teacher_id: null,
        to_role: 'school',
        sent_by: adminUserId,
        message_body: 'Admin note: please confirm interview panel availability.',
        sent_at: minutesAgo(45),
        seen_at: null,
      },
      {
        id: '70000000-0000-4000-8000-000000000004',
        requirement_id: requirementIds.linked,
        requirement_teacher_id: null,
        teacher_id: null,
        to_role: 'admin',
        sent_by: schoolUserId,
        message_body: 'School note: panel confirmed for Friday.',
        sent_at: minutesAgo(30),
        seen_at: null,
      },
      {
        id: '70000000-0000-4000-8000-000000000005',
        requirement_id: requirementIds.interview,
        requirement_teacher_id: requestIds.interview,
        teacher_id: teacherId,
        to_role: 'school',
        sent_by: teacherUserId,
        message_body: 'Teacher: I am available for the interview at 10:30 AM.',
        sent_at: minutesAgo(25),
        seen_at: null,
      },
      {
        id: '70000000-0000-4000-8000-000000000006',
        requirement_id: requirementIds.interview,
        requirement_teacher_id: requestIds.interview,
        teacher_id: teacherId,
        to_role: 'teacher',
        sent_by: schoolUserId,
        message_body: 'School: Please bring your lesson plan.',
        sent_at: minutesAgo(20),
        seen_at: minutesAgo(15),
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
