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
  overrides: { approvalStatus?: string; name?: string } = {},
): Promise<{ id: string; name: string }> {
  const user = await createUser('school');
  const name = overrides.name ?? `Request School ${counter}`;
  const school = await db.schools.create({
    data: {
      user_id: user.id,
      name,
      school_code: `RS${Date.now()}${counter}`,
      approval_status: overrides.approvalStatus ?? 'approved',
      profile_completed: true,
      is_active: true,
    },
  });
  createdSchoolIds.add(school.id);

  return { id: school.id, name };
}

async function createTeacher(
  overrides: {
    approvalStatus?: string;
    isDeleted?: boolean;
    withAgreement?: boolean;
    fullName?: string;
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
      hiring_type: 'Full time',
      number_of_teachers: 2,
      status: overrides.status ?? 'open',
      source_count: 0,
    },
  });
  createdRequirementIds.add(requirement.id);

  return { id: requirement.id, title };
}

function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe.runIf(config.DATABASE_URL !== undefined)('teacher requests', () => {
  let adminToken: string;
  let adminUserId: string;
  let school: { id: string; name: string };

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

  it('reuses rejected and expired rows with fresh codes and expiry, but never joined rows', async () => {
    const requirement = await createRequirement(school.id);
    const teacher = await createTeacher();
    const created = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(201);

    await supertest(app)
      .post(`/v1/teacher/requests/${created.body.data.id}/respond`)
      .set(auth(teacher.accessToken))
      .send({ response: 'no' })
      .expect(200);

    const resourcedFromRejected = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(200);
    expect(resourcedFromRejected.body.data.id).toBe(created.body.data.id);
    expect(resourcedFromRejected.body.data.short_code).not.toBe(created.body.data.short_code);
    expect(resourcedFromRejected.body.data.status).toBe('sent');

    const rejectedCleared = await db.requirement_teachers.findUniqueOrThrow({
      where: { id: created.body.data.id },
    });
    expect(rejectedCleared.response).toBeNull();
    expect(rejectedCleared.reason).toBeNull();
    expect(rejectedCleared.reason_source).toBeNull();
    expect(rejectedCleared.rejected_at).toBeNull();
    expect(rejectedCleared.responded_at).toBeNull();
    expect(rejectedCleared.expires_at).not.toBeNull();

    const resourcedRequirement = await db.requirements.findUniqueOrThrow({
      where: { id: requirement.id },
    });
    expect(resourcedRequirement.source_count).toBe(2);

    await db.requirement_teachers.update({
      where: { id: created.body.data.id },
      data: { status: 'expired', expires_at: new Date(Date.now() - 60_000) },
    });

    const fromExpired = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(200);
    expect(fromExpired.body.data.id).toBe(created.body.data.id);
    expect(fromExpired.body.data.short_code).not.toBe(resourcedFromRejected.body.data.short_code);
    expect(new Date(fromExpired.body.data.expires_at).getTime()).toBeGreaterThan(Date.now());

    await db.requirement_teachers.update({
      where: { id: created.body.data.id },
      data: { status: 'joined', joined_on: new Date() },
    });

    const joined = await supertest(app)
      .post('/v1/admin/requests')
      .set(auth(adminToken))
      .send({ requirement_id: requirement.id, teacher_id: teacher.id })
      .expect(409);
    expect(joined.body.error.code).toBe('ALREADY_REQUESTED');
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
});
