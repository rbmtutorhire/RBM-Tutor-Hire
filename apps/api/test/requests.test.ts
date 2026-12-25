import pino from 'pino';
import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { hashPassword } from '../src/lib/auth.js';
import { closeDb, getDb, type Db } from '../src/lib/db.js';
import { config, internalJobToken } from '../src/config.js';

const logger = pino({ level: 'silent' });
const app = createApp({ logger });
const origin = 'http://localhost:3000';
const password = 'correct horse battery staple';

let db: Db;
let counter = 0;
const createdUserIds = new Set<string>();
const createdTeacherIds = new Set<string>();
const createdSchoolIds = new Set<string>();
const createdRequirementIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  counter += 1;
  return `requests.${prefix}.${Date.now()}.${counter}@example.com`;
}

function uniqueMobile(): string {
  counter += 1;
  return `8${String((Date.now() + counter * 7919) % 1_000_000_000).padStart(9, '0')}`;
}

async function createUser(role: 'teacher' | 'school' | 'admin'): Promise<{
  id: string;
  email: string;
  mobile: string;
}> {
  const email = uniqueEmail(role);
  const mobile = uniqueMobile();
  const adminRole =
    role === 'admin'
      ? await db.admin_roles.findUniqueOrThrow({ where: { builtin_key: 'admin' } })
      : null;
  const user = await db.users.create({
    data: {
      email,
      mobile,
      role,
      password_hash: await hashPassword(password),
      account_status: 'active',
      email_verified_at: new Date(),
      is_active: true,
      whatsapp_verified: true,
      ...(adminRole === null
        ? {}
        : { admin_role_id: adminRole.id, member_status: 'active' }),
    },
  });
  createdUserIds.add(user.id);

  return { id: user.id, email, mobile };
}

async function login(email: string): Promise<string> {
  const response = await supertest(app)
    .post('/v1/auth/login')
    .set('Origin', origin)
    .set('X-Forwarded-For', `198.51.100.${1 + Math.floor(Math.random() * 250)}`)
    .send({ email, password })
    .expect(200);

  return response.body.data.access_token as string;
}

async function createSchool(
  overrides: {
    approvalStatus?: string;
    name?: string;
    submittedAt?: Date | null;
    isActive?: boolean;
  } = {},
): Promise<{ id: string; name: string; userId: string; email: string; accessToken: string }> {
  const user = await createUser('school');
  const name = overrides.name ?? `Request School ${counter}`;
  const school = await db.schools.create({
    data: {
      user_id: user.id,
      name,
      school_code: `RS${Date.now()}${counter}`,
      approval_status: overrides.approvalStatus ?? 'approved',
      profile_completed: true,
      submitted_at: overrides.submittedAt === undefined ? new Date() : overrides.submittedAt,
      is_active: overrides.isActive ?? true,
    },
  });
  createdSchoolIds.add(school.id);

  return {
    id: school.id,
    name,
    userId: user.id,
    email: user.email,
    accessToken: await login(user.email),
  };
}

async function createTeacher(
  overrides: {
    approvalStatus?: string;
    isDeleted?: boolean;
    withAgreement?: boolean;
    fullName?: string;
    submitted?: boolean;
  } = {},
): Promise<{
  id: string;
  userId: string;
  email: string;
  mobile: string;
  accessToken: string;
  fullName: string;
}> {
  const user = await createUser('teacher');
  const fullName = overrides.fullName ?? `Request Teacher ${counter}`;
  const teacher = await db.teachers.create({
    data: {
      user_id: user.id,
      teacher_code: `RT${Date.now()}${counter}`,
      full_name: fullName,
      approval_status: overrides.approvalStatus ?? 'approved',
      account_status: 'active',
      submitted_for_review_at: overrides.submitted === false ? null : new Date(),
      is_deleted: overrides.isDeleted ?? false,
      is_banned: false,
      strike_count: 0,
    },
  });
  createdTeacherIds.add(teacher.id);

  if (overrides.withAgreement !== false) {
    const settings = await db.platform_settings.findUnique({ where: { id: 1 } });

    if (settings === null) {
      throw new Error('Platform settings seed row is missing.');
    }

    await db.teacher_agreement_acceptances.create({
      data: {
        teacher_id: teacher.id,
        terms_version: settings.terms_version,
        commission_rate_shown: settings.commission_rate_applicable,
        min_commission_shown: settings.min_commission,
        is_current: true,
      },
    });
  }

  return {
    id: teacher.id,
    userId: user.id,
    email: user.email,
    mobile: user.mobile,
    accessToken: await login(user.email),
    fullName,
  };
}

let masters: { subjectId: string; classId: string; districtId: string };
let invoiceCounter = 0;

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

async function createCommission(input: {
  requirementId: string;
  teacherId: string;
  schoolId: string;
  overrides?: {
    status?: string;
    joinedAt?: Date;
    firstSalaryReceived?: boolean;
    retentionCompleted?: boolean;
  };
}): Promise<{ id: string }> {
  const commission = await db.commissions.create({
    data: {
      requirement_id: input.requirementId,
      teacher_id: input.teacherId,
      school_id: input.schoolId,
      payer_role: 'teacher',
      total_salary: 30000,
      commission_rate: 40,
      commission_amount: 12000,
      min_commission: 6000,
      status: input.overrides?.status ?? 'pending',
      first_salary_received: input.overrides?.firstSalaryReceived ?? false,
      retention_period_completed: input.overrides?.retentionCompleted ?? false,
      joined_at: input.overrides?.joinedAt ?? daysAgo(31),
    },
  });

  return { id: commission.id };
}

async function createInvoice(input: {
  commissionId: string;
  teacherId: string;
  dueDate: Date;
  status?: string;
  verifiedBy?: string;
}): Promise<{ id: string; invoice_number: string }> {
  invoiceCounter += 1;
  const paid = input.status === 'paid';
  if (paid && input.verifiedBy === undefined) {
    throw new Error('verifiedBy is required for paid invoices.');
  }
  const invoice = await db.invoices.create({
    data: {
      invoice_number: `RBM-INV-${new Date().getUTCFullYear()}-${String(invoiceCounter).padStart(6, '0')}`,
      commission_id: input.commissionId,
      teacher_id: input.teacherId,
      amount: 12000,
      issued_at: daysAgo(5),
      due_date: input.dueDate,
      status: input.status ?? 'issued',
      ...(paid
        ? {
            paid_at: new Date(),
            payment_mode: 'cash',
            transaction_ref: `TEST-TXN-${Date.now()}-${invoiceCounter}`,
            verified_by: input.verifiedBy,
            verified_at: new Date(),
          }
        : {}),
    },
  });

  return { id: invoice.id, invoice_number: invoice.invoice_number };
}

async function createRequirement(
  schoolId: string,
  overrides: { status?: string; title?: string } = {},
): Promise<{ id: string; title: string }> {
  const title = overrides.title ?? `Request Requirement ${counter}`;
  const requirement = await db.requirements.create({
    data: {
      school_id: schoolId,
      title,
      subject_id: masters.subjectId,
      class_id: masters.classId,
      district_id: masters.districtId,
      salary_min: 30000,
      salary_max: 40000,
      experience_required: '0–2 years',
      hiring_type: 'Full time',
      number_of_teachers: 2,
      status: overrides.status ?? 'open',
      source_count: 0,
    },
  });
  createdRequirementIds.add(requirement.id);

  return { id: requirement.id, title };
}

async function createPipelineRow(input: {
  requirementId: string;
  teacherId: string;
  status: string;
  reasonSource?: string | null;
  reason?: string | null;
  respondedAt?: Date | null;
  rejectedAt?: Date | null;
  interviewDate?: Date | null;
  interviewTime?: Date | null;
  interviewMode?: string | null;
  interviewStatus?: string | null;
  interviewNotes?: string | null;
  interviewFeedback?: string | null;
  joinedOn?: Date | null;
  createdAt?: Date;
}): Promise<{ id: string }> {
  const row = await db.requirement_teachers.create({
    data: {
      requirement_id: input.requirementId,
      teacher_id: input.teacherId,
      status: input.status,
      reason_source: input.reasonSource ?? null,
      reason: input.reason ?? null,
      responded_at: input.respondedAt ?? null,
      rejected_at: input.rejectedAt ?? null,
      interview_date: input.interviewDate ?? null,
      interview_time: input.interviewTime ?? null,
      interview_mode: input.interviewMode ?? null,
      interview_status: input.interviewStatus ?? null,
      interview_notes: input.interviewNotes ?? null,
      interview_feedback: input.interviewFeedback ?? null,
      joined_on: input.joinedOn ?? null,
      created_at: input.createdAt ?? new Date(),
    },
    select: { id: true },
  });

  return row;
}

async function createMessage(input: {
  requirementId: string;
  requirementTeacherId?: string | null;
  teacherId?: string | null;
  toRole: string;
  sentBy: string;
  body: string;
  sentAt?: Date;
  seenAt?: Date | null;
}): Promise<{ id: string }> {
  return db.messages.create({
    data: {
      requirement_id: input.requirementId,
      requirement_teacher_id: input.requirementTeacherId ?? null,
      teacher_id: input.teacherId ?? null,
      to_role: input.toRole,
      sent_by: input.sentBy,
      message_body: input.body,
      sent_at: input.sentAt ?? new Date(),
      seen_at: input.seenAt ?? null,
    },
    select: { id: true },
  });
}

function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe.runIf(config.DATABASE_URL !== undefined)('teacher requests', () => {
  let adminToken: string;
  let adminUserId: string;
  let school: Awaited<ReturnType<typeof createSchool>>;

  beforeAll(async () => {
    db = getDb();
    const admin = await createUser('admin');
    adminToken = await login(admin.email);
    adminUserId = admin.id;
    const mapping = await db.class_subjects.findFirst();
    const district = await db.districts.findFirst();

    if (mapping === null || district === null) {
      throw new Error('Seed data missing class subjects or districts.');
    }

    masters = {
      subjectId: mapping.subject_id,
      classId: mapping.class_id,
      districtId: district.id,
    };
    school = await createSchool();
  });

  afterAll(async () => {
    const requirementIds = [...createdRequirementIds];
    const teacherIds = [...createdTeacherIds];
    await db.invoices.deleteMany({ where: { teacher_id: { in: teacherIds } } });
    await db.commissions.deleteMany({ where: { requirement_id: { in: requirementIds } } });
    await db.messages.deleteMany({ where: { requirement_id: { in: requirementIds } } });
    await db.requirement_teachers.deleteMany({
      where: {
        OR: [{ requirement_id: { in: requirementIds } }, { teacher_id: { in: teacherIds } }],
      },
    });
    await db.requirements.deleteMany({ where: { id: { in: requirementIds } } });
    await db.teacher_agreement_acceptances.deleteMany({
      where: { teacher_id: { in: teacherIds } },
    });
    await db.schools.deleteMany({ where: { id: { in: [...createdSchoolIds] } } });
    await db.teachers.deleteMany({ where: { id: { in: teacherIds } } });
    for (const userId of createdUserIds) {
      await db.onboarding_events.deleteMany({ where: { user_id: userId } });
      await db.notification_logs.deleteMany({ where: { user_id: userId } });
      await db.otp_logs.deleteMany({ where: { user_id: userId } });
    }
    await db.users.deleteMany({ where: { id: { in: [...createdUserIds] } } });
    await db.auth_rate_events.deleteMany({});
    await closeDb();
  });

  it('enforces roles on request routes', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();

    const unauthAdmin = await supertest(app).get('/v1/admin/requests').expect(401);
    expect(unauthAdmin.body.error.code).toBe('AUTH_INVALID');

    const nonAdmin = await supertest(app)
      .get('/v1/admin/requests')
      .set(auth(teacher.accessToken))
      .expect(403);
    expect(nonAdmin.body.error.code).toBe('FORBIDDEN');

    const sendByTeacher = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(teacher.accessToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(403);
    expect(sendByTeacher.body.error.code).toBe('FORBIDDEN');

    const teacherListByAdmin = await supertest(app)
      .get('/v1/teacher/requests')
      .set(auth(adminToken))
      .expect(403);
    expect(teacherListByAdmin.body.error.code).toBe('FORBIDDEN');
  });

  it('creates a sent request with code, expiry, source count and notifications', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const response = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({
        requirement_id: requirement.id,
        teacher_id: teacher.id,
        personal_note: 'Please consider this school.',
      })
      .expect(201);

    expect(response.body.data).toEqual({
      id: expect.any(String),
      status: 'sent',
      short_code: expect.stringMatching(/^[ABCDEFGHJKLMNPQRTUVWXYZ2346789]{6}$/),
      expires_at: expect.any(String),
    });
    expect(JSON.stringify(response.body.data)).not.toContain(school.name);
    const expiresIn = new Date(response.body.data.expires_at).getTime() - Date.now();
    expect(expiresIn).toBeGreaterThan(47.9 * 60 * 60 * 1000);
    expect(expiresIn).toBeLessThanOrEqual(48 * 60 * 60 * 1000);

    const storedRequirement = await db.requirements.findUniqueOrThrow({
      where: { id: requirement.id },
    });
    expect(storedRequirement.source_count).toBe(1);

    const logs = await db.notification_logs.findMany({
      where: { user_id: teacher.userId, template_key: 'teacher_new_request' },
    });
    expect(logs.map((log) => log.channel).sort()).toEqual(['email', 'in_app', 'whatsapp']);
    for (const log of logs) {
      expect(log.status).toBe('pending');
      expect(log.payload).toMatchObject({
        subject_name: expect.any(String),
        class_name: expect.any(String),
        district_name: expect.any(String),
        short_code: response.body.data.short_code,
      });
      expect(JSON.stringify(log.payload)).not.toContain(school.name);
    }

    const teacherList = await supertest(app)
      .get('/v1/teacher/requests')
      .set(auth(teacher.accessToken))
      .expect(200);
    expect(teacherList.body.data.items).toHaveLength(1);
    expect(teacherList.body.data.items[0]).toMatchObject({
      id: response.body.data.id,
      status: 'sent',
      short_code: response.body.data.short_code,
      school: null,
      requirement: {
        title: requirement.title,
        salary_min: 30000,
        salary_max: 40000,
        hiring_type: 'Full time',
      },
    });

    const detail = await supertest(app)
      .get(`/v1/teacher/requests/${response.body.data.id}`)
      .set(auth(teacher.accessToken))
      .expect(200);
    expect(detail.body.data.school).toBeNull();

    const otherTeacher = await createTeacher();
    const otherDetail = await supertest(app)
      .get(`/v1/teacher/requests/${response.body.data.id}`)
      .set(auth(otherTeacher.accessToken))
      .expect(404);
    expect(otherDetail.body.error.code).toBe('NOT_FOUND');

    const duplicate = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(409);
    expect(duplicate.body.error.code).toBe('ALREADY_REQUESTED');

    const adminList = await supertest(app)
      .get('/v1/admin/requests')
      .query({ requirement_id: requirement.id, status: 'sent', teacher_id: teacher.id })
      .set(auth(adminToken))
      .expect(200);
    expect(adminList.body.data.items).toHaveLength(1);
    expect(adminList.body.data.items[0]).toMatchObject({
      id: response.body.data.id,
      status: 'sent',
      school: { id: school.id, name: school.name },
      teacher: { id: teacher.id, full_name: teacher.fullName },
    });
  });

  it('applies send gates in order before validating the personal note', async () => {
    const openRequirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const unverifiedSchool = await createSchool({ approvalStatus: 'pending' });
    const blockedRequirement = await createRequirement(unverifiedSchool.id);
    const closedRequirement = await createRequirement(school.id, { status: 'closed' });
    const unapprovedTeacher = await createTeacher({ approvalStatus: 'pending' });
    const deletedTeacher = await createTeacher({ isDeleted: true });
    const noAgreementTeacher = await createTeacher({ withAgreement: false });

    const invalidNote = 'x'.repeat(1001);

    const unverified = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({
        requirement_id: blockedRequirement.id,
        teacher_id: teacher.id,
        personal_note: invalidNote,
      })
      .expect(409);
    expect(unverified.body.error.code).toBe('SCHOOL_NOT_VERIFIED');

    const unapproved = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({
        requirement_id: openRequirement.id,
        teacher_id: unapprovedTeacher.id,
        personal_note: invalidNote,
      })
      .expect(409);
    expect(unapproved.body.error.code).toBe('TEACHER_NOT_APPROVED');

    const deleted = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({
        requirement_id: openRequirement.id,
        teacher_id: deletedTeacher.id,
        personal_note: invalidNote,
      })
      .expect(409);
    expect(deleted.body.error.code).toBe('TEACHER_DELETED');

    const noAgreement = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({
        requirement_id: openRequirement.id,
        teacher_id: noAgreementTeacher.id,
        personal_note: invalidNote,
      })
      .expect(409);
    expect(noAgreement.body.error.code).toBe('AGREEMENT_REQUIRED');

    const closed = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({
        requirement_id: closedRequirement.id,
        teacher_id: teacher.id,
        personal_note: invalidNote,
      })
      .expect(409);
    expect(closed.body.error.code).toBe('REQUIREMENT_CLOSED');

    const requestedRequirement = await createRequirement(school.id);
    await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requestedRequirement.id, teacher_id: teacher.id })
      .expect(201);
    const duplicate = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({
        requirement_id: requestedRequirement.id,
        teacher_id: teacher.id,
        personal_note: invalidNote,
      })
      .expect(409);
    expect(duplicate.body.error.code).toBe('ALREADY_REQUESTED');

    const noRow = await db.requirement_teachers.findMany({
      where: {
        requirement_id: { in: [blockedRequirement.id, openRequirement.id, closedRequirement.id] },
      },
    });
    expect(noRow).toHaveLength(0);

    const invalid = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({
        requirement_id: openRequirement.id,
        teacher_id: teacher.id,
        personal_note: invalidNote,
      })
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalid.body.error.fields).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'personal_note' })]),
    );
  });

  it('records YES then refuses a second response, notifying admins only via WhatsApp and in-app', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const created = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(201);

    await db.notification_logs.deleteMany({ where: { user_id: { in: [...createdUserIds] } } });

    const responded = await supertest(app)
      .post(`/v1/teacher/requests/${created.body.data.id}/respond`)
      .set(auth(teacher.accessToken))
      .send({ response: 'yes' })
      .expect(200);

    expect(responded.body.data).toMatchObject({
      id: created.body.data.id,
      status: 'interested',
      response: 'yes',
      responded_at: expect.any(String),
      expires_at: null,
    });

    const adminUsers = await db.users.findMany({
      where: { role: 'admin', account_status: 'active' },
      select: { id: true },
    });
    const adminIds = adminUsers.map((user) => user.id);
    const adminLogs = await db.notification_logs.findMany({
      where: {
        user_id: { in: adminIds },
        template_key: 'admin_teacher_response',
        entity_ref: { contains: created.body.data.short_code },
      },
    });
    expect(adminLogs).toHaveLength(adminIds.length * 2);
    expect(new Set(adminLogs.map((log) => log.channel))).toEqual(new Set(['whatsapp', 'in_app']));

    const again = await supertest(app)
      .post(`/v1/teacher/requests/${created.body.data.id}/respond`)
      .set(auth(teacher.accessToken))
      .send({ response: 'no' })
      .expect(409);
    expect(again.body.error.code).toBe('INVALID_STAGE_TRANSITION');

    const stored = await db.teachers.findUniqueOrThrow({ where: { id: teacher.id } });
    expect(stored.strike_count).toBe(0);
  });

  it('records NO with teacher rejection metadata and no strike', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const created = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(201);

    const responded = await supertest(app)
      .post(`/v1/teacher/requests/${created.body.data.id}/respond`)
      .set(auth(teacher.accessToken))
      .send({ response: 'no' })
      .expect(200);

    expect(responded.body.data).toMatchObject({
      status: 'rejected',
      response: 'no',
      expires_at: null,
      rejection: {
        reason: 'declined by teacher',
        reason_source: 'teacher',
        rejected_at: expect.any(String),
      },
    });
    const stored = await db.teachers.findUniqueOrThrow({ where: { id: teacher.id } });
    expect(stored.strike_count).toBe(0);
  });

  it('keeps one request per requirement and teacher across rejected, expired and joined rows', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const created = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(201);

    const requestId = created.body.data.id;
    const shortCode = created.body.data.short_code;
    const rejected = await supertest(app)
      .post(`/v1/teacher/requests/${requestId}/respond`)
      .set(auth(teacher.accessToken))
      .send({ response: 'no' })
      .expect(200);

    const requestLogCount = await db.notification_logs.count({
      where: { user_id: teacher.userId, template_key: 'teacher_new_request' },
    });
    expect(requestLogCount).toBe(3);

    const duplicateRejected = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(409);
    expect(duplicateRejected.body.error.code).toBe('ALREADY_REQUESTED');

    const rejectedRow = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: requestId },
    });
    expect(rejectedRow).toMatchObject({
      id: requestId,
      status: 'rejected',
      response: 'no',
      reason: 'declined by teacher',
      reason_source: 'teacher',
      short_code: shortCode,
      expires_at: null,
    });
    expect(rejectedRow.rejected_at?.toISOString()).toBe(rejected.body.data.rejection.rejected_at);

    const expiredAt = new Date(Date.now() - 60_000);
    await db.requirement_teachers.update({
      where: { id: requestId },
      data: { status: 'expired', expires_at: expiredAt },
    });
    const beforeExpiredDuplicate = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: requestId },
    });

    const duplicateExpired = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(409);
    expect(duplicateExpired.body.error.code).toBe('ALREADY_REQUESTED');

    const expiredRow = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: requestId },
    });
    expect(expiredRow).toEqual(beforeExpiredDuplicate);
    expect(expiredRow).toMatchObject({
      status: 'expired',
      short_code: shortCode,
      expires_at: expiredAt,
    });

    await db.requirement_teachers.update({
      where: { id: requestId },
      data: { status: 'joined', joined_on: new Date() },
    });
    const beforeJoinedDuplicate = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: requestId },
    });

    const duplicateJoined = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(409);
    expect(duplicateJoined.body.error.code).toBe('ALREADY_REQUESTED');

    const joinedRow = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: requestId },
    });
    expect(joinedRow).toEqual(beforeJoinedDuplicate);
    expect(joinedRow.status).toBe('joined');

    const rows = await db.requirement_teachers.findMany({
      where: { requirement_id: requirement.id, teacher_id: teacher.id },
    });
    expect(rows).toHaveLength(1);
    const storedRequirement = await db.requirements.findUniqueOrThrow({
      where: { id: requirement.id },
    });
    expect(storedRequirement.source_count).toBe(1);
    const logsAfterDuplicates = await db.notification_logs.count({
      where: { user_id: teacher.userId, template_key: 'teacher_new_request' },
    });
    expect(logsAfterDuplicates).toBe(requestLogCount);
  });

  it('maps concurrent duplicate sends to ALREADY_REQUESTED without a second request', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const payload = { requirement_id: requirement.id, teacher_id: teacher.id };

    const [first, second] = await Promise.all([
      supertest(app).post('/v1/admin/requests').set(auth(adminToken)).send(payload),
      supertest(app).post('/v1/admin/requests').set(auth(adminToken)).send(payload),
    ]);

    expect([first.status, second.status].sort((a, b) => a - b)).toEqual([201, 409]);
    const rejectedResponse = first.status === 409 ? first : second;
    expect(rejectedResponse.body.error.code).toBe('ALREADY_REQUESTED');

    const rows = await db.requirement_teachers.findMany({
      where: { requirement_id: requirement.id, teacher_id: teacher.id },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe('sent');
    const storedRequirement = await db.requirements.findUniqueOrThrow({
      where: { id: requirement.id },
    });
    expect(storedRequirement.source_count).toBe(1);
    const logs = await db.notification_logs.findMany({
      where: { user_id: teacher.userId, template_key: 'teacher_new_request' },
    });
    expect(logs).toHaveLength(3);
  });

  it('allows a response past the 48-hour mark until the daily job expires the row', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const created = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(201);
    await db.requirement_teachers.update({
      where: { id: created.body.data.id },
      data: { expires_at: new Date(Date.now() - 60_000) },
    });

    const accepted = await supertest(app)
      .post(`/v1/teacher/requests/${created.body.data.id}/respond`)
      .set(auth(teacher.accessToken))
      .send({ response: 'yes' })
      .expect(200);
    expect(accepted.body.data.status).toBe('interested');
  });

  it('runs the daily job through the internal route and applies all daily predicates', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const created = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(201);
    await db.requirement_teachers.update({
      where: { id: created.body.data.id },
      data: { expires_at: new Date(Date.now() - 60_000) },
    });

    const eligibleCommission = await createCommission({
      requirementId: requirement.id,
      teacherId: teacher.id,
      schoolId: school.id,
      overrides: { joinedAt: daysAgo(31), firstSalaryReceived: true },
    });
    const cancelledRequirement = await createRequirement(school.id);
    const cancelledTeacher = await createTeacher();
    const cancelledCommission = await createCommission({
      requirementId: cancelledRequirement.id,
      teacherId: cancelledTeacher.id,
      schoolId: school.id,
      overrides: { status: 'cancelled', joinedAt: daysAgo(31) },
    });

    const reminderRequirement = await createRequirement(school.id);
    const reminderTeacher = await createTeacher();
    const reminderCommission = await createCommission({
      requirementId: reminderRequirement.id,
      teacherId: reminderTeacher.id,
      schoolId: school.id,
      overrides: { status: 'invoiced', joinedAt: daysAgo(31), retentionCompleted: true },
    });
    const overdueInvoice = await createInvoice({
      commissionId: reminderCommission.id,
      teacherId: reminderTeacher.id,
      dueDate: daysAgo(2),
    });
    const paidRequirement = await createRequirement(school.id);
    const paidTeacher = await createTeacher();
    const paidCommission = await createCommission({
      requirementId: paidRequirement.id,
      teacherId: paidTeacher.id,
      schoolId: school.id,
      overrides: { status: 'invoiced', joinedAt: daysAgo(31), retentionCompleted: true },
    });
    await createInvoice({
      commissionId: paidCommission.id,
      teacherId: paidTeacher.id,
      dueDate: daysAgo(2),
      status: 'paid',
      verifiedBy: adminUserId,
    });

    const forbidden = await supertest(app).post('/v1/internal/jobs/daily').expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const first = await supertest(app)
      .post('/v1/internal/jobs/daily')
      .set('X-Internal-Token', internalJobToken())
      .expect(200);
    expect(first.body.data).toEqual({
      job: 'daily',
      started_at: expect.any(String),
      finished_at: expect.any(String),
      counts: {
        expired_requests: expect.any(Number),
        retention_completed: expect.any(Number),
        reminders_enqueued: expect.any(Number),
        audit_logs_purged: expect.any(Number),
      },
    });
    expect(first.body.data.counts.expired_requests).toBeGreaterThanOrEqual(1);
    expect(first.body.data.counts.retention_completed).toBeGreaterThanOrEqual(1);
    expect(first.body.data.counts.reminders_enqueued).toBeGreaterThanOrEqual(1);

    const expired = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: created.body.data.id },
    });
    expect(expired.status).toBe('expired');
    expect(expired.expires_at).not.toBeNull();
    const storedTeacher = await db.teachers.findUniqueOrThrow({ where: { id: teacher.id } });
    expect(storedTeacher.strike_count).toBe(0);

    const retained = await db.commissions.findUniqueOrThrow({
      where: { id: eligibleCommission.id },
    });
    expect(retained.retention_period_completed).toBe(true);
    expect(retained.retention_completed_at).not.toBeNull();
    expect(retained.status).toBe('pending');
    expect(retained.commission_eligible).toBe(true);

    const skippedCancelled = await db.commissions.findUniqueOrThrow({
      where: { id: cancelledCommission.id },
    });
    expect(skippedCancelled.retention_period_completed).toBe(false);
    expect(skippedCancelled.retention_completed_at).toBeNull();

    const reminderLogs = await db.notification_logs.findMany({
      where: {
        user_id: reminderTeacher.userId,
        template_key: 'teacher_commission_reminder',
        entity_ref: { startsWith: `${overdueInvoice.id}:` },
      },
      orderBy: { channel: 'asc' },
    });
    expect(reminderLogs.map((log) => log.channel)).toEqual(['email', 'in_app', 'whatsapp']);
    for (const log of reminderLogs) {
      expect(log.status).toBe('pending');
      expect(log.entity_ref).toMatch(new RegExp(`^${overdueInvoice.id}:\\d{4}-\\d{2}-\\d{2}$`));
      expect(log.payload).toMatchObject({
        invoice_no: overdueInvoice.invoice_number,
        amount: 12000,
        due_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        url: expect.stringContaining('/teacher/invoices'),
      });
    }

    const paidLogs = await db.notification_logs.findMany({
      where: {
        user_id: paidTeacher.userId,
        template_key: 'teacher_commission_reminder',
      },
    });
    expect(paidLogs).toHaveLength(0);

    const second = await supertest(app)
      .post('/v1/internal/jobs/daily')
      .set('X-Internal-Token', internalJobToken())
      .expect(200);
    expect(second.body.data.counts).toEqual({
      expired_requests: 0,
      retention_completed: 0,
      reminders_enqueued: 0,
      audit_logs_purged: 0,
    });
    const afterRepeat = await db.notification_logs.count({
      where: {
        user_id: reminderTeacher.userId,
        template_key: 'teacher_commission_reminder',
        entity_ref: { startsWith: `${overdueInvoice.id}:` },
      },
    });
    expect(afterRepeat).toBe(3);

    const lateResponse = await supertest(app)
      .post(`/v1/teacher/requests/${created.body.data.id}/respond`)
      .set(auth(teacher.accessToken))
      .send({ response: 'yes' })
      .expect(409);
    expect(lateResponse.body.error.code).toBe('INVALID_STAGE_TRANSITION');
  });

  it('filters and paginates admin requests', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const created = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(201);

    const list = await supertest(app)
      .get('/v1/admin/requests')
      .query({ requirement_id: requirement.id, limit: 1, page: 1 })
      .set(auth(adminToken))
      .expect(200);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].id).toBe(created.body.data.id);
    expect(list.body.data.pagination).toMatchObject({
      page: 1,
      limit: 1,
      total: 1,
      total_pages: 1,
    });

    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const empty = await supertest(app)
      .get('/v1/admin/requests')
      .query({ requirement_id: requirement.id, date_from: tomorrow })
      .set(auth(adminToken))
      .expect(200);
    expect(empty.body.data.items).toHaveLength(0);
  });

  it('handles teacher interview responses and own candidate thread visibility', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const otherTeacher = await createTeacher();
    const otherRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: otherTeacher.id,
      status: 'sent_to_school',
    });
    const row = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: teacher.id,
      status: 'interview_scheduled',
      interviewDate: new Date('2026-12-20T00:00:00.000Z'),
      interviewTime: new Date('1970-01-01T15:00:00.000Z'),
      interviewMode: 'online',
      interviewStatus: 'scheduled',
    });

    const accepted = await supertest(app)
      .post(`/v1/teacher/requests/${row.id}/interview-response`)
      .set(auth(teacher.accessToken))
      .send({ accept: true })
      .expect(200);
    expect(accepted.body.data.status).toBe('interview_scheduled');
    expect(accepted.body.data.interview).toEqual({
      date: '2026-12-20',
      time: '15:00:00',
      mode: 'online',
      status: 'scheduled',
    });

    const acceptedLogs = await db.notification_logs.findMany({
      where: {
        template_key: 'school_interview_response',
        entity_ref: `${row.id}:interview:accepted`,
      },
    });
    expect(acceptedLogs.map((log) => log.channel).sort()).toEqual(['email', 'in_app']);
    for (const log of acceptedLogs) {
      expect(log.user_id).toBe(school.userId);
      expect(log.status).toBe('pending');
      expect(log.to_address).toBe(log.channel === 'email' ? school.email : school.userId);
      expect(log.payload).toMatchObject({
        teacher_name: teacher.fullName,
        school_name: school.name,
        response: 'accepted',
        requirement_title: requirement.title,
        url: expect.stringContaining(`/school/requirements/${requirement.id}/candidates/${row.id}`),
      });
      expect(JSON.stringify(log)).not.toContain(teacher.email);
      expect(JSON.stringify(log)).not.toContain(teacher.mobile);
    }

    await supertest(app)
      .post(`/v1/teacher/requests/${row.id}/interview-response`)
      .set(auth(teacher.accessToken))
      .send({ accept: true })
      .expect(200);
    const dedupedAcceptedCount = await db.notification_logs.count({
      where: {
        template_key: 'school_interview_response',
        entity_ref: `${row.id}:interview:accepted`,
      },
    });
    expect(dedupedAcceptedCount).toBe(2);

    const invalid = await supertest(app)
      .post(`/v1/teacher/requests/${row.id}/interview-response`)
      .set(auth(teacher.accessToken))
      .send({ accept: 'yes' })
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

    const declined = await supertest(app)
      .post(`/v1/teacher/requests/${row.id}/interview-response`)
      .set(auth(teacher.accessToken))
      .send({ accept: false })
      .expect(200);
    expect(declined.body.data.status).toBe('rejected');
    expect(declined.body.data.rejection).toMatchObject({
      reason: 'declined interview',
      reason_source: 'teacher',
      rejected_at: expect.any(String),
    });
    const stored = await db.requirement_teachers.findUniqueOrThrow({ where: { id: row.id } });
    expect(stored).toMatchObject({
      status: 'rejected',
      reason: 'declined interview',
      reason_source: 'teacher',
      interview_status: 'scheduled',
    });
    expect(stored.rejected_at).not.toBeNull();

    const declinedLogs = await db.notification_logs.findMany({
      where: {
        template_key: 'school_interview_response',
        entity_ref: `${row.id}:interview:declined`,
      },
    });
    expect(declinedLogs.map((log) => log.channel).sort()).toEqual(['email', 'in_app']);
    for (const log of declinedLogs) {
      expect(log.user_id).toBe(school.userId);
      expect(log.status).toBe('pending');
      expect(log.payload).toMatchObject({
        teacher_name: teacher.fullName,
        school_name: school.name,
        response: 'declined',
        requirement_title: requirement.title,
        url: expect.stringContaining(`/school/requirements/${requirement.id}/candidates/${row.id}`),
      });
      expect(JSON.stringify(log)).not.toContain(teacher.email);
      expect(JSON.stringify(log)).not.toContain(teacher.mobile);
    }

    const repeat = await supertest(app)
      .post(`/v1/teacher/requests/${row.id}/interview-response`)
      .set(auth(teacher.accessToken))
      .send({ accept: true })
      .expect(409);
    expect(repeat.body.error.code).toBe('INVALID_STAGE_TRANSITION');

    const stranger = await supertest(app)
      .post(`/v1/teacher/requests/${row.id}/interview-response`)
      .set(auth(otherTeacher.accessToken))
      .send({ accept: true })
      .expect(404);
    expect(stranger.body.error.code).toBe('NOT_FOUND');

    const unsubmitted = await createTeacher({ submitted: false });
    const gated = await supertest(app)
      .post(`/v1/teacher/requests/${row.id}/interview-response`)
      .set(auth(unsubmitted.accessToken))
      .send({ accept: true })
      .expect(409);
    expect(gated.body.error.code).toBe('ONBOARDING_INCOMPLETE');

    const first = await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: row.id,
      teacherId: teacher.id,
      toRole: 'teacher',
      sentBy: adminUserId,
      body: 'Admin to teacher',
      sentAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    const second = await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: row.id,
      teacherId: teacher.id,
      toRole: 'teacher',
      sentBy: school.userId,
      body: 'School to teacher',
      sentAt: new Date('2026-01-02T00:00:00.000Z'),
    });
    await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: row.id,
      teacherId: teacher.id,
      toRole: 'school',
      sentBy: adminUserId,
      body: 'Not for the teacher',
    });
    await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: otherRow.id,
      teacherId: otherTeacher.id,
      toRole: 'teacher',
      sentBy: adminUserId,
      body: 'Another candidate',
    });
    await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: null,
      teacherId: null,
      toRole: 'teacher',
      sentBy: adminUserId,
      body: 'Requirement level note',
    });

    const list = await supertest(app)
      .get(`/v1/teacher/requests/${row.id}/messages`)
      .set(auth(teacher.accessToken))
      .expect(200);
    expect(list.body.data.items).toEqual([
      {
        id: first.id,
        requirement_id: requirement.id,
        requirement_teacher_id: row.id,
        to_role: 'teacher',
        sent_by: adminUserId,
        message_body: 'Admin to teacher',
        sent_at: '2026-01-01T00:00:00.000Z',
        seen_at: null,
      },
      {
        id: second.id,
        requirement_id: requirement.id,
        requirement_teacher_id: row.id,
        to_role: 'teacher',
        sent_by: school.userId,
        message_body: 'School to teacher',
        sent_at: '2026-01-02T00:00:00.000Z',
        seen_at: null,
      },
    ]);
    expect(JSON.stringify(list.body.data)).not.toContain('school_name');

    const otherList = await supertest(app)
      .get(`/v1/teacher/requests/${row.id}/messages`)
      .set(auth(otherTeacher.accessToken))
      .expect(404);
    expect(otherList.body.error.code).toBe('NOT_FOUND');

    const gatedList = await supertest(app)
      .get(`/v1/teacher/requests/${row.id}/messages`)
      .set(auth(unsubmitted.accessToken))
      .expect(409);
    expect(gatedList.body.error.code).toBe('ONBOARDING_INCOMPLETE');
  });

  it('creates and lists admin messages with scoped validation', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const row = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: teacher.id,
      status: 'sent_to_school',
    });
    const otherRequirement = await createRequirement(school.id);
    const otherTeacher = await createTeacher();
    const otherRow = await createPipelineRow({
      requirementId: otherRequirement.id,
      teacherId: otherTeacher.id,
      status: 'sent_to_school',
    });

    const targeted = await supertest(app)
      .post('/v1/admin/messages')
      .set(auth(adminToken))
      .send({
        requirement_id: requirement.id,
        requirement_teacher_id: row.id,
        to_role: 'teacher',
        message: '  Admin to teacher  ',
      })
      .expect(201);
    expect(targeted.body.data).toEqual({
      id: expect.any(String),
      requirement_id: requirement.id,
      requirement_teacher_id: row.id,
      to_role: 'teacher',
      sent_by: adminUserId,
      message_body: '  Admin to teacher  ',
      sent_at: expect.any(String),
      seen_at: null,
    });
    const targetedRow = await db.messages.findUniqueOrThrow({
      where: { id: targeted.body.data.id },
    });
    expect(targetedRow.teacher_id).toBe(teacher.id);

    const missingCandidate = await supertest(app)
      .post('/v1/admin/messages')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, to_role: 'teacher', message: 'Hi' })
      .expect(400);
    expect(missingCandidate.body.error.code).toBe('VALIDATION_ERROR');

    const broadcast = await supertest(app)
      .post('/v1/admin/messages')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, to_role: 'school', message: 'School note' })
      .expect(201);
    expect(broadcast.body.data.requirement_teacher_id).toBeNull();
    const broadcastRow = await db.messages.findUniqueOrThrow({
      where: { id: broadcast.body.data.id },
    });
    expect(broadcastRow.teacher_id).toBeNull();

    const candidateBroadcast = await supertest(app)
      .post('/v1/admin/messages')
      .set(auth(adminToken))
      .send({
        requirement_id: requirement.id,
        requirement_teacher_id: row.id,
        to_role: 'school',
        message: 'Candidate school note',
      })
      .expect(201);
    expect(candidateBroadcast.body.data.requirement_teacher_id).toBe(row.id);

    const foreignCandidate = await supertest(app)
      .post('/v1/admin/messages')
      .set(auth(adminToken))
      .send({
        requirement_id: requirement.id,
        requirement_teacher_id: otherRow.id,
        to_role: 'teacher',
        message: 'Wrong requirement',
      })
      .expect(404);
    expect(foreignCandidate.body.error.code).toBe('CANDIDATE_NOT_FOUND');

    const missingRequirement = await supertest(app)
      .post('/v1/admin/messages')
      .set(auth(adminToken))
      .send({
        requirement_id: '00000000-0000-4000-8000-000000000000',
        to_role: 'school',
        message: 'Missing',
      })
      .expect(404);
    expect(missingRequirement.body.error.code).toBe('NOT_FOUND');

    const wrongRole = await supertest(app)
      .post('/v1/admin/messages')
      .set(auth(teacher.accessToken))
      .send({ requirement_id: requirement.id, to_role: 'school', message: 'Nope' })
      .expect(403);
    expect(wrongRole.body.error.code).toBe('FORBIDDEN');

    const listRequirement = await createRequirement(school.id);
    const listTeacher = await createTeacher();
    const listRow = await createPipelineRow({
      requirementId: listRequirement.id,
      teacherId: listTeacher.id,
      status: 'sent_to_school',
    });
    const earlier = await createMessage({
      requirementId: listRequirement.id,
      toRole: 'school',
      sentBy: adminUserId,
      body: 'Earlier',
      sentAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    const later = await createMessage({
      requirementId: listRequirement.id,
      requirementTeacherId: listRow.id,
      teacherId: listTeacher.id,
      toRole: 'teacher',
      sentBy: adminUserId,
      body: 'Later',
      sentAt: new Date('2026-01-02T00:00:00.000Z'),
    });

    const all = await supertest(app)
      .get('/v1/admin/messages')
      .query({ requirement_id: listRequirement.id })
      .set(auth(adminToken))
      .expect(200);
    expect(all.body.data.items.map((message: { id: string }) => message.id)).toEqual([
      earlier.id,
      later.id,
    ]);

    const thread = await supertest(app)
      .get('/v1/admin/messages')
      .query({ requirement_id: listRequirement.id, requirement_teacher_id: listRow.id })
      .set(auth(adminToken))
      .expect(200);
    expect(thread.body.data.items.map((message: { id: string }) => message.id)).toEqual([later.id]);

    const foreignThread = await supertest(app)
      .get('/v1/admin/messages')
      .query({ requirement_id: listRequirement.id, requirement_teacher_id: row.id })
      .set(auth(adminToken))
      .expect(404);
    expect(foreignThread.body.error.code).toBe('NOT_FOUND');

    const missingQuery = await supertest(app)
      .get('/v1/admin/messages')
      .set(auth(adminToken))
      .expect(400);
    expect(missingQuery.body.error.code).toBe('VALIDATION_ERROR');

    const missingListRequirement = await supertest(app)
      .get('/v1/admin/messages')
      .query({ requirement_id: '00000000-0000-4000-8000-000000000000' })
      .set(auth(adminToken))
      .expect(404);
    expect(missingListRequirement.body.error.code).toBe('NOT_FOUND');
  });

  it('handles school notes, requirement-level notes and seen state', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const otherTeacher = await createTeacher();
    const row = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: teacher.id,
      status: 'sent_to_school',
    });
    const sourcedTeacher = await createTeacher();
    const sourcedRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: sourcedTeacher.id,
      status: 'sourced',
    });
    const foreignSchool = await createSchool();
    const foreignRequirement = await createRequirement(foreignSchool.id);
    const foreignTeacher = await createTeacher();
    const foreignRow = await createPipelineRow({
      requirementId: foreignRequirement.id,
      teacherId: foreignTeacher.id,
      status: 'sent_to_school',
    });

    const noteTeacher = await supertest(app)
      .post(`/v1/school/requirements/${requirement.id}/messages`)
      .set(auth(school.accessToken))
      .send({
        requirement_teacher_id: row.id,
        to_role: 'teacher',
        message: 'Note for teacher',
      })
      .expect(201);
    expect(noteTeacher.body.data).toEqual({
      id: expect.any(String),
      requirement_id: requirement.id,
      requirement_teacher_id: row.id,
      to_role: 'teacher',
      sent_by: school.userId,
      message_body: 'Note for teacher',
      sent_at: expect.any(String),
      seen_at: null,
    });
    const noteTeacherRow = await db.messages.findUniqueOrThrow({
      where: { id: noteTeacher.body.data.id },
    });
    expect(noteTeacherRow.teacher_id).toBe(teacher.id);

    const noteAdmin = await supertest(app)
      .post(`/v1/school/requirements/${requirement.id}/messages`)
      .set(auth(school.accessToken))
      .send({ to_role: 'admin', message: 'School note to admin' })
      .expect(201);
    expect(noteAdmin.body.data.requirement_teacher_id).toBeNull();
    const noteAdminRow = await db.messages.findUniqueOrThrow({
      where: { id: noteAdmin.body.data.id },
    });
    expect(noteAdminRow.teacher_id).toBeNull();

    const noteTeacherNoCandidate = await supertest(app)
      .post(`/v1/school/requirements/${requirement.id}/messages`)
      .set(auth(school.accessToken))
      .send({ to_role: 'teacher', message: 'Requirement-level teacher note' })
      .expect(201);
    expect(noteTeacherNoCandidate.body.data.requirement_teacher_id).toBeNull();

    for (const body of [
      { to_role: 'school', message: 'Wrong audience' },
      { to_role: 'admin', message: '   ' },
      { to_role: 'admin', message: 'x'.repeat(2001) },
    ]) {
      const invalid = await supertest(app)
        .post(`/v1/school/requirements/${requirement.id}/messages`)
        .set(auth(school.accessToken))
        .send(body)
        .expect(400);
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    }

    const outOfStage = await supertest(app)
      .post(`/v1/school/requirements/${requirement.id}/messages`)
      .set(auth(school.accessToken))
      .send({ requirement_teacher_id: sourcedRow.id, to_role: 'teacher', message: 'No' })
      .expect(404);
    expect(outOfStage.body.error.code).toBe('CANDIDATE_NOT_FOUND');

    const otherSchoolCandidate = await supertest(app)
      .post(`/v1/school/requirements/${requirement.id}/messages`)
      .set(auth(school.accessToken))
      .send({ requirement_teacher_id: foreignRow.id, to_role: 'teacher', message: 'No' })
      .expect(404);
    expect(otherSchoolCandidate.body.error.code).toBe('CANDIDATE_NOT_FOUND');

    const foreignRequirementWrite = await supertest(app)
      .post(`/v1/school/requirements/${foreignRequirement.id}/messages`)
      .set(auth(school.accessToken))
      .send({ to_role: 'admin', message: 'No' })
      .expect(404);
    expect(foreignRequirementWrite.body.error.code).toBe('NOT_FOUND');

    const adminWrite = await supertest(app)
      .post(`/v1/school/requirements/${requirement.id}/messages`)
      .set(auth(adminToken))
      .send({ to_role: 'admin', message: 'No' })
      .expect(403);
    expect(adminWrite.body.error.code).toBe('FORBIDDEN');

    const blockedSchool = await createSchool({ isActive: false });
    const blockedRequirement = await createRequirement(blockedSchool.id);
    const blockedWrite = await supertest(app)
      .post(`/v1/school/requirements/${blockedRequirement.id}/messages`)
      .set(auth(blockedSchool.accessToken))
      .send({ to_role: 'admin', message: 'Blocked' })
      .expect(409);
    expect(blockedWrite.body.error.code).toBe('SCHOOL_BLOCKED');

    const blockedRead = await supertest(app)
      .get(`/v1/school/requirements/${blockedRequirement.id}/messages`)
      .set(auth(blockedSchool.accessToken))
      .expect(200);
    expect(blockedRead.body.data.items).toEqual([]);
    const blockedPipeline = await supertest(app)
      .get(`/v1/school/requirements/${blockedRequirement.id}/pipeline`)
      .set(auth(blockedSchool.accessToken))
      .expect(200);
    expect(blockedPipeline.body.data.items).toEqual([]);

    const unsubmittedSchool = await createSchool({ submittedAt: null });
    const unsubmittedRequirement = await createRequirement(unsubmittedSchool.id);
    for (const request of [
      supertest(app)
        .get(`/v1/school/requirements/${unsubmittedRequirement.id}/messages`)
        .set(auth(unsubmittedSchool.accessToken)),
      supertest(app)
        .get(`/v1/school/requirements/${unsubmittedRequirement.id}/pipeline`)
        .set(auth(unsubmittedSchool.accessToken)),
      supertest(app)
        .post(`/v1/school/requirements/${unsubmittedRequirement.id}/messages`)
        .set(auth(unsubmittedSchool.accessToken))
        .send({ to_role: 'admin', message: 'No' }),
    ]) {
      const gated = await request.expect(409);
      expect(gated.body.error.code).toBe('ONBOARDING_INCOMPLETE');
    }

    await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: null,
      toRole: 'school',
      sentBy: adminUserId,
      body: 'Admin requirement note',
      sentAt: new Date('2020-01-01T00:00:00.000Z'),
    });
    await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: null,
      toRole: 'teacher',
      sentBy: adminUserId,
      body: 'Hidden teacher requirement note',
    });
    await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: null,
      toRole: 'admin',
      sentBy: adminUserId,
      body: 'Hidden admin note',
    });
    await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: row.id,
      teacherId: teacher.id,
      toRole: 'school',
      sentBy: adminUserId,
      body: 'Candidate school note',
    });
    await createMessage({
      requirementId: foreignRequirement.id,
      requirementTeacherId: null,
      toRole: 'school',
      sentBy: adminUserId,
      body: 'Other requirement note',
    });

    const requirementNotes = await supertest(app)
      .get(`/v1/school/requirements/${requirement.id}/messages`)
      .set(auth(school.accessToken))
      .expect(200);
    expect(
      requirementNotes.body.data.items
        .map((message: { message_body: string }) => message.message_body)
        .sort(),
    ).toEqual(['Admin requirement note', 'Requirement-level teacher note', 'School note to admin']);

    const foreignNotes = await supertest(app)
      .get(`/v1/school/requirements/${foreignRequirement.id}/messages`)
      .set(auth(school.accessToken))
      .expect(404);
    expect(foreignNotes.body.error.code).toBe('NOT_FOUND');

    const teacherNotes = await supertest(app)
      .get(`/v1/school/requirements/${requirement.id}/messages`)
      .set(auth(teacher.accessToken))
      .expect(403);
    expect(teacherNotes.body.error.code).toBe('FORBIDDEN');

    const seen = await supertest(app)
      .patch(`/v1/messages/${noteTeacher.body.data.id}/seen`)
      .set(auth(teacher.accessToken))
      .expect(200);
    expect(seen.body.data.seen_at).toEqual(expect.any(String));
    const repeatSeen = await supertest(app)
      .patch(`/v1/messages/${noteTeacher.body.data.id}/seen`)
      .set(auth(teacher.accessToken))
      .expect(200);
    expect(repeatSeen.body.data.seen_at).toBe(seen.body.data.seen_at);

    const wrongSeenTeacher = await supertest(app)
      .patch(`/v1/messages/${noteTeacher.body.data.id}/seen`)
      .set(auth(otherTeacher.accessToken))
      .expect(404);
    expect(wrongSeenTeacher.body.error.code).toBe('NOT_FOUND');

    const unsubmittedTeacher = await createTeacher({ submitted: false });
    const gatedSeen = await supertest(app)
      .patch(`/v1/messages/${noteTeacher.body.data.id}/seen`)
      .set(auth(unsubmittedTeacher.accessToken))
      .expect(409);
    expect(gatedSeen.body.error.code).toBe('ONBOARDING_INCOMPLETE');

    const teacherCannotMarkAdmin = await supertest(app)
      .patch(`/v1/messages/${noteAdmin.body.data.id}/seen`)
      .set(auth(teacher.accessToken))
      .expect(404);
    expect(teacherCannotMarkAdmin.body.error.code).toBe('NOT_FOUND');

    const adminSeen = await supertest(app)
      .patch(`/v1/messages/${noteAdmin.body.data.id}/seen`)
      .set(auth(adminToken))
      .expect(200);
    expect(adminSeen.body.data.seen_at).toEqual(expect.any(String));

    const schoolCannotMarkAdmin = await supertest(app)
      .patch(`/v1/messages/${noteAdmin.body.data.id}/seen`)
      .set(auth(school.accessToken))
      .expect(404);
    expect(schoolCannotMarkAdmin.body.error.code).toBe('NOT_FOUND');

    const schoolTarget = await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: null,
      toRole: 'school',
      sentBy: adminUserId,
      body: 'For school',
    });
    const schoolSeen = await supertest(app)
      .patch(`/v1/messages/${schoolTarget.id}/seen`)
      .set(auth(school.accessToken))
      .expect(200);
    expect(schoolSeen.body.data.seen_at).toEqual(expect.any(String));

    const blockedTarget = await createMessage({
      requirementId: blockedRequirement.id,
      requirementTeacherId: null,
      toRole: 'school',
      sentBy: adminUserId,
      body: 'Blocked school target',
    });
    const blockedSeen = await supertest(app)
      .patch(`/v1/messages/${blockedTarget.id}/seen`)
      .set(auth(blockedSchool.accessToken))
      .expect(409);
    expect(blockedSeen.body.error.code).toBe('SCHOOL_BLOCKED');

    const requirementLevelTeacher = await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: null,
      toRole: 'teacher',
      sentBy: adminUserId,
      body: 'Requirement-level teacher target',
    });
    const teacherCannotMarkRequirementLevel = await supertest(app)
      .patch(`/v1/messages/${requirementLevelTeacher.id}/seen`)
      .set(auth(teacher.accessToken))
      .expect(404);
    expect(teacherCannotMarkRequirementLevel.body.error.code).toBe('NOT_FOUND');
  });

  it('returns shared-stage school pipeline and candidate details', async () => {
    const requirement = await createRequirement(school.id);
    const sentTeacher = await createTeacher();
    const sentRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: sentTeacher.id,
      status: 'sent_to_school',
    });
    const selectedTeacher = await createTeacher();
    const selectedRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: selectedTeacher.id,
      status: 'selected',
    });
    const interviewTeacher = await createTeacher();
    const interviewRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: interviewTeacher.id,
      status: 'interview_scheduled',
      interviewDate: new Date('2026-12-20T00:00:00.000Z'),
      interviewTime: new Date('1970-01-01T15:00:00.000Z'),
      interviewMode: 'online',
      interviewStatus: 'scheduled',
    });
    const joinedTeacher = await createTeacher();
    const joinedRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: joinedTeacher.id,
      status: 'joined',
      joinedOn: new Date('2026-12-25T00:00:00.000Z'),
    });
    const rejectedSchoolTeacher = await createTeacher();
    const rejectedSchoolRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: rejectedSchoolTeacher.id,
      status: 'rejected',
      reasonSource: 'school',
      rejectedAt: new Date('2026-12-21T10:00:00.000Z'),
    });
    const sourcedTeacher = await createTeacher();
    const sourcedRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: sourcedTeacher.id,
      status: 'sourced',
    });
    const sentBeforeTeacher = await createTeacher();
    const sentBeforeRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: sentBeforeTeacher.id,
      status: 'sent',
    });
    const interestedTeacher = await createTeacher();
    const interestedRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: interestedTeacher.id,
      status: 'interested',
    });
    const expiredTeacher = await createTeacher();
    const expiredRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: expiredTeacher.id,
      status: 'expired',
    });
    const rejectedTeacherTeacher = await createTeacher();
    const rejectedTeacherRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: rejectedTeacherTeacher.id,
      status: 'rejected',
      reasonSource: 'teacher',
    });
    const rejectedAdminTeacher = await createTeacher();
    const rejectedAdminRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: rejectedAdminTeacher.id,
      status: 'rejected',
      reasonSource: 'admin',
    });

    const schoolToTeacher = await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: interviewRow.id,
      teacherId: interviewTeacher.id,
      toRole: 'teacher',
      sentBy: school.userId,
      body: 'School to teacher',
      sentAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    const adminToSchool = await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: interviewRow.id,
      teacherId: interviewTeacher.id,
      toRole: 'school',
      sentBy: adminUserId,
      body: 'Admin to school',
      sentAt: new Date('2026-01-02T00:00:00.000Z'),
    });
    await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: interviewRow.id,
      teacherId: interviewTeacher.id,
      toRole: 'teacher',
      sentBy: adminUserId,
      body: 'Hidden admin to teacher',
      sentAt: new Date('2026-01-03T00:00:00.000Z'),
    });
    await createMessage({
      requirementId: requirement.id,
      requirementTeacherId: null,
      toRole: 'school',
      sentBy: adminUserId,
      body: 'Requirement-level note',
      sentAt: new Date('2026-01-04T00:00:00.000Z'),
    });

    const pipeline = await supertest(app)
      .get(`/v1/school/requirements/${requirement.id}/pipeline`)
      .set(auth(school.accessToken))
      .expect(200);
    const ids = pipeline.body.data.items.map((card: { id: string }) => card.id).sort();
    expect(ids).toEqual(
      [sentRow.id, selectedRow.id, interviewRow.id, joinedRow.id, rejectedSchoolRow.id].sort(),
    );
    for (const excludedId of [
      sourcedRow.id,
      sentBeforeRow.id,
      interestedRow.id,
      expiredRow.id,
      rejectedTeacherRow.id,
      rejectedAdminRow.id,
    ]) {
      expect(ids).not.toContain(excludedId);
    }

    const interviewCard = pipeline.body.data.items.find(
      (card: { id: string }) => card.id === interviewRow.id,
    );
    expect(interviewCard).toMatchObject({
      id: interviewRow.id,
      status: 'interview_scheduled',
      teacher: {
        full_name: interviewTeacher.fullName,
        photo_url: null,
        subjects: [],
        classes: [],
        districts: [],
        experience_months: 0,
        expected_salary: 0,
        salary_type: null,
        verification_status: 'verified',
      },
      interview: {
        date: '2026-12-20',
        time: '15:00:00',
        mode: 'online',
        status: 'scheduled',
      },
      stage_history: [
        { status: 'sent_to_school', at: null },
        { status: 'selected', at: null },
        { status: 'interview_scheduled', at: '2026-12-20T09:30:00.000Z' },
      ],
    });
    expect(interviewCard.messages.map((message: { id: string }) => message.id)).toEqual([
      schoolToTeacher.id,
      adminToSchool.id,
    ]);
    expect(interviewCard.messages[0]).toEqual({
      id: schoolToTeacher.id,
      sent_by_role: 'school',
      message_body: 'School to teacher',
      sent_at: '2026-01-01T00:00:00.000Z',
      seen_at: null,
    });
    expect(interviewCard.messages[1].sent_by_role).toBe('admin');

    const rejectedCard = pipeline.body.data.items.find(
      (card: { id: string }) => card.id === rejectedSchoolRow.id,
    );
    expect(rejectedCard.status).toBe('rejected');
    expect(rejectedCard.stage_history).toEqual([
      { status: 'sent_to_school', at: null },
      { status: 'rejected', at: '2026-12-21T10:00:00.000Z' },
    ]);

    const joinedCard = pipeline.body.data.items.find(
      (card: { id: string }) => card.id === joinedRow.id,
    );
    expect(joinedCard.stage_history[joinedCard.stage_history.length - 1]).toEqual({
      status: 'joined',
      at: '2026-12-25T00:00:00.000Z',
    });

    const detail = await supertest(app)
      .get(`/v1/school/pipeline/${interviewRow.id}`)
      .set(auth(school.accessToken))
      .expect(200);
    expect(detail.body.data).toEqual({
      candidate: {
        full_name: interviewTeacher.fullName,
        photo_url: null,
        subjects: [],
        classes: [],
        districts: [],
        experience_months: 0,
        expected_salary: 0,
        salary_type: null,
        verification_status: 'verified',
      },
      stage_history: [
        { status: 'sent_to_school', at: null },
        { status: 'selected', at: null },
        { status: 'interview_scheduled', at: '2026-12-20T09:30:00.000Z' },
      ],
      interview: {
        date: '2026-12-20',
        time: '15:00:00',
        mode: 'online',
        status: 'scheduled',
      },
      interview_notes: null,
      interview_feedback: null,
      messages: [
        {
          id: schoolToTeacher.id,
          sent_by_role: 'school',
          message_body: 'School to teacher',
          sent_at: '2026-01-01T00:00:00.000Z',
          seen_at: null,
        },
        {
          id: adminToSchool.id,
          sent_by_role: 'admin',
          message_body: 'Admin to school',
          sent_at: '2026-01-02T00:00:00.000Z',
          seen_at: null,
        },
      ],
    });
    expect(JSON.stringify(detail.body.data)).not.toContain(interviewTeacher.email);
    expect(JSON.stringify(detail.body.data)).not.toContain(interviewTeacher.mobile);

    const rejectedDetail = await supertest(app)
      .get(`/v1/school/pipeline/${rejectedSchoolRow.id}`)
      .set(auth(school.accessToken))
      .expect(200);
    expect(rejectedDetail.body.data).toMatchObject({
      stage_history: [
        { status: 'sent_to_school', at: null },
        { status: 'rejected', at: '2026-12-21T10:00:00.000Z' },
      ],
      interview: null,
    });

    const outOfStage = await supertest(app)
      .get(`/v1/school/pipeline/${sourcedRow.id}`)
      .set(auth(school.accessToken))
      .expect(404);
    expect(outOfStage.body.error.code).toBe('NOT_FOUND');

    const foreignSchool = await createSchool();
    const foreignRequirement = await createRequirement(foreignSchool.id);
    const foreignTeacher = await createTeacher();
    const foreignRow = await createPipelineRow({
      requirementId: foreignRequirement.id,
      teacherId: foreignTeacher.id,
      status: 'sent_to_school',
    });
    const foreignPipeline = await supertest(app)
      .get(`/v1/school/requirements/${foreignRequirement.id}/pipeline`)
      .set(auth(school.accessToken))
      .expect(404);
    expect(foreignPipeline.body.error.code).toBe('NOT_FOUND');
    const foreignDetail = await supertest(app)
      .get(`/v1/school/pipeline/${foreignRow.id}`)
      .set(auth(school.accessToken))
      .expect(404);
    expect(foreignDetail.body.error.code).toBe('NOT_FOUND');

    const invalidDetail = await supertest(app)
      .get('/v1/school/pipeline/not-a-uuid')
      .set(auth(school.accessToken))
      .expect(404);
    expect(invalidDetail.body.error.code).toBe('NOT_FOUND');

    const wrongRole = await supertest(app)
      .get(`/v1/school/requirements/${requirement.id}/pipeline`)
      .set(auth(adminToken))
      .expect(403);
    expect(wrongRole.body.error.code).toBe('FORBIDDEN');

    const blockedSchool = await createSchool({ isActive: false });
    const blockedRequirement = await createRequirement(blockedSchool.id);
    const blockedTeacher = await createTeacher();
    const blockedRow = await createPipelineRow({
      requirementId: blockedRequirement.id,
      teacherId: blockedTeacher.id,
      status: 'sent_to_school',
    });
    const blockedPipeline = await supertest(app)
      .get(`/v1/school/requirements/${blockedRequirement.id}/pipeline`)
      .set(auth(blockedSchool.accessToken))
      .expect(200);
    expect(blockedPipeline.body.data.items).toHaveLength(1);
    const blockedDetail = await supertest(app)
      .get(`/v1/school/pipeline/${blockedRow.id}`)
      .set(auth(blockedSchool.accessToken))
      .expect(200);
    expect(blockedDetail.body.data.candidate.full_name).toBe(blockedTeacher.fullName);

    const adminList = await supertest(app)
      .get('/v1/admin/requests')
      .query({ requirement_id: requirement.id, limit: 100 })
      .set(auth(adminToken))
      .expect(200);
    const adminInterview = adminList.body.data.items.find(
      (card: { id: string }) => card.id === interviewRow.id,
    );
    expect(adminInterview.stage_history).toEqual([
      { status: 'sent_to_school', at: null },
      { status: 'selected', at: null },
      { status: 'interview_scheduled', at: '2026-12-20T09:30:00.000Z' },
    ]);
    const adminSourced = adminList.body.data.items.find(
      (card: { id: string }) => card.id === sourcedRow.id,
    );
    expect(adminSourced.stage_history).toEqual([]);
    const adminRejectedSchool = adminList.body.data.items.find(
      (card: { id: string }) => card.id === rejectedSchoolRow.id,
    );
    expect(adminRejectedSchool.stage_history).toEqual([
      { status: 'sent_to_school', at: null },
      { status: 'rejected', at: '2026-12-21T10:00:00.000Z' },
    ]);
    const adminRejectedTeacher = adminList.body.data.items.find(
      (card: { id: string }) => card.id === rejectedTeacherRow.id,
    );
    expect(adminRejectedTeacher.stage_history).toEqual([]);
  });

  it('runs the shared pipeline through select, interview, final select and joined', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const row = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: teacher.id,
      status: 'interested',
    });

    const sent = await supertest(app)
      .post(`/v1/admin/pipeline/${row.id}/send_to_school`)
      .set(auth(adminToken))
      .expect(200);
    expect(sent.body.data.status).toBe('sent_to_school');

    const schoolSent = await db.notification_logs.findMany({
      where: { template_key: 'school_candidate_sent', entity_ref: row.id },
    });
    expect(schoolSent.length).toBeGreaterThan(0);
    expect(schoolSent.every((item) => item.to_address !== teacher.email)).toBe(true);

    const selected = await supertest(app)
      .post(`/v1/school/pipeline/${row.id}/select`)
      .set(auth(school.accessToken))
      .expect(200);
    expect(selected.body.data.status).toBe('selected');

    const selectedLogs = await db.notification_logs.findMany({
      where: { template_key: 'teacher_selected', entity_ref: row.id },
      orderBy: { channel: 'asc' },
    });
    expect(selectedLogs.map((log) => log.channel)).toEqual(['email', 'in_app']);
    expect(selectedLogs.every((log) => log.user_id === teacher.userId)).toBe(true);
    for (const log of selectedLogs) {
      expect(log.payload).toEqual({
        teacher_name: teacher.fullName,
        subject_name: expect.any(String),
        class_name: expect.any(String),
        url: expect.stringContaining(`/teacher/requests/${row.id}`),
      });
      expect(JSON.stringify(log.payload)).not.toContain(school.name);
    }

    const scheduled = await supertest(app)
      .post(`/v1/school/pipeline/${row.id}/schedule-interview`)
      .set(auth(school.accessToken))
      .send({
        scheduled_at: '2026-12-20T09:30:00.000Z',
        mode: 'online',
        notes: 'Bring lesson plan',
      })
      .expect(200);
    expect(scheduled.body.data.status).toBe('interview_scheduled');
    expect(scheduled.body.data.interview.date).toBe('2026-12-20');
    expect(scheduled.body.data.interview.time).toBe('15:00:00');
    expect(scheduled.body.data.interview_notes).toBe('Bring lesson plan');
    expect(scheduled.body.data.interview_feedback).toBeNull();
    const storedScheduled = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(storedScheduled.interview_date?.toISOString()).toBe('2026-12-20T00:00:00.000Z');
    expect(storedScheduled.interview_time?.toISOString()).toBe('1970-01-01T15:00:00.000Z');
    expect(storedScheduled.interview_status).toBe('scheduled');
    expect(storedScheduled.interview_notes).toBe('Bring lesson plan');

    const completed = await supertest(app)
      .post(`/v1/school/pipeline/${row.id}/interview-complete`)
      .set(auth(school.accessToken))
      .send({ result: 'selected', feedback: 'Good demo' })
      .expect(200);
    expect(completed.body.data.status).toBe('interview_completed');
    expect(completed.body.data.interview_notes).toBe('Bring lesson plan');
    expect(completed.body.data.interview_feedback).toBe('Good demo');
    const storedCompleted = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(storedCompleted.interview_notes).toBe('Bring lesson plan');
    expect(storedCompleted.interview_feedback).toBe('Good demo');
    expect(storedCompleted.reason).toBeNull();

    const finalSelected = await supertest(app)
      .post(`/v1/school/pipeline/${row.id}/final-select`)
      .set(auth(school.accessToken))
      .expect(200);
    expect(finalSelected.body.data.status).toBe('final_selected');

    const joined = await supertest(app)
      .post(`/v1/school/pipeline/${row.id}/mark-joined`)
      .set(auth(school.accessToken))
      .send({
        joined_on: '2026-12-22',
        salary_confirmed: true,
        salary_amount: 30000,
      })
      .expect(201);
    expect(joined.body.data.status).toBe('joined');
    expect(joined.body.data.commission_created).toBe(true);
    expect(joined.body.data.commission_status).toBe('pending');

    const commission = await db.commissions.findUniqueOrThrow({
      where: {
        requirement_id_teacher_id: {
          requirement_id: requirement.id,
          teacher_id: teacher.id,
        },
      },
    });
    expect(commission.status).toBe('pending');
    expect(commission.payer_role).toBe('teacher');
    expect(Number(commission.commission_rate)).toBe(40);
    expect(Number(commission.commission_amount)).toBe(12000);
    expect(commission.joined_at).not.toBeNull();
    expect(commission.agreement_acceptance_id).not.toBeNull();

    const revealLogs = await db.notification_logs.findMany({
      where: { template_key: 'teacher_joined_reveal', entity_ref: row.id },
    });
    expect(revealLogs.length).toBeGreaterThan(0);
    expect(revealLogs.some((item) => item.channel === 'email')).toBe(true);
    expect(revealLogs.some((item) => item.channel === 'in_app')).toBe(true);
    const joinedAdminLogs = await db.notification_logs.findMany({
      where: { template_key: 'teacher_joined', entity_ref: { startsWith: `${row.id}:` } },
    });
    expect(joinedAdminLogs.length).toBeGreaterThan(0);
    for (const log of joinedAdminLogs) {
      expect(log.payload).not.toHaveProperty('school_name');
    }
    for (const log of revealLogs) {
      expect(log.payload).toHaveProperty('school_name', school.name);
    }

    const repeat = await supertest(app)
      .post(`/v1/school/pipeline/${row.id}/mark-joined`)
      .set(auth(school.accessToken))
      .send({
        joined_on: '2026-12-22',
        salary_confirmed: true,
        salary_amount: 30000,
      })
      .expect(200);
    expect(repeat.body.data.commission_created).toBe(false);
    const commissions = await db.commissions.count({
      where: { requirement_id: requirement.id, teacher_id: teacher.id },
    });
    expect(commissions).toBe(1);
    const revealCount = await db.notification_logs.count({
      where: { template_key: 'teacher_joined_reveal', entity_ref: row.id },
    });
    expect(revealCount).toBe(revealLogs.length);
  });

  it('rejects, records no-show strikes and refuses blocked-school writes', async () => {
    const requirement = await createRequirement(school.id);
    const rejectedTeacher = await createTeacher();
    const rejectedRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: rejectedTeacher.id,
      status: 'selected',
    });

    const rejected = await supertest(app)
      .post(`/v1/school/pipeline/${rejectedRow.id}/reject`)
      .set(auth(school.accessToken))
      .send({ reason: 'Not a fit for the class' })
      .expect(200);
    expect(rejected.body.data.status).toBe('rejected');
    const storedRejected = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: rejectedRow.id },
    });
    expect(storedRejected.reason_source).toBe('school');
    expect(storedRejected.reason).toBe('Not a fit for the class');
    expect(storedRejected.rejected_at).not.toBeNull();

    const noShowTeacher = await createTeacher();
    await db.teachers.update({
      where: { id: noShowTeacher.id },
      data: { strike_count: 2 },
    });
    const secondNoShowAdmin = await createUser('admin');
    const noShowRow = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: noShowTeacher.id,
      status: 'interview_scheduled',
      interviewStatus: 'scheduled',
    });
    const noShow = await supertest(app)
      .post(`/v1/school/pipeline/${noShowRow.id}/interview-no-show`)
      .set(auth(school.accessToken))
      .expect(200);
    expect(noShow.body.data).toMatchObject({
      pipeline_id: noShowRow.id,
      status: 'rejected',
      strike_count: 3,
      auto_banned: true,
    });
    const strike = await db.teacher_strikes.findUniqueOrThrow({
      where: { id: noShow.body.data.strike_id },
    });
    expect(strike.strike_type).toBe('no_show');
    expect(strike.added_by).toBeNull();
    const bannedTeacher = await db.teachers.findUniqueOrThrow({
      where: { id: noShowTeacher.id },
    });
    expect(bannedTeacher.strike_count).toBe(3);
    expect(bannedTeacher.is_banned).toBe(true);
    expect(bannedTeacher.account_status).toBe('suspended');
    const bannedUser = await db.users.findUniqueOrThrow({
      where: { id: noShowTeacher.userId },
    });
    expect(bannedUser.account_status).toBe('suspended');
    const activeSessions = await db.auth_sessions.count({
      where: { user_id: noShowTeacher.userId, revoked_at: null },
    });
    expect(activeSessions).toBe(0);
    const strikeLog = await db.notification_logs.findFirst({
      where: { template_key: 'strike_warning', entity_ref: strike.id },
    });
    expect(strikeLog).not.toBeNull();
    expect(strikeLog?.payload).not.toHaveProperty('school_name');

    const noShowAdminLogs = await db.notification_logs.findMany({
      where: {
        template_key: 'admin_interview_no_show',
        OR: [
          { entity_ref: `${noShowRow.id}:no_show:${adminUserId}` },
          { entity_ref: `${noShowRow.id}:no_show:${secondNoShowAdmin.id}` },
        ],
      },
    });
    expect(noShowAdminLogs).toHaveLength(4);
    const noShowTemplates = await db.notification_templates.findMany({
      where: { key: 'admin_interview_no_show', channel: { in: ['email', 'in_app'] } },
    });
    expect(noShowTemplates).toHaveLength(2);
    for (const template of noShowTemplates) {
      expect(template.body).toContain('View requests: {{url}}');
      expect(template.body).not.toContain('View details:');
    }
    expect(new Set(noShowAdminLogs.map((log) => log.user_id))).toEqual(
      new Set([adminUserId, secondNoShowAdmin.id]),
    );
    expect(new Set(noShowAdminLogs.map((log) => log.channel))).toEqual(
      new Set(['email', 'in_app']),
    );
    for (const adminId of [adminUserId, secondNoShowAdmin.id]) {
      const adminLogs = noShowAdminLogs.filter((log) => log.user_id === adminId);
      expect(adminLogs).toHaveLength(2);
      expect(adminLogs.map((log) => log.entity_ref)).toEqual([
        `${noShowRow.id}:no_show:${adminId}`,
        `${noShowRow.id}:no_show:${adminId}`,
      ]);
      expect(adminLogs.every((log) => log.channel === 'email' || log.channel === 'in_app')).toBe(
        true,
      );
    }
    expect(
      noShowAdminLogs.every((log) => log.channel === 'email' || log.channel === 'in_app'),
    ).toBe(true);
    for (const log of noShowAdminLogs) {
      expect(log.payload).toMatchObject({
        teacher_name: noShowTeacher.fullName,
        subject_name: expect.any(String),
        class_name: expect.any(String),
        school_name: school.name,
        strike_count: 3,
        url: expect.stringContaining('/admin/requests'),
      });
      expect(JSON.stringify(log.payload)).not.toContain(noShowTeacher.email);
      expect(JSON.stringify(log.payload)).not.toContain(noShowTeacher.mobile);
    }

    const blockedSchool = await createSchool({ isActive: false });
    const blockedRequirement = await createRequirement(blockedSchool.id);
    const blockedTeacher = await createTeacher();
    const blockedRow = await createPipelineRow({
      requirementId: blockedRequirement.id,
      teacherId: blockedTeacher.id,
      status: 'sent_to_school',
    });
    const blockedWrite = await supertest(app)
      .post(`/v1/school/pipeline/${blockedRow.id}/select`)
      .set(auth(blockedSchool.accessToken))
      .expect(409);
    expect(blockedWrite.body.error.code).toBe('SCHOOL_BLOCKED');
    const blockedRead = await supertest(app)
      .post(`/v1/school/pipeline/${blockedRow.id}/reject`)
      .set(auth(blockedSchool.accessToken))
      .send({ reason: '' })
      .expect(409);
    expect(blockedRead.body.error.code).toBe('SCHOOL_BLOCKED');
  });

  it('lets an admin resync only status without rewriting rejection metadata', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const rejectedAt = new Date('2026-12-21T10:00:00.000Z');
    const row = await createPipelineRow({
      requirementId: requirement.id,
      teacherId: teacher.id,
      status: 'rejected',
      reason: 'Previous reason',
      reasonSource: 'school',
      rejectedAt,
      interviewNotes: 'Bring lesson plan',
      interviewFeedback: 'Previous feedback',
    });

    const resynced = await supertest(app)
      .post(`/v1/admin/pipeline/${row.id}/resync-status`)
      .set(auth(adminToken))
      .send({ status: 'selected' })
      .expect(200);
    expect(resynced.body.data).toMatchObject({
      status: 'selected',
      interview_notes: 'Bring lesson plan',
      interview_feedback: 'Previous feedback',
    });
    const stored = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(stored.status).toBe('selected');
    expect(stored.reason).toBe('Previous reason');
    expect(stored.reason_source).toBe('school');
    expect(stored.rejected_at?.toISOString()).toBe(rejectedAt.toISOString());
    expect(stored.interview_notes).toBe('Bring lesson plan');
    expect(stored.interview_feedback).toBe('Previous feedback');

    const history = await db.pipeline_status_history.findMany({
      where: { requirement_teacher_id: row.id },
      orderBy: { created_at: 'desc' },
    });
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      previous_status: 'rejected',
      new_status: 'selected',
      changed_by: adminUserId,
    });
    expect(history[0]?.created_at).toBeInstanceOf(Date);
    expect(resynced.body.data.status_history).toEqual([
      {
        previous_status: 'rejected',
        new_status: 'selected',
        changed_by: adminUserId,
        created_at: history[0]?.created_at.toISOString(),
      },
    ]);

    await supertest(app)
      .post(`/v1/admin/pipeline/${row.id}/resync-status`)
      .set(auth(adminToken))
      .send({ status: 'selected' })
      .expect(200);
    expect(
      await db.pipeline_status_history.count({
        where: { requirement_teacher_id: row.id },
      }),
    ).toBe(1);

    const secondResync = await supertest(app)
      .post(`/v1/admin/pipeline/${row.id}/resync-status`)
      .set(auth(adminToken))
      .send({ status: 'expired' })
      .expect(200);
    const secondHistory = await db.pipeline_status_history.findMany({
      where: { requirement_teacher_id: row.id },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
    });
    expect(secondHistory).toHaveLength(2);
    expect(secondHistory.map((item) => item.new_status).sort()).toEqual(['expired', 'selected']);
    expect(secondHistory.every((item) => item.changed_by === adminUserId)).toBe(true);
    expect(secondResync.body.data.status_history).toHaveLength(2);
    expect(secondResync.body.data.status_history).toContainEqual(
      expect.objectContaining({
        previous_status: 'selected',
        new_status: 'expired',
        changed_by: adminUserId,
      }),
    );
    expect(
      await db.commissions.count({
        where: { requirement_id: requirement.id, teacher_id: teacher.id },
      }),
    ).toBe(0);
  });

  it('gates pipeline notifications by per-type channel settings', async () => {
    try {
      const updated = await supertest(app)
        .put('/v1/admin/notification-settings/teacher')
        .set(auth(adminToken))
        .send({
          items: [
            {
              template_key: 'teacher_selected',
              channels: [
                { channel: 'email', is_enabled: false },
                { channel: 'in_app', is_enabled: true },
                { channel: 'whatsapp', is_enabled: false },
              ],
            },
          ],
        })
        .expect(200);
      const teacherTypes = updated.body.data.types as Array<{
        template_key: string;
        channels: Array<{ channel: string; is_enabled: boolean }>;
      }>;
      expect(
        teacherTypes.find((item) => item.template_key === 'teacher_selected')?.channels,
      ).toMatchObject([
        { channel: 'email', is_enabled: false },
        { channel: 'in_app', is_enabled: true },
        { channel: 'whatsapp', is_enabled: false },
      ]);

      const requirement = await createRequirement(school.id);
      const teacher = await createTeacher();
      const selectedRow = await createPipelineRow({
        requirementId: requirement.id,
        teacherId: teacher.id,
        status: 'sent_to_school',
      });
      await supertest(app)
        .post(`/v1/school/pipeline/${selectedRow.id}/select`)
        .set(auth(school.accessToken))
        .expect(200);
      const selectedLogs = await db.notification_logs.findMany({
        where: { template_key: 'teacher_selected', entity_ref: selectedRow.id },
      });
      expect(selectedLogs.map((log) => log.channel)).toEqual(['in_app']);

      await supertest(app)
        .put('/v1/admin/notification-settings/admin')
        .set(auth(adminToken))
        .send({
          items: [
            {
              template_key: 'admin_interview_no_show',
              channels: [
                { channel: 'email', is_enabled: false },
                { channel: 'in_app', is_enabled: false },
                { channel: 'whatsapp', is_enabled: false },
              ],
            },
          ],
        })
        .expect(200);

      const noShowTeacher = await createTeacher();
      const noShowRow = await createPipelineRow({
        requirementId: requirement.id,
        teacherId: noShowTeacher.id,
        status: 'interview_scheduled',
        interviewStatus: 'scheduled',
      });
      await supertest(app)
        .post(`/v1/school/pipeline/${noShowRow.id}/interview-no-show`)
        .set(auth(school.accessToken))
        .expect(200);
      expect(
        await db.notification_logs.count({
          where: {
            template_key: 'admin_interview_no_show',
            entity_ref: { startsWith: `${noShowRow.id}:no_show:` },
          },
        }),
      ).toBe(0);
    } finally {
      await db.notification_channel_settings.updateMany({
        where: {
          OR: [
            { role: 'teacher', template_key: 'teacher_selected' },
            { role: 'admin', template_key: 'admin_interview_no_show' },
          ],
        },
        data: { is_enabled: true, updated_at: new Date() },
      });
    }
  });
});
