import type { Prisma } from '../src/generated/prisma/client.js';
import pino from 'pino';
import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { hashPassword } from '../src/lib/auth.js';
import { closeDb, getDb, type Db } from '../src/lib/db.js';

const logger = pino({ level: 'silent' });
const app = createApp({ logger });
const origin = 'http://localhost:3000';
const password = 'correct horse battery staple';
const webOrigin = 'http://localhost:3001';

let db: Db;
let passwordHash = '';
let counter = 0;
const createdUserIds = new Set<string>();
const createdSchoolIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  counter += 1;
  return `notifications.${prefix}.${Date.now()}.${counter}@example.com`;
}

function uniqueMobile(): string {
  counter += 1;
  return `8${String((Date.now() + counter * 7919) % 1_000_000_000).padStart(9, '0')}`;
}

function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

async function createActor(role: 'teacher' | 'school' | 'admin'): Promise<{
  id: string;
  email: string;
  token: string;
}> {
  const email = uniqueEmail(role);
  const adminRole =
    role === 'admin'
      ? await db.admin_roles.findUniqueOrThrow({ where: { builtin_key: 'admin' } })
      : null;
  const user = await db.users.create({
    data: {
      email,
      mobile: uniqueMobile(),
      role,
      password_hash: passwordHash,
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

  const response = await supertest(app)
    .post('/v1/auth/login')
    .set('Origin', origin)
    .set('X-Forwarded-For', `198.51.100.${1 + Math.floor(Math.random() * 250)}`)
    .send({ email, password })
    .expect(200);

  return { id: user.id, email, token: response.body.data.access_token as string };
}

async function createLog(input: {
  userId: string;
  templateKey?: string | null;
  channel?: string;
  status?: string | null;
  payload?: Prisma.InputJsonObject | null;
  toAddress?: string;
  createdAt?: Date | null;
  sentAt?: Date | null;
  readAt?: Date | null;
}): Promise<{ id: string }> {
  const row = await db.notification_logs.create({
    data: {
      user_id: input.userId,
      channel: input.channel ?? 'in_app',
      template_key: input.templateKey === undefined ? 'teacher_new_request' : input.templateKey,
      to_address: input.toAddress ?? input.userId,
      payload: input.payload ?? {},
      status: input.status === undefined ? 'sent' : input.status,
      created_at: input.createdAt === undefined ? new Date() : input.createdAt,
      sent_at: input.sentAt ?? null,
      read_at: input.readAt ?? null,
    },
    select: { id: true },
  });

  return row;
}

const requestId = '22222222-2222-4222-8222-222222222222';
const otherRequestId = '33333333-3333-4333-8333-333333333333';
const requirementId = '44444444-4444-4444-8444-444444444444';
const candidateId = '55555555-5555-4555-8555-555555555555';
const schoolId = '66666666-6666-4666-8666-666666666666';

describe('notification history routes', () => {
  beforeAll(async () => {
    db = getDb();
    passwordHash = await hashPassword(password);
  });

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.notification_logs.deleteMany({ where: { user_id: userId } });
    }
    await db.schools.deleteMany({ where: { id: { in: [...createdSchoolIds] } } });
    await db.users.deleteMany({ where: { id: { in: [...createdUserIds] } } });
    await db.auth_rate_events.deleteMany({});
    await closeDb();
  });

  it('requires authentication', async () => {
    const response = await supertest(app)
      .get('/v1/notifications')
      .set('Origin', origin)
      .expect(401);

    expect(response.body.code).toBeUndefined();
    expect(response.body.error.code).toBe('AUTH_INVALID');

    const readAll = await supertest(app)
      .post('/v1/notifications/read-all')
      .set('Origin', origin)
      .expect(401);

    expect(readAll.body.error.code).toBe('AUTH_INVALID');
  });

  it('returns own eligible history rendered, ordered and paginated with a total unread count', async () => {
    const actor = await createActor('teacher');
    const other = await createActor('teacher');

    const rowA = await createLog({
      userId: actor.id,
      templateKey: 'teacher_new_request',
      status: 'sent',
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      sentAt: new Date('2026-01-01T00:00:00.000Z'),
      payload: {
        subject_name: 'Mathematics',
        class_name: '9',
        district_name: 'Delhi',
        salary: '30000',
        short_code: 'ABC123',
        expires_at: '2026-01-05T00:00:00.000Z',
        url: `https://app.example.com/teacher/requests/${requestId}`,
      },
    });
    const rowB = await createLog({
      userId: actor.id,
      templateKey: 'teacher_selected',
      status: 'delivered',
      createdAt: null,
      sentAt: new Date('2026-02-01T00:00:00.000Z'),
      payload: {
        subject_name: 'Physics',
        class_name: '10',
        url: `${webOrigin}/teacher/profile`,
      },
    });
    const rowC = await createLog({
      userId: actor.id,
      templateKey: 'teacher_selected',
      status: 'sent',
      createdAt: new Date('2026-01-15T00:00:00.000Z'),
      readAt: new Date('2026-01-20T00:00:00.000Z'),
      payload: {
        subject_name: 'Chemistry',
        class_name: '11',
        url: `${webOrigin}/teacher/invoices`,
      },
    });
    const rowD = await createLog({
      userId: actor.id,
      templateKey: 'teacher_selected',
      status: 'sent',
      createdAt: new Date('2025-12-31T00:00:00.000Z'),
      readAt: new Date('2026-01-02T00:00:00.000Z'),
      payload: {
        subject_name: 'Biology',
        class_name: '12',
        url: '/teacher/requests/relative-not-allowed',
      },
    });

    await createLog({
      userId: actor.id,
      channel: 'email',
      toAddress: actor.email,
      templateKey: 'teacher_new_request',
      createdAt: new Date('2026-03-01T00:00:00.000Z'),
      payload: { url: `${webOrigin}/teacher/requests/${requestId}` },
    });
    await createLog({
      userId: actor.id,
      templateKey: 'teacher_new_request',
      status: 'pending',
      createdAt: new Date('2026-03-02T00:00:00.000Z'),
    });
    await createLog({
      userId: actor.id,
      templateKey: 'teacher_new_request',
      status: 'failed',
      createdAt: new Date('2026-03-03T00:00:00.000Z'),
    });
    const otpRow = await createLog({
      userId: actor.id,
      templateKey: 'otp_verification',
      status: 'sent',
      createdAt: new Date('2026-03-04T00:00:00.000Z'),
      payload: { otp: '123456' },
    });
    const templateLessRow = await createLog({
      userId: actor.id,
      templateKey: null,
      status: 'sent',
      createdAt: new Date('2026-03-05T00:00:00.000Z'),
    });
    const otherRow = await createLog({
      userId: other.id,
      templateKey: 'teacher_new_request',
      status: 'sent',
      createdAt: new Date('2026-03-06T00:00:00.000Z'),
      payload: {
        subject_name: 'Other Teacher Subject',
        class_name: '1',
        district_name: 'Noida',
        salary: '1',
        short_code: 'XYZ999',
        expires_at: '2026-01-01T00:00:00.000Z',
        url: `${webOrigin}/teacher/requests/${otherRequestId}`,
      },
    });

    const response = await supertest(app)
      .get('/v1/notifications')
      .set('Origin', origin)
      .set(auth(actor.token))
      .expect(200);

    expect(response.body.success).toBe(true);
    const data = response.body.data;
    expect(data.items.map((item: { id: string }) => item.id)).toEqual([
      rowB.id,
      rowC.id,
      rowA.id,
      rowD.id,
    ]);
    expect(data.pagination).toEqual({ page: 1, limit: 50, total: 4, total_pages: 1 });
    expect(data.unread_count).toBe(2);

    const [itemB, itemC, itemA, itemD] = data.items;
    expect(itemB).toMatchObject({
      channel: 'in_app',
      template_key: 'teacher_selected',
      title: 'Application selected by school',
      deep_link: '/teacher/profile',
      status: 'delivered',
      sent_at: '2026-02-01T00:00:00.000Z',
      created_at: '2026-02-01T00:00:00.000Z',
      read_at: null,
    });
    expect(itemB.body).toContain('Physics');
    expect(itemC.deep_link).toBeNull();
    expect(itemC.read_at).toBe('2026-01-20T00:00:00.000Z');
    expect(itemD.deep_link).toBeNull();
    expect(itemA).toMatchObject({
      channel: 'in_app',
      template_key: 'teacher_new_request',
      title: 'New teaching request',
      deep_link: `/teacher/requests/${requestId}`,
      status: 'sent',
      read_at: null,
    });
    expect(itemA.body).toContain('Mathematics');
    expect(itemA.body).toContain('ABC123');
    expect(itemA.body).not.toContain('{{');

    const allIds = data.items.map((item: { id: string }) => item.id);
    expect(allIds).not.toContain(otpRow.id);
    expect(allIds).not.toContain(templateLessRow.id);
    expect(allIds).not.toContain(otherRow.id);

    for (const item of data.items) {
      expect(Object.keys(item).sort()).toEqual([
        'body',
        'channel',
        'created_at',
        'deep_link',
        'id',
        'read_at',
        'sent_at',
        'status',
        'template_key',
        'title',
      ]);
      expect(JSON.stringify(item)).not.toContain('payload');
      expect(JSON.stringify(item)).not.toContain('to_address');
      expect(JSON.stringify(item)).not.toContain('123456');
    }

    const pageTwo = await supertest(app)
      .get('/v1/notifications?page=2&limit=2')
      .set('Origin', origin)
      .set(auth(actor.token))
      .expect(200);

    expect(pageTwo.body.data.items.map((item: { id: string }) => item.id)).toEqual([
      rowA.id,
      rowD.id,
    ]);
    expect(pageTwo.body.data.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 4,
      total_pages: 2,
    });
    expect(pageTwo.body.data.unread_count).toBe(2);

    for (const query of ['page=0', 'limit=201', 'page=abc', 'limit=1.5']) {
      const invalid = await supertest(app)
        .get(`/v1/notifications?${query}`)
        .set('Origin', origin)
        .set(auth(actor.token))
        .expect(400);

      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('allowlists relative deep links by caller role', async () => {
    const teacher = await createActor('teacher');
    await createLog({
      userId: teacher.id,
      templateKey: 'school_candidate_sent',
      payload: {
        teacher_name: 'Mismatched Role',
        subject_name: 'Math',
        class_name: '9',
        url: `${webOrigin}/school/requirements/${requirementId}/candidates/${candidateId}`,
      },
    });
    await createLog({
      userId: teacher.id,
      templateKey: 'teacher_new_request',
      payload: {
        subject_name: 'Math',
        class_name: '9',
        district_name: 'Delhi',
        salary: '1',
        short_code: 'ABC123',
        expires_at: '2026-01-01T00:00:00.000Z',
        url: `javascript:alert('/teacher/requests/${requestId}')`,
      },
    });

    const teacherList = await supertest(app)
      .get('/v1/notifications')
      .set('Origin', origin)
      .set(auth(teacher.token))
      .expect(200);

    expect(teacherList.body.data.items).toHaveLength(2);
    expect(
      teacherList.body.data.items.every((item: { deep_link: null }) => item.deep_link === null),
    ).toBe(true);

    const school = await createActor('school');
    await createLog({
      userId: school.id,
      templateKey: 'school_candidate_sent',
      payload: {
        teacher_name: 'Teacher',
        subject_name: 'Math',
        class_name: '9',
        url: `${webOrigin}/school/requirements/${requirementId}/candidates/${candidateId}`,
      },
    });
    await createLog({
      userId: school.id,
      templateKey: 'school_verification_result',
      payload: {
        response: 'approved',
        reason: '',
        next_step: 'Publish now.',
        url: `${webOrigin}/school/profile`,
      },
    });
    await createLog({
      userId: school.id,
      templateKey: 'school_candidate_sent',
      payload: {
        teacher_name: 'Teacher',
        subject_name: 'Math',
        class_name: '9',
        url: `${webOrigin}/school/requirements/${requirementId}`,
      },
    });

    const schoolList = await supertest(app)
      .get('/v1/notifications')
      .set('Origin', origin)
      .set(auth(school.token))
      .expect(200);

    expect(
      schoolList.body.data.items.map((item: { deep_link: string | null }) => item.deep_link),
    ).toEqual([
      null,
      '/school/profile',
      `/school/requirements/${requirementId}/candidates/${candidateId}`,
    ]);

    const admin = await createActor('admin');
    for (const url of [
      `${webOrigin}/admin/requests`,
      `${webOrigin}/admin/requirements`,
      `${webOrigin}/admin/schools/${schoolId}`,
      `${webOrigin}/teacher/profile`,
    ]) {
      await createLog({
        userId: admin.id,
        templateKey: 'admin_new_requirement',
        payload: {
          subject_name: 'Math',
          class_name: '9',
          school_name: 'School',
          url,
        },
      });
    }

    const adminList = await supertest(app)
      .get('/v1/notifications')
      .set('Origin', origin)
      .set(auth(admin.token))
      .expect(200);

    expect(
      adminList.body.data.items.map((item: { deep_link: string | null }) => item.deep_link),
    ).toEqual([null, `/admin/schools/${schoolId}`, '/admin/requirements', '/admin/requests']);
  });

  it('marks one eligible notification read idempotently and hides ineligible rows behind 404', async () => {
    const actor = await createActor('teacher');
    const other = await createActor('teacher');
    const eligible = await createLog({
      userId: actor.id,
      templateKey: 'teacher_selected',
      status: 'sent',
      sentAt: new Date('2026-01-10T10:00:00.000Z'),
      payload: {
        subject_name: 'Math',
        class_name: '9',
        url: `${webOrigin}/teacher/requests/${requestId}`,
      },
    });
    const emailRow = await createLog({
      userId: actor.id,
      channel: 'email',
      toAddress: actor.email,
      templateKey: 'teacher_new_request',
    });
    const otpRow = await createLog({
      userId: actor.id,
      templateKey: 'otp_verification',
      payload: { otp: '654321' },
    });
    const pendingRow = await createLog({
      userId: actor.id,
      templateKey: 'teacher_new_request',
      status: 'pending',
    });
    const otherRow = await createLog({
      userId: other.id,
      templateKey: 'teacher_new_request',
    });

    const first = await supertest(app)
      .patch(`/v1/notifications/${eligible.id}/read`)
      .set('Origin', origin)
      .set(auth(actor.token))
      .expect(200);

    expect(first.body.data.id).toBe(eligible.id);
    expect(first.body.data.read_at).not.toBeNull();
    expect(first.body.data.status).toBe('sent');
    expect(first.body.data.sent_at).toBe('2026-01-10T10:00:00.000Z');
    expect(first.body.data.deep_link).toBe(`/teacher/requests/${requestId}`);

    const second = await supertest(app)
      .patch(`/v1/notifications/${eligible.id}/read`)
      .set('Origin', origin)
      .set(auth(actor.token))
      .expect(200);

    expect(second.body.data.read_at).toBe(first.body.data.read_at);

    const list = await supertest(app)
      .get('/v1/notifications')
      .set('Origin', origin)
      .set(auth(actor.token))
      .expect(200);

    expect(list.body.data.unread_count).toBe(0);
    expect(list.body.data.items).toHaveLength(1);

    for (const id of [
      otherRow.id,
      emailRow.id,
      otpRow.id,
      pendingRow.id,
      'not-a-uuid',
      '77777777-7777-4777-8777-777777777777',
    ]) {
      const response = await supertest(app)
        .patch(`/v1/notifications/${id}/read`)
        .set('Origin', origin)
        .set(auth(actor.token))
        .expect(404);

      expect(response.body.error.code).toBe('NOT_FOUND');
    }

    const [otherAfter, emailAfter, otpAfter, pendingAfter] = await Promise.all([
      db.notification_logs.findUniqueOrThrow({ where: { id: otherRow.id } }),
      db.notification_logs.findUniqueOrThrow({ where: { id: emailRow.id } }),
      db.notification_logs.findUniqueOrThrow({ where: { id: otpRow.id } }),
      db.notification_logs.findUniqueOrThrow({ where: { id: pendingRow.id } }),
    ]);
    expect(otherAfter.read_at).toBeNull();
    expect(emailAfter.read_at).toBeNull();
    expect(otpAfter.read_at).toBeNull();
    expect(pendingAfter.read_at).toBeNull();
  });

  it('marks all and only own eligible unread rows read', async () => {
    const actor = await createActor('teacher');
    const other = await createActor('teacher');
    const alreadyReadAt = new Date('2026-01-05T00:00:00.000Z');
    const unreadOne = await createLog({ userId: actor.id, templateKey: 'teacher_selected' });
    const unreadTwo = await createLog({ userId: actor.id, templateKey: 'teacher_selected' });
    const alreadyRead = await createLog({
      userId: actor.id,
      templateKey: 'teacher_selected',
      readAt: alreadyReadAt,
    });
    const emailRow = await createLog({
      userId: actor.id,
      channel: 'email',
      toAddress: actor.email,
      templateKey: 'teacher_new_request',
    });
    const otpRow = await createLog({
      userId: actor.id,
      templateKey: 'otp_verification',
      payload: { otp: '111111' },
    });
    const templateLessRow = await createLog({
      userId: actor.id,
      templateKey: null,
    });
    const otherRow = await createLog({ userId: other.id, templateKey: 'teacher_selected' });

    const first = await supertest(app)
      .post('/v1/notifications/read-all')
      .set('Origin', origin)
      .set(auth(actor.token))
      .send({})
      .expect(200);

    expect(first.body.data).toEqual({ updated_count: 2, unread_count: 0 });

    const refreshed = await Promise.all(
      [
        unreadOne.id,
        unreadTwo.id,
        alreadyRead.id,
        emailRow.id,
        otpRow.id,
        templateLessRow.id,
        otherRow.id,
      ].map((id) => db.notification_logs.findUniqueOrThrow({ where: { id } })),
    );
    expect(refreshed[0]?.read_at).not.toBeNull();
    expect(refreshed[1]?.read_at).not.toBeNull();
    expect(refreshed[2]?.read_at?.toISOString()).toBe(alreadyReadAt.toISOString());
    expect(refreshed[3]?.read_at).toBeNull();
    expect(refreshed[4]?.read_at).toBeNull();
    expect(refreshed[5]?.read_at).toBeNull();
    expect(refreshed[6]?.read_at).toBeNull();

    const second = await supertest(app)
      .post('/v1/notifications/read-all')
      .set('Origin', origin)
      .set(auth(actor.token))
      .expect(200);

    expect(second.body.data).toEqual({ updated_count: 0, unread_count: 0 });

    const list = await supertest(app)
      .get('/v1/notifications')
      .set('Origin', origin)
      .set(auth(actor.token))
      .expect(200);

    expect(list.body.data.unread_count).toBe(0);
    expect(list.body.data.items).toHaveLength(3);

    const otherList = await supertest(app)
      .get('/v1/notifications')
      .set('Origin', origin)
      .set(auth(other.token))
      .expect(200);

    expect(otherList.body.data.unread_count).toBe(1);
  });

  it('allows a blocked school to read and mark its own notifications', async () => {
    const schoolUser = await createActor('school');
    const school = await db.schools.create({
      data: {
        user_id: schoolUser.id,
        name: `Blocked School ${counter}`,
        school_code: `BS${Date.now()}${counter}`,
        approval_status: 'approved',
        is_active: false,
        blocked_at: new Date(),
        block_reason: 'Test block',
        profile_completed: true,
      },
      select: { id: true },
    });
    createdSchoolIds.add(school.id);

    await createLog({
      userId: schoolUser.id,
      templateKey: 'school_candidate_sent',
      payload: {
        teacher_name: 'Teacher',
        subject_name: 'Math',
        class_name: '9',
        url: `${webOrigin}/school/requirements/${requirementId}/candidates/${candidateId}`,
      },
    });

    const list = await supertest(app)
      .get('/v1/notifications')
      .set('Origin', origin)
      .set(auth(schoolUser.token))
      .expect(200);

    expect(list.body.data.unread_count).toBe(1);
    expect(list.body.data.items[0].deep_link).toBe(
      `/school/requirements/${requirementId}/candidates/${candidateId}`,
    );

    const read = await supertest(app)
      .patch(`/v1/notifications/${list.body.data.items[0].id}/read`)
      .set('Origin', origin)
      .set(auth(schoolUser.token))
      .expect(200);

    expect(read.body.data.read_at).not.toBeNull();

    const readAll = await supertest(app)
      .post('/v1/notifications/read-all')
      .set('Origin', origin)
      .set(auth(schoolUser.token))
      .expect(200);

    expect(readAll.body.data).toEqual({ updated_count: 0, unread_count: 0 });
  });
});
