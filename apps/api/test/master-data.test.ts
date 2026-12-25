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
const createdRequirementIds = new Set<string>();
const createdIds = {
  board: new Set<string>(),
  school_type: new Set<string>(),
  hiring_type: new Set<string>(),
  experience_level: new Set<string>(),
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
  const adminRole =
    role === 'admin'
      ? await db.admin_roles.findUniqueOrThrow({ where: { builtin_key: 'admin' } })
      : null;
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
      ...(adminRole === null
        ? {}
        : { admin_role_id: adminRole.id, member_status: 'active' }),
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
    await db.requirements.deleteMany({ where: { id: { in: [...createdRequirementIds] } } });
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
    await db.hiring_types.deleteMany({ where: { id: { in: [...createdIds.hiring_type] } } });
    await db.experience_levels.deleteMany({
      where: { id: { in: [...createdIds.experience_level] } },
    });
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
    expect(listed.body.data.hiring_types.length).toBeGreaterThan(0);
    expect(listed.body.data.experience_levels.length).toBeGreaterThan(0);

    const forbidden = await supertest(app)
      .get('/v1/admin/master')
      .set(auth(teacherToken))
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
  });

  it('seeds yearly experience bands and keeps legacy options inactive', async () => {
    const expected = [
      ['Fresher (less than 1 year)', 0],
      ['1–2 years', 12],
      ['2–3 years', 24],
      ['3–4 years', 36],
      ['4–5 years', 48],
      ['5+ years', 60],
    ] as const;
    const page = await supertest(app)
      .get('/v1/admin/master/experience_level')
      .query({ status: 'active', page_size: 100 })
      .set(auth(adminToken))
      .expect(200);

    expect(page.body.data.items).toEqual(
      expect.arrayContaining(
        expected.map(([name, minMonths]) =>
          expect.objectContaining({ name, min_months: minMonths, is_active: true }),
        ),
      ),
    );

    const publicLevels = await supertest(app)
      .get('/v1/master/experience-levels')
      .set(auth(teacherToken))
      .expect(200);
    const publicNames = publicLevels.body.data.items.map((item: { name: string }) => item.name);

    for (const [name] of expected) {
      expect(publicNames).toContain(name);
    }

    const legacy = await supertest(app)
      .get('/v1/admin/master/experience_level')
      .query({ status: 'inactive', q: '2–5 years' })
      .set(auth(adminToken))
      .expect(200);
    expect(legacy.body.data.items).toEqual([
      expect.objectContaining({ name: '2–5 years', min_months: null, is_active: false }),
    ]);

    const missingStartOnReactivate = await supertest(app)
      .put(`/v1/admin/master/experience_level/${legacy.body.data.items[0].id}`)
      .set(auth(adminToken))
      .send({ is_active: true })
      .expect(400);
    expect(missingStartOnReactivate.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      fields: [expect.objectContaining({ field: 'min_months' })],
    });
  });

  it('manages hiring types and experience levels and keeps requirement values in sync', async () => {
    const hiringName = unique('Test Hiring');
    const hiring = await supertest(app)
      .post('/v1/admin/master/hiring_type')
      .set(auth(adminToken))
      .send({ name: hiringName, display_order: 60 })
      .expect(201);
    const hiringId = hiring.body.data.id as string;
    createdIds.hiring_type.add(hiringId);

    const experienceName = unique('Test Experience');
    const experience = await supertest(app)
      .post('/v1/admin/master/experience_level')
      .set(auth(adminToken))
      .send({ name: experienceName, display_order: 60, min_months: 720 })
      .expect(201);
    const experienceId = experience.body.data.id as string;
    createdIds.experience_level.add(experienceId);

    const missingStart = await supertest(app)
      .post('/v1/admin/master/experience_level')
      .set(auth(adminToken))
      .send({ name: unique('Missing Start'), display_order: 70 })
      .expect(400);
    expect(missingStart.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      fields: [expect.objectContaining({ field: 'min_months' })],
    });

    const duplicateStart = await supertest(app)
      .post('/v1/admin/master/experience_level')
      .set(auth(adminToken))
      .send({ name: unique('Duplicate Start'), display_order: 70, min_months: 720 })
      .expect(400);
    expect(duplicateStart.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      fields: [expect.objectContaining({ field: 'min_months' })],
    });

    const duplicateUpdate = await supertest(app)
      .put(`/v1/admin/master/experience_level/${experienceId}`)
      .set(auth(adminToken))
      .send({ min_months: 0 })
      .expect(400);
    expect(duplicateUpdate.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      fields: [expect.objectContaining({ field: 'min_months' })],
    });

    const publicHiring = await supertest(app)
      .get('/v1/master/hiring-types')
      .set(auth(teacherToken))
      .expect(200);
    expect(publicHiring.body.data.items).toContainEqual({ id: hiringId, name: hiringName });

    const publicExperience = await supertest(app)
      .get('/v1/master/experience-levels')
      .set(auth(teacherToken))
      .expect(200);
    expect(publicExperience.body.data.items).toContainEqual({
      id: experienceId,
      name: experienceName,
    });

    const requirement = await db.requirements.create({
      data: {
        title: 'Master rename sync',
        hiring_type: hiringName,
        experience_required: experienceName,
      },
    });
    createdRequirementIds.add(requirement.id);

    const renamedHiring = `${hiringName} Renamed`;
    await supertest(app)
      .put(`/v1/admin/master/hiring_type/${hiringId}`)
      .set(auth(adminToken))
      .send({ name: renamedHiring, is_active: false })
      .expect(200);

    const renamedExperience = `${experienceName} Renamed`;
    await supertest(app)
      .put(`/v1/admin/master/experience_level/${experienceId}`)
      .set(auth(adminToken))
      .send({ name: renamedExperience, is_active: false })
      .expect(200);

    const stored = await db.requirements.findUniqueOrThrow({
      where: { id: requirement.id },
      select: { hiring_type: true, experience_required: true },
    });
    expect(stored).toEqual({
      hiring_type: renamedHiring,
      experience_required: renamedExperience,
    });

    const hiddenHiring = await supertest(app)
      .get('/v1/master/hiring-types')
      .set(auth(teacherToken))
      .expect(200);
    expect(hiddenHiring.body.data.items.some((item: { id: string }) => item.id === hiringId)).toBe(
      false,
    );

    const hiddenExperience = await supertest(app)
      .get('/v1/master/experience-levels')
      .set(auth(teacherToken))
      .expect(200);
    expect(
      hiddenExperience.body.data.items.some((item: { id: string }) => item.id === experienceId),
    ).toBe(false);

    const adminPage = await supertest(app)
      .get('/v1/admin/master/hiring_type')
      .query({ status: 'inactive', q: renamedHiring })
      .set(auth(adminToken))
      .expect(200);
    expect(adminPage.body.data.items).toEqual([
      expect.objectContaining({ id: hiringId, name: renamedHiring, is_active: false }),
    ]);

    const adminExperiencePage = await supertest(app)
      .get('/v1/admin/master/experience_level')
      .query({ status: 'inactive', q: renamedExperience })
      .set(auth(adminToken))
      .expect(200);
    expect(adminExperiencePage.body.data.items).toEqual([
      expect.objectContaining({
        id: experienceId,
        name: renamedExperience,
        min_months: 720,
        is_active: false,
      }),
    ]);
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
    const districtId = district.body.data.id as string;
    createdIds.district.add(districtId);
    expect(district.body.data.state_id).toBe(stateId);
    expect(district.body.data.is_launched).toBe(false);

    const launched = await supertest(app)
      .put(`/v1/admin/master/district/${districtId}`)
      .set(auth(adminToken))
      .send({ is_launched: true })
      .expect(200);
    expect(launched.body.data.is_launched).toBe(true);

    const unlaunched = await supertest(app)
      .put(`/v1/admin/master/district/${districtId}`)
      .set(auth(adminToken))
      .send({ is_launched: false })
      .expect(200);
    expect(unlaunched.body.data.is_launched).toBe(false);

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

  it('filters public districts to active launched districts when requested', async () => {
    const state = await supertest(app)
      .post('/v1/admin/master/state')
      .set(auth(adminToken))
      .send({ name: unique('Launch State') })
      .expect(201);
    const stateId = state.body.data.id as string;
    createdIds.state.add(stateId);

    const launched = await supertest(app)
      .post('/v1/admin/master/district')
      .set(auth(adminToken))
      .send({ name: unique('Launched District'), state_id: stateId, is_launched: true })
      .expect(201);
    const launchedId = launched.body.data.id as string;
    createdIds.district.add(launchedId);

    const unlaunched = await supertest(app)
      .post('/v1/admin/master/district')
      .set(auth(adminToken))
      .send({ name: unique('Unlaunched District'), state_id: stateId })
      .expect(201);
    const unlaunchedId = unlaunched.body.data.id as string;
    createdIds.district.add(unlaunchedId);

    const inactive = await supertest(app)
      .post('/v1/admin/master/district')
      .set(auth(adminToken))
      .send({
        name: unique('Inactive District'),
        state_id: stateId,
        is_active: false,
        is_launched: true,
      })
      .expect(201);
    createdIds.district.add(inactive.body.data.id as string);

    const launchedOnly = await supertest(app)
      .get('/v1/master/districts')
      .query({ state_id: stateId, launched_only: 'true' })
      .set(auth(teacherToken))
      .expect(200);
    expect(launchedOnly.body.data.items).toEqual([
      { id: launchedId, state_id: stateId, name: launched.body.data.name, is_launched: true },
    ]);

    const allActive = await supertest(app)
      .get('/v1/master/districts')
      .query({ state_id: stateId })
      .set(auth(teacherToken))
      .expect(200);
    expect(allActive.body.data.items.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining([launchedId, unlaunchedId]),
    );
    expect(allActive.body.data.items).toHaveLength(2);

    const invalid = await supertest(app)
      .get('/v1/master/districts')
      .query({ launched_only: 'yes' })
      .set(auth(teacherToken))
      .expect(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('resolves active PINs with launch state and rejects malformed, inactive and unknown PINs', async () => {
    const state = await supertest(app)
      .post('/v1/admin/master/state')
      .set(auth(adminToken))
      .send({ name: unique('PIN State') })
      .expect(201);
    const stateId = state.body.data.id as string;
    createdIds.state.add(stateId);

    const launched = await supertest(app)
      .post('/v1/admin/master/district')
      .set(auth(adminToken))
      .send({ name: unique('PIN Launched District'), state_id: stateId, is_launched: true })
      .expect(201);
    const launchedId = launched.body.data.id as string;
    createdIds.district.add(launchedId);

    const unlaunched = await supertest(app)
      .post('/v1/admin/master/district')
      .set(auth(adminToken))
      .send({ name: unique('PIN Unlaunched District'), state_id: stateId })
      .expect(201);
    const unlaunchedId = unlaunched.body.data.id as string;
    createdIds.district.add(unlaunchedId);

    const launchedPin = '560091';
    const unlaunchedPin = '560092';
    const inactivePin = '560093';

    await db.pincodes.deleteMany({
      where: { pincode: { in: [launchedPin, unlaunchedPin, inactivePin] } },
    });
    await db.pincodes.createMany({
      data: [
        {
          pincode: launchedPin,
          district_id: launchedId,
          state_id: stateId,
          locality: 'Launched locality',
          is_active: true,
          source: 'test',
        },
        {
          pincode: unlaunchedPin,
          district_id: unlaunchedId,
          state_id: stateId,
          locality: 'Unlaunched locality',
          is_active: true,
          source: 'test',
        },
        {
          pincode: inactivePin,
          district_id: launchedId,
          state_id: stateId,
          locality: 'Inactive locality',
          is_active: false,
          source: 'test',
        },
      ],
    });

    try {
      const launchedRes = await supertest(app)
        .get(`/v1/master/pincodes/${launchedPin}`)
        .set(auth(teacherToken))
        .expect(200);
      expect(launchedRes.body.data).toMatchObject({
        pincode: launchedPin,
        locality_name: 'Launched locality',
        is_launched: true,
        state: { id: stateId, name: state.body.data.name },
        district: { id: launchedId, name: launched.body.data.name, state_id: stateId },
      });

      const unlaunchedRes = await supertest(app)
        .get(`/v1/master/pincodes/${unlaunchedPin}`)
        .set(auth(teacherToken))
        .expect(200);
      expect(unlaunchedRes.body.data).toMatchObject({
        pincode: unlaunchedPin,
        locality_name: 'Unlaunched locality',
        is_launched: false,
        district: { id: unlaunchedId, name: unlaunched.body.data.name, state_id: stateId },
      });

      const malformed = await supertest(app)
        .get('/v1/master/pincodes/12345')
        .set(auth(teacherToken))
        .expect(400);
      expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
      expect(malformed.body.error.fields).toEqual([
        { field: 'pincode', issue: 'must be a 6-digit PIN' },
      ]);

      for (const missingPin of ['000000', inactivePin]) {
        const missing = await supertest(app)
          .get(`/v1/master/pincodes/${missingPin}`)
          .set(auth(teacherToken))
          .expect(404);
        expect(missing.body.error.code).toBe('NOT_FOUND');
        expect(missing.body.error.message).toBe(
          `We couldn't find PIN code ${missingPin}. Check the 6 digits and try again.`,
        );
      }
    } finally {
      await db.pincodes.deleteMany({
        where: { pincode: { in: [launchedPin, unlaunchedPin, inactivePin] } },
      });
    }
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
