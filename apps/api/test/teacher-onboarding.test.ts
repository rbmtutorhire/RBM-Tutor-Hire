import { randomUUID } from 'node:crypto';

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

async function createTeacher(
  overrides: { currentStep?: number } = {},
): Promise<{ userId: string; teacherId: string; email: string }> {
  const email = uniqueEmail('onboarding');
  const user = await db.users.create({
    data: {
      email,
      mobile: uniqueMobile(),
      role: 'teacher',
      password_hash: await hashPassword(password),
      account_status: 'active',
      email_verified_at: new Date(),
      is_active: true,
      whatsapp_verified: true,
    },
  });
  createdUserIds.add(user.id);

  const teacher = await db.teachers.create({
    data: {
      user_id: user.id,
      teacher_code: `T${Date.now()}${counter}`,
      full_name: `Onboarding ${counter}`,
      approval_status: 'draft',
      account_status: 'active',
      profile_completed: false,
      current_step: overrides.currentStep ?? 1,
      is_deleted: false,
    },
  });

  return { userId: user.id, teacherId: teacher.id, email };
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

describe.runIf(config.DATABASE_URL !== undefined)('teacher onboarding', () => {
  beforeAll(async () => {
    db = getDb();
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

  it('lists only the current document of each type without exposing the storage key', async () => {
    const teacher = await createTeacher();
    const token = await login(teacher.email);

    await db.teacher_documents.create({
      data: {
        teacher_id: teacher.teacherId,
        document_type: 'photo',
        file_url: 'teachers/old/photo/legacy',
        original_filename: 'old.jpg',
        mime_type: 'image/jpeg',
        size_bytes: BigInt(10),
        verification_status: 'pending',
        is_current: false,
        uploaded_at: new Date('2026-01-01T00:00:00.000Z'),
      },
    });
    const current = await db.teacher_documents.create({
      data: {
        teacher_id: teacher.teacherId,
        document_type: 'photo',
        file_url: 'teachers/new/photo/current',
        original_filename: 'current.jpg',
        mime_type: 'image/jpeg',
        size_bytes: BigInt(20),
        verification_status: 'pending',
        is_current: true,
        uploaded_at: new Date('2026-01-02T00:00:00.000Z'),
      },
    });

    const response = await supertest(app)
      .get('/v1/me/teacher/documents')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.data.items).toHaveLength(1);
    expect(response.body.data.items[0].id).toBe(current.id);
    expect(response.body.data.items[0].original_filename).toBe('current.jpg');
    expect(response.body.data.items[0]).not.toHaveProperty('storage_key');
  });

  it('records an allowlisted onboarding event and rejects unknown properties', async () => {
    const teacher = await createTeacher();
    const token = await login(teacher.email);

    await supertest(app)
      .post('/v1/me/onboarding/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ event_name: 'step_viewed', step: 'personal_details' })
      .expect(204);

    const event = await db.onboarding_events.findFirst({
      where: { user_id: teacher.userId },
      orderBy: { created_at: 'desc' },
    });

    expect(event?.event_name).toBe('step_viewed');
    expect(event?.step).toBe('personal_details');
    expect(event?.role).toBe('teacher');

    await supertest(app)
      .post('/v1/me/onboarding/events')
      .set('Authorization', `Bearer ${token}`)
      .send({ event_name: 'step_viewed', step: 'personal_details', properties: { email: 'x@y.z' } })
      .expect(400);
  });

  it('advances current_step as sections are saved', async () => {
    const mapping = await db.class_subjects.findFirst({
      select: { class_id: true, subject_id: true },
    });
    const qualification = await db.qualifications.findFirst({ select: { id: true } });
    const district = await db.districts.findFirst({ select: { id: true } });

    expect(mapping).not.toBeNull();
    expect(qualification).not.toBeNull();
    expect(district).not.toBeNull();

    const teacher = await createTeacher();
    const token = await login(teacher.email);

    const base = await supertest(app)
      .put('/v1/me/teacher/base')
      .set('Authorization', `Bearer ${token}`)
      .send({ full_name: 'Updated Name' })
      .expect(200);
    expect(base.body.data.current_step).toBe(2);

    const domain = await supertest(app)
      .put('/v1/me/teacher/domain')
      .set('Authorization', `Bearer ${token}`)
      .send({
        class_subjects: [{ class_id: mapping!.class_id, subject_id: mapping!.subject_id }],
        qualifications: [
          {
            qualification_id: qualification!.id,
            passing_year: 2020,
            percentage: 70,
          },
        ],
      })
      .expect(200);
    expect(domain.body.data.current_step).toBe(4);

    const locations = await supertest(app)
      .put('/v1/me/teacher/locations')
      .set('Authorization', `Bearer ${token}`)
      .send({ district_ids: [district!.id] })
      .expect(200);
    expect(locations.body.data.current_step).toBe(5);

    const saved = await db.onboarding_events.findMany({
      where: { user_id: teacher.userId, event_name: 'step_saved' },
      select: { step: true },
    });
    expect(new Set(saved.map((event) => event.step))).toEqual(
      new Set(['personal_details', 'subjects_classes', 'qualifications', 'locations']),
    );
  });

  it('stores exact class-subject pairs and rejects a disallowed pair', async () => {
    const mapping = await db.class_subjects.findFirst({
      select: { class_id: true, subject_id: true },
    });

    expect(mapping).not.toBeNull();

    const teacher = await createTeacher();
    const token = await login(teacher.email);

    const saved = await supertest(app)
      .put('/v1/me/teacher/domain')
      .set('Authorization', `Bearer ${token}`)
      .send({
        class_subjects: [
          { class_id: mapping!.class_id, subject_id: mapping!.subject_id },
          { class_id: mapping!.class_id, subject_id: mapping!.subject_id },
        ],
      })
      .expect(200);

    expect(saved.body.data.class_subjects).toEqual([
      { class_id: mapping!.class_id, subject_id: mapping!.subject_id },
    ]);
    expect(saved.body.data.subjects.map((item: { id: string }) => item.id)).toEqual([
      mapping!.subject_id,
    ]);
    expect(saved.body.data.classes.map((item: { id: string }) => item.id)).toEqual([
      mapping!.class_id,
    ]);

    const storedPairs = await db.teacher_class_subjects.findMany({
      where: { teacher_id: teacher.teacherId },
      select: { class_id: true, subject_id: true },
    });
    expect(storedPairs).toEqual([{ class_id: mapping!.class_id, subject_id: mapping!.subject_id }]);

    await supertest(app)
      .put('/v1/me/teacher/domain')
      .set('Authorization', `Bearer ${token}`)
      .send({
        class_subjects: [{ class_id: mapping!.class_id, subject_id: randomUUID() }],
      })
      .expect(400);

    const afterFailure = await db.teacher_class_subjects.findMany({
      where: { teacher_id: teacher.teacherId },
      select: { class_id: true, subject_id: true },
    });
    expect(afterFailure).toEqual(storedPairs);
  });

  it('lists class-subject mappings as reference data for an authenticated teacher', async () => {
    const mapping = await db.class_subjects.findFirst({
      select: { class_id: true, subject_id: true },
    });

    expect(mapping).not.toBeNull();

    const teacher = await createTeacher();
    const token = await login(teacher.email);

    const response = await supertest(app)
      .get('/v1/master/class-subjects')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.data.items).toContainEqual(mapping);
    expect(response.body.data.items[0]).not.toHaveProperty('classes');
    expect(response.body.data.items[0]).not.toHaveProperty('subjects');
  });
});
