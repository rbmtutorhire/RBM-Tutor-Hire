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
let adminToken: string;
let teacherToken: string;
let counter = 0;
const createdUserIds = new Set<string>();
const createdIds = {
  board: new Set<string>(),
  school_type: new Set<string>(),
  state: new Set<string>(),
  district: new Set<string>(),
  class: new Set<string>(),
  subject: new Set<string>(),
  qualification: new Set<string>(),
};

function unique(prefix: string): string {
  counter += 1;
  return `${prefix} ${Date.now()} ${counter}`;
}

function uniqueEmail(prefix: string): string {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@example.com`;
}

function uniqueMobile(): string {
  counter += 1;
  return String(7_000_000_000 + (Date.now() % 1_000_000) * 1_000 + (counter % 1_000));
}

async function createUser(role: 'teacher' | 'admin'): Promise<{ email: string }> {
  const email = uniqueEmail(role);
  const user = await db.users.create({
    data: {
      email,
      mobile: uniqueMobile(),
      role,
      password_hash: await hashPassword(password),
      account_status: 'active',
      email_verified_at: new Date(),
      is_active: true,
      whatsapp_verified: true,
    },
  });
  createdUserIds.add(user.id);

  return { email };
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

function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe.runIf(config.DATABASE_URL !== undefined)('admin master data', () => {
  beforeAll(async () => {
    db = getDb();
    const admin = await createUser('admin');
    const teacher = await createUser('teacher');
    adminToken = await login(admin.email);
    teacherToken = await login(teacher.email);
  });

  afterAll(async () => {
    await db.class_subjects.deleteMany({
      where: {
        OR: [
          { class_id: { in: [...createdIds.class] } },
          { subject_id: { in: [...createdIds.subject] } },
        ],
      },
    });
    await db.classes.deleteMany({ where: { id: { in: [...createdIds.class] } } });
    await db.subjects.deleteMany({ where: { id: { in: [...createdIds.subject] } } });
    await db.qualifications.deleteMany({ where: { id: { in: [...createdIds.qualification] } } });
    await db.districts.deleteMany({ where: { id: { in: [...createdIds.district] } } });
    await db.states.deleteMany({ where: { id: { in: [...createdIds.state] } } });
    await db.school_types.deleteMany({ where: { id: { in: [...createdIds.school_type] } } });
    await db.boards.deleteMany({ where: { id: { in: [...createdIds.board] } } });
    await db.auth_rate_events.deleteMany({});
    for (const userId of createdUserIds) {
      await db.onboarding_events.deleteMany({ where: { user_id: userId } });
      await db.notification_logs.deleteMany({ where: { user_id: userId } });
      await db.otp_logs.deleteMany({ where: { user_id: userId } });
    }
    await db.users.deleteMany({ where: { id: { in: [...createdUserIds] } } });
    await closeDb();
  });

  it('lists all master data for admins and forbids teachers', async () => {
    const listed = await supertest(app).get('/v1/admin/master').set(auth(adminToken)).expect(200);

    expect(listed.body.data.boards.length).toBeGreaterThan(0);
    expect(listed.body.data.school_types.length).toBeGreaterThan(0);
    expect(listed.body.data.class_subjects.length).toBeGreaterThan(0);
    expect(listed.body.data).toHaveProperty('qualifications');

    const forbidden = await supertest(app)
      .get('/v1/admin/master')
      .set(auth(teacherToken))
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
  });

  it('creates, updates, deactivates and hides a master value', async () => {
    const boardName = unique('Test Board');
    const created = await supertest(app)
      .post('/v1/admin/master/board')
      .set(auth(adminToken))
      .send({ name: boardName, display_order: 7 })
      .expect(201);

    const boardId = created.body.data.id as string;
    createdIds.board.add(boardId);
    expect(created.body.data).toMatchObject({
      name: boardName,
      display_order: 7,
      is_active: true,
    });

    const updated = await supertest(app)
      .put(`/v1/admin/master/board/${boardId}`)
      .set(auth(adminToken))
      .send({ name: `${boardName} Renamed`, display_order: 8, is_active: false })
      .expect(200);

    expect(updated.body.data).toMatchObject({
      name: `${boardName} Renamed`,
      display_order: 8,
      is_active: false,
    });

    const publicBoards = await supertest(app)
      .get('/v1/master/boards')
      .set(auth(teacherToken))
      .expect(200);
    expect(publicBoards.body.data.items.some((item: { id: string }) => item.id === boardId)).toBe(
      false,
    );

    const duplicate = await supertest(app)
      .post('/v1/admin/master/board')
      .set(auth(adminToken))
      .send({ name: `${boardName} Renamed` })
      .expect(409);
    expect(duplicate.body.error.code).toBe('ALREADY_EXISTS');
  });

  it('creates district hierarchy, qualification, and class-subject mappings', async () => {
    const stateName = unique('Test State');
    const state = await supertest(app)
      .post('/v1/admin/master/state')
      .set(auth(adminToken))
      .send({ name: stateName })
      .expect(201);
    const stateId = state.body.data.id as string;
    createdIds.state.add(stateId);

    const district = await supertest(app)
      .post('/v1/admin/master/district')
      .set(auth(adminToken))
      .send({ name: unique('Test District'), state_id: stateId })
      .expect(201);
    createdIds.district.add(district.body.data.id as string);
    expect(district.body.data.state_id).toBe(stateId);

    const classRow = await supertest(app)
      .post('/v1/admin/master/class')
      .set(auth(adminToken))
      .send({ name: unique('Test Class') })
      .expect(201);
    const classId = classRow.body.data.id as string;
    createdIds.class.add(classId);

    const subjectRow = await supertest(app)
      .post('/v1/admin/master/subject')
      .set(auth(adminToken))
      .send({ name: unique('Test Subject') })
      .expect(201);
    const subjectId = subjectRow.body.data.id as string;
    createdIds.subject.add(subjectId);

    const qualification = await supertest(app)
      .post('/v1/admin/master/qualification')
      .set(auth(adminToken))
      .send({ name: unique('Test Qualification'), category: 'Test category' })
      .expect(201);
    createdIds.qualification.add(qualification.body.data.id as string);

    const mapping = await supertest(app)
      .post('/v1/admin/master/class-subjects')
      .set(auth(adminToken))
      .send({ class_id: classId, subject_id: subjectId })
      .expect(201);
    expect(mapping.body.data).toEqual({ class_id: classId, subject_id: subjectId });

    const listedMappings = await supertest(app)
      .get('/v1/admin/master/class-subjects')
      .query({ class_id: classId })
      .set(auth(adminToken))
      .expect(200);
    expect(listedMappings.body.data.items).toEqual([{ class_id: classId, subject_id: subjectId }]);
    expect(listedMappings.body.data).toMatchObject({
      page: 1,
      page_size: 50,
      total: 1,
      has_next: false,
      has_previous: false,
    });

    const groupedMappings = await supertest(app)
      .get('/v1/admin/master/class-subjects/grouped')
      .query({ class_id: classId })
      .set(auth(adminToken))
      .expect(200);
    expect(groupedMappings.body.data).toMatchObject({
      page: 1,
      page_size: 50,
      total: 1,
      has_next: false,
      has_previous: false,
    });
    expect(groupedMappings.body.data.classes).toHaveLength(1);
    expect(groupedMappings.body.data.classes[0]).toMatchObject({
      id: classId,
      is_active: true,
      display_order: 0,
    });
    expect(groupedMappings.body.data.classes[0].subjects).toEqual([
      expect.objectContaining({ id: subjectId, is_active: true, display_order: 0 }),
    ]);

    const duplicateMapping = await supertest(app)
      .post('/v1/admin/master/class-subjects')
      .set(auth(adminToken))
      .send({ class_id: classId, subject_id: subjectId })
      .expect(409);
    expect(duplicateMapping.body.error.code).toBe('CLASS_SUBJECT_EXISTS');

    await supertest(app)
      .delete(`/v1/admin/master/class-subjects/${classId}/${subjectId}`)
      .set(auth(adminToken))
      .expect(204);
  });

  it('filters and paginates a master list with stable facets', async () => {
    const state = await supertest(app)
      .post('/v1/admin/master/state')
      .set(auth(adminToken))
      .send({ name: unique('Filter State') })
      .expect(201);
    const stateId = state.body.data.id as string;
    createdIds.state.add(stateId);

    const prefix = unique('Filter District');
    const activeDistrict = await supertest(app)
      .post('/v1/admin/master/district')
      .set(auth(adminToken))
      .send({ name: `${prefix} A`, state_id: stateId })
      .expect(201);
    const activeDistrictId = activeDistrict.body.data.id as string;
    createdIds.district.add(activeDistrictId);

    const inactiveDistrict = await supertest(app)
      .post('/v1/admin/master/district')
      .set(auth(adminToken))
      .send({ name: `${prefix} B`, state_id: stateId, is_active: false })
      .expect(201);
    createdIds.district.add(inactiveDistrict.body.data.id as string);

    const firstPage = await supertest(app)
      .get('/v1/admin/master/district')
      .query({ state_id: stateId, q: prefix, status: 'all', page: 1, page_size: 1 })
      .set(auth(adminToken))
      .expect(200);

    expect(firstPage.body.data).toMatchObject({
      page: 1,
      page_size: 1,
      total: 2,
      has_next: true,
      has_previous: false,
    });
    expect(firstPage.body.data.items).toHaveLength(1);
    expect(
      firstPage.body.data.facets.states.some(
        (item: { id: string; is_active: boolean }) => item.id === stateId && item.is_active,
      ),
    ).toBe(true);

    const activeOnly = await supertest(app)
      .get('/v1/admin/master/district')
      .query({ state_id: stateId, q: prefix, status: 'active' })
      .set(auth(adminToken))
      .expect(200);
    expect(activeOnly.body.data.total).toBe(1);
    expect(activeOnly.body.data.items[0].id).toBe(activeDistrictId);

    const beyondLastPage = await supertest(app)
      .get('/v1/admin/master/district')
      .query({ state_id: stateId, q: prefix, page: 3, page_size: 1 })
      .set(auth(adminToken))
      .expect(200);
    expect(beyondLastPage.body.data.items).toEqual([]);
    expect(beyondLastPage.body.data).toMatchObject({
      total: 2,
      has_next: false,
      has_previous: true,
    });

    const badStatus = await supertest(app)
      .get('/v1/admin/master/district')
      .query({ status: 'bogus' })
      .set(auth(adminToken))
      .expect(400);
    expect(badStatus.body.error.code).toBe('VALIDATION_ERROR');
    expect(badStatus.body.error.fields).toContainEqual({
      field: 'status',
      issue: expect.any(String),
    });

    await supertest(app)
      .get('/v1/admin/master/district')
      .query({ state_id: 'not-a-uuid' })
      .set(auth(adminToken))
      .expect(400);

    await supertest(app)
      .get('/v1/admin/master/board')
      .query({ page: 0 })
      .set(auth(adminToken))
      .expect(400);

    await supertest(app)
      .get('/v1/admin/master/board')
      .query({ page_size: 101 })
      .set(auth(adminToken))
      .expect(400);

    await supertest(app).get('/v1/admin/master/district').set(auth(teacherToken)).expect(403);
  });

  it('filters qualifications by category and returns category facets', async () => {
    const category = unique('Filter Category');
    const qualification = await supertest(app)
      .post('/v1/admin/master/qualification')
      .set(auth(adminToken))
      .send({ name: unique('Filter Qualification'), category })
      .expect(201);
    createdIds.qualification.add(qualification.body.data.id as string);

    const listed = await supertest(app)
      .get('/v1/admin/master/qualification')
      .query({ category })
      .set(auth(adminToken))
      .expect(200);

    expect(listed.body.data.total).toBe(1);
    expect(listed.body.data.items[0]).toMatchObject({ category, is_active: true });
    expect(listed.body.data.facets.categories).toContain(category);

    await supertest(app)
      .get('/v1/admin/master/qualification')
      .query({ category: '' })
      .set(auth(adminToken))
      .expect(400);
  });

  it('paginates flat mappings and filters grouped mappings by subject', async () => {
    const classRow = await supertest(app)
      .post('/v1/admin/master/class')
      .set(auth(adminToken))
      .send({ name: unique('Grouped Class') })
      .expect(201);
    const classId = classRow.body.data.id as string;
    createdIds.class.add(classId);

    const firstSubject = await supertest(app)
      .post('/v1/admin/master/subject')
      .set(auth(adminToken))
      .send({ name: unique('Grouped Subject') })
      .expect(201);
    const firstSubjectId = firstSubject.body.data.id as string;
    createdIds.subject.add(firstSubjectId);

    const secondSubject = await supertest(app)
      .post('/v1/admin/master/subject')
      .set(auth(adminToken))
      .send({ name: unique('Grouped Subject') })
      .expect(201);
    const secondSubjectId = secondSubject.body.data.id as string;
    createdIds.subject.add(secondSubjectId);

    for (const subjectId of [firstSubjectId, secondSubjectId]) {
      await supertest(app)
        .post('/v1/admin/master/class-subjects')
        .set(auth(adminToken))
        .send({ class_id: classId, subject_id: subjectId })
        .expect(201);
    }

    const grouped = await supertest(app)
      .get('/v1/admin/master/class-subjects/grouped')
      .query({ class_id: classId, page_size: 1 })
      .set(auth(adminToken))
      .expect(200);
    expect(grouped.body.data.classes).toHaveLength(1);
    expect(grouped.body.data.classes[0].subjects).toHaveLength(2);
    expect(grouped.body.data).toMatchObject({ total: 1, has_next: false });

    const filteredGrouped = await supertest(app)
      .get('/v1/admin/master/class-subjects/grouped')
      .query({ subject_id: firstSubjectId })
      .set(auth(adminToken))
      .expect(200);
    expect(filteredGrouped.body.data.total).toBe(1);
    expect(filteredGrouped.body.data.classes).toHaveLength(1);
    expect(filteredGrouped.body.data.classes[0].subjects).toEqual([
      expect.objectContaining({ id: firstSubjectId }),
    ]);

    const flat = await supertest(app)
      .get('/v1/admin/master/class-subjects')
      .query({ subject_id: secondSubjectId, page_size: 1 })
      .set(auth(adminToken))
      .expect(200);
    expect(flat.body.data).toMatchObject({
      page: 1,
      page_size: 1,
      total: 1,
      has_next: false,
      has_previous: false,
    });

    await supertest(app)
      .get('/v1/admin/master/class-subjects')
      .query({ class_id: 'not-a-uuid' })
      .set(auth(adminToken))
      .expect(400);
  });
});
