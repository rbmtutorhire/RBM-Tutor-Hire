import pino from 'pino';
import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { hashPassword } from '../src/lib/auth.js';
import { closeDb, getDb, type Db } from '../src/lib/db.js';

const logger = pino({ level: 'silent' });
const app = createApp({ logger });
const origin = 'http://localhost:3000';
const password = 'correct horse battery staple';

let db: Db;
let admin: { userId: string; accessToken: string };
let counter = 0;
const createdUserIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@example.com`;
}

function uniqueMobile(): string {
  counter += 1;
  return String(8_000_000_000 + (Date.now() % 1_000_000) * 1_000 + (counter % 1_000));
}

function remember(userId: string): void {
  createdUserIds.add(userId);
}

async function createUser(
  role: 'teacher' | 'admin',
  overrides: { accountStatus?: string; mobile?: string } = {},
): Promise<{ id: string; email: string; mobile: string }> {
  const email = uniqueEmail(role);
  const mobile = overrides.mobile ?? uniqueMobile();
  const user = await db.users.create({
    data: {
      email,
      mobile,
      role,
      password_hash: await hashPassword(password),
      account_status: overrides.accountStatus ?? 'active',
      email_verified_at: new Date(),
      is_active: true,
      whatsapp_verified: true,
    },
  });
  remember(user.id);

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

async function createTeacher(
  overrides: {
    approvalStatus?: string;
    accountStatus?: string;
    fullName?: string;
    isDeleted?: boolean;
    mobile?: string;
    profileCompleted?: boolean;
  } = {},
): Promise<{ userId: string; teacherId: string; email: string; mobile: string; fullName: string }> {
  const user = await createUser('teacher', {
    accountStatus: overrides.accountStatus ?? 'active',
    mobile: overrides.mobile,
  });
  const fullName = overrides.fullName ?? `Teacher ${counter}`;
  const teacher = await db.teachers.create({
    data: {
      user_id: user.id,
      teacher_code: `T${Date.now()}${counter}`,
      full_name: fullName,
      approval_status: overrides.approvalStatus ?? 'pending',
      account_status: overrides.accountStatus ?? 'active',
      profile_completed: overrides.profileCompleted ?? true,
      is_deleted: overrides.isDeleted ?? false,
    },
  });

  return {
    userId: user.id,
    teacherId: teacher.id,
    email: user.email,
    mobile: user.mobile,
    fullName,
  };
}

describe.runIf(config.DATABASE_URL !== undefined)('admin teacher management', () => {
  beforeAll(async () => {
    db = getDb();
    const adminUser = await createUser('admin');
    admin = { userId: adminUser.id, accessToken: await login(adminUser.email) };
  });

  afterAll(async () => {
    await db.teachers.deleteMany({ where: { user_id: { in: [...createdUserIds] } } });
    for (const userId of createdUserIds) {
      await db.onboarding_events.deleteMany({ where: { user_id: userId } });
      await db.notification_logs.deleteMany({ where: { user_id: userId } });
      await db.otp_logs.deleteMany({ where: { user_id: userId } });
      await db.users.deleteMany({ where: { id: userId } });
    }

    await db.auth_rate_events.deleteMany({});
    await closeDb();
  });

  it('requires admin access', async () => {
    const teacher = await createTeacher();
    const token = await login(teacher.email);

    const response = await supertest(app)
      .get('/v1/admin/teachers')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('lists teachers with filters and excludes deleted profiles', async () => {
    const mobile = uniqueMobile();
    const active = await createTeacher({
      approvalStatus: 'approved',
      mobile,
      fullName: 'Alpha List',
    });
    const deleted = await createTeacher({
      isDeleted: true,
      mobile: uniqueMobile(),
      fullName: 'Deleted List',
    });

    const response = await supertest(app)
      .get('/v1/admin/teachers')
      .query({ mobile, approved: 'true' })
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    const ids = response.body.data.items.map((item: { teacher_id: string }) => item.teacher_id);

    expect(ids).toContain(active.teacherId);
    expect(ids).not.toContain(deleted.teacherId);
    expect(response.body.data.pagination).toMatchObject({ page: 1, limit: 50 });
  });

  it('filters teachers by the exact class and subject pair', async () => {
    const exactMapping = await db.class_subjects.findFirstOrThrow({
      select: { class_id: true, subject_id: true },
    });
    const sameClassOtherSubject = await db.class_subjects.findFirstOrThrow({
      where: {
        class_id: exactMapping.class_id,
        subject_id: { not: exactMapping.subject_id },
      },
      select: { class_id: true, subject_id: true },
    });
    const sameSubjectOtherClass = await db.class_subjects.findFirstOrThrow({
      where: {
        subject_id: exactMapping.subject_id,
        class_id: { not: exactMapping.class_id },
      },
      select: { class_id: true, subject_id: true },
    });

    const exact = await createTeacher({ approvalStatus: 'approved', fullName: 'Exact Pair' });
    const independent = await createTeacher({
      approvalStatus: 'approved',
      fullName: 'Independent Pair',
    });

    await db.teacher_class_subjects.createMany({
      data: [
        {
          teacher_id: exact.teacherId,
          class_id: exactMapping.class_id,
          subject_id: exactMapping.subject_id,
        },
        {
          teacher_id: independent.teacherId,
          class_id: sameClassOtherSubject.class_id,
          subject_id: sameClassOtherSubject.subject_id,
        },
        {
          teacher_id: independent.teacherId,
          class_id: sameSubjectOtherClass.class_id,
          subject_id: sameSubjectOtherClass.subject_id,
        },
      ],
    });

    const response = await supertest(app)
      .get('/v1/admin/teachers')
      .query({
        class_id: exactMapping.class_id,
        subject_id: exactMapping.subject_id,
        name: 'Pair',
        limit: 200,
      })
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    const ids = response.body.data.items.map((item: { teacher_id: string }) => item.teacher_id);

    expect(ids).toContain(exact.teacherId);
    expect(ids).not.toContain(independent.teacherId);
  });

  it('filters the pending queue and returns contact fields', async () => {
    const pending = await createTeacher({ approvalStatus: 'pending', fullName: 'Pending Queue' });
    const approved = await createTeacher({
      approvalStatus: 'approved',
      fullName: 'Approved Queue',
    });

    const response = await supertest(app)
      .get('/v1/admin/teachers')
      .query({ approval_status: 'pending', sort: 'submitted_for_review_at:asc' })
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    const items = response.body.data.items as {
      teacher_id: string;
      contact: { email: string; mobile: string | null };
    }[];
    const ids = items.map((item) => item.teacher_id);

    expect(ids).toContain(pending.teacherId);
    expect(ids).not.toContain(approved.teacherId);

    const row = items.find((item) => item.teacher_id === pending.teacherId);
    expect(row?.contact).toEqual({ email: pending.email, mobile: pending.mobile });
  });

  it('returns detail with documents, strikes and verification history', async () => {
    const teacher = await createTeacher();
    await db.teacher_documents.create({
      data: {
        teacher_id: teacher.teacherId,
        document_type: 'resume',
        file_url: `teachers/${teacher.teacherId}/resume/${crypto.randomUUID()}`,
      },
    });
    await db.teacher_strikes.create({
      data: {
        teacher_id: teacher.teacherId,
        strike_type: 'no_show',
        reason: 'Missed a confirmed interview.',
        added_by: admin.userId,
      },
    });
    await db.teacher_verification_history.create({
      data: {
        teacher_id: teacher.teacherId,
        admin_id: admin.userId,
        previous_status: 'draft',
        new_status: 'pending',
        remarks: 'Submitted.',
      },
    });

    const response = await supertest(app)
      .get(`/v1/admin/teachers/${teacher.teacherId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    expect(response.body.data.teacher.teacher_id).toBe(teacher.teacherId);
    expect(response.body.data.teacher.contact).toEqual({
      email: teacher.email,
      mobile: teacher.mobile,
    });
    expect(response.body.data.user).toMatchObject({
      email: teacher.email,
      mobile: teacher.mobile,
      whatsapp_verified: true,
      account_status: 'active',
    });
    expect(response.body.data.documents).toHaveLength(1);
    expect(response.body.data.documents[0]).toMatchObject({
      document_type: 'resume',
      verification_status: 'pending',
      is_current: true,
    });
    expect(response.body.data.strikes).toHaveLength(1);
    expect(response.body.data.verification_history).toHaveLength(1);
  });

  it('approves a pending teacher idempotently', async () => {
    const teacher = await createTeacher();

    const first = await supertest(app)
      .post(`/v1/admin/teachers/${teacher.teacherId}/approve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    expect(first.body.data).toMatchObject({
      teacher_id: teacher.teacherId,
      approval_status: 'approved',
      account_status: 'active',
    });

    const stored = await db.teachers.findUniqueOrThrow({ where: { id: teacher.teacherId } });
    expect(stored.approved_by).toBe(admin.userId);
    expect(stored.approved_at).not.toBeNull();

    const historyCount = await db.teacher_verification_history.count({
      where: { teacher_id: teacher.teacherId },
    });
    expect(historyCount).toBe(1);

    await supertest(app)
      .post(`/v1/admin/teachers/${teacher.teacherId}/approve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    expect(
      await db.teacher_verification_history.count({ where: { teacher_id: teacher.teacherId } }),
    ).toBe(1);
  });

  it('rejects a pending teacher with a reason', async () => {
    const teacher = await createTeacher();

    const response = await supertest(app)
      .post(`/v1/admin/teachers/${teacher.teacherId}/reject`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ reason: 'Resume is unreadable.' })
      .expect(200);

    expect(response.body.data.approval_status).toBe('rejected');
    expect(response.body.data.account_status).toBe('inactive');

    const history = await db.teacher_verification_history.findFirstOrThrow({
      where: { teacher_id: teacher.teacherId },
    });
    expect(history.remarks).toBe('Resume is unreadable.');
  });

  it('bulk approves idempotently and reports per-item failures', async () => {
    const pending = await createTeacher();
    const alreadyApproved = await createTeacher({ approvalStatus: 'approved' });

    const approve = await supertest(app)
      .post('/v1/admin/teachers/bulk')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        action: 'approve',
        teacher_ids: [pending.teacherId, alreadyApproved.teacherId],
      })
      .expect(200);

    expect(approve.body.data.results).toEqual([
      { teacher_id: pending.teacherId, status: 'approved' },
      { teacher_id: alreadyApproved.teacherId, status: 'approved' },
    ]);
    expect(
      await db.teacher_verification_history.count({ where: { teacher_id: pending.teacherId } }),
    ).toBe(1);

    const pendingReject = await createTeacher();
    const rejectedExisting = await createTeacher({ approvalStatus: 'rejected' });
    const reject = await supertest(app)
      .post('/v1/admin/teachers/bulk')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        action: 'reject',
        teacher_ids: [pendingReject.teacherId, rejectedExisting.teacherId],
        reason: 'Documents are unclear.',
      })
      .expect(200);

    expect(reject.body.data.results).toEqual([
      {
        teacher_id: pendingReject.teacherId,
        status: 'rejected',
      },
      {
        teacher_id: rejectedExisting.teacherId,
        status: 'failed',
        error_code: 'ALREADY_EXISTS',
      },
    ]);

    const notifications = await db.notification_logs.findMany({
      where: { user_id: pending.userId, template_key: 'teacher_approved' },
      orderBy: { channel: 'asc' },
    });
    expect(notifications.map((row) => row.channel)).toEqual(['email', 'in_app']);
  });

  it('returns aggregate onboarding funnel counts without PII', async () => {
    const teacher = await createTeacher();
    const now = new Date();

    await db.onboarding_events.createMany({
      data: [
        {
          user_id: teacher.userId,
          role: 'teacher',
          teacher_id: teacher.teacherId,
          event_name: 'onboarding_started',
          step: 'personal_details',
          created_at: now,
        },
        {
          user_id: teacher.userId,
          role: 'teacher',
          teacher_id: teacher.teacherId,
          event_name: 'step_viewed',
          step: 'documents',
          created_at: now,
        },
        {
          user_id: teacher.userId,
          role: 'teacher',
          teacher_id: teacher.teacherId,
          event_name: 'document_uploaded',
          step: 'documents',
          created_at: now,
        },
      ],
    });

    const response = await supertest(app)
      .get('/v1/admin/onboarding/funnel')
      .query({
        from: new Date(now.getTime() - 60_000).toISOString(),
        to: new Date(now.getTime() + 60_000).toISOString(),
      })
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(200);

    expect(response.body.data.totals.started).toBeGreaterThanOrEqual(1);
    expect(response.body.data.totals).toEqual(
      expect.objectContaining({
        submitted: expect.any(Number),
        approved: expect.any(Number),
        rejected: expect.any(Number),
        resubmitted: expect.any(Number),
      }),
    );

    const documents = response.body.data.steps.find(
      (step: { step: string }) => step.step === 'documents',
    );
    expect(documents).toMatchObject({
      started: 1,
      completed: 1,
      dropped: 0,
      conversion_rate: 1,
    });
    expect(JSON.stringify(response.body.data)).not.toContain(teacher.email);
  });

  it('refuses approval for a teacher who is not pending', async () => {
    const teacher = await createTeacher({ approvalStatus: 'draft' });

    const response = await supertest(app)
      .post(`/v1/admin/teachers/${teacher.teacherId}/approve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .expect(409);

    expect(response.body.error.code).toBe('ALREADY_EXISTS');
  });

  it('records strikes and auto-bans at three', async () => {
    const teacher = await createTeacher();
    const session = await db.auth_sessions.create({
      data: {
        user_id: teacher.userId,
        family_id: crypto.randomUUID(),
        refresh_token_hash: `hash-${crypto.randomUUID()}`,
        expires_at: new Date(Date.now() + 86_400_000),
      },
    });

    for (let index = 0; index < 3; index += 1) {
      const response = await supertest(app)
        .post(`/v1/admin/teachers/${teacher.teacherId}/strike`)
        .set('Authorization', `Bearer ${admin.accessToken}`)
        .send({ reason: 'Policy violation.', strike_type: 'fake_documents' })
        .expect(200);

      expect(response.body.data.strike_count).toBe(index + 1);
      expect(response.body.data.auto_banned).toBe(index === 2);
    }

    const stored = await db.teachers.findUniqueOrThrow({ where: { id: teacher.teacherId } });
    expect(stored.strike_count).toBe(3);
    expect(stored.is_banned).toBe(true);
    expect(stored.account_status).toBe('suspended');

    const user = await db.users.findUniqueOrThrow({ where: { id: teacher.userId } });
    expect(user.account_status).toBe('suspended');

    const revoked = await db.auth_sessions.findUniqueOrThrow({ where: { id: session.id } });
    expect(revoked.revoked_at).not.toBeNull();
  });

  it('corrects a profile and writes verification history', async () => {
    const teacher = await createTeacher({ fullName: 'Old Name' });

    const response = await supertest(app)
      .patch(`/v1/admin/teachers/${teacher.teacherId}`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ full_name: 'Corrected Name' })
      .expect(200);

    expect(response.body.data.full_name).toBe('Corrected Name');

    const history = await db.teacher_verification_history.findFirstOrThrow({
      where: { teacher_id: teacher.teacherId },
    });
    expect(history.remarks).toBe('Manual profile correction.');
  });
});
