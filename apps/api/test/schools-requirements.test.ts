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
const testPincode = '560001';

let db: Db;
let admin: { userId: string; accessToken: string };
let counter = 0;
const createdUserIds = new Set<string>();
const createdSchoolIds = new Set<string>();
const createdRequirementIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@example.com`;
}

function uniqueMobile(): string {
  counter += 1;
  return String(8_000_000_000 + (Date.now() % 1_000_000) * 1_000 + (counter % 1_000));
}

async function createUser(
  role: 'teacher' | 'school' | 'admin',
): Promise<{ id: string; email: string; mobile: string }> {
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
    name?: string;
    approvalStatus?: string;
    isActive?: boolean;
    profileCompleted?: boolean;
    withProfile?: boolean;
    onboardingVersion?: number;
    phoneVerified?: boolean;
    emailVerified?: boolean;
    submittedAt?: Date | null;
  } = {},
): Promise<{
  userId: string;
  schoolId: string;
  email: string;
  accessToken: string;
  name: string;
}> {
  const user = await createUser('school');
  const name = overrides.name ?? `School ${counter}`;
  const withProfile = overrides.withProfile ?? true;
  const [schoolType, board] = withProfile
    ? await Promise.all([
        db.school_types.findFirst({
          where: { name: { equals: 'Private', mode: 'insensitive' } },
          select: { id: true },
        }),
        db.boards.findFirst({ where: { name: 'CBSE' }, select: { id: true } }),
      ])
    : [null, null];
  const school = await db.schools.create({
    data: {
      user_id: user.id,
      school_code: `S${Date.now()}${counter}`,
      name,
      contact_person: withProfile ? 'Asha Rao' : null,
      phone: withProfile ? '9876543210' : null,
      email: withProfile ? user.email : null,
      address: withProfile ? '12 School Road' : null,
      pincode: withProfile ? testPincode : null,
      district_id: withProfile
        ? ((await db.districts.findFirst({ select: { id: true } }))?.id ?? null)
        : null,
      school_type: withProfile ? 'Private' : null,
      school_type_id: schoolType?.id ?? null,
      board: withProfile ? 'CBSE' : null,
      board_id: board?.id ?? null,
      profile_completed: overrides.profileCompleted ?? false,
      approval_status: overrides.approvalStatus ?? 'draft',
      onboarding_version: overrides.onboardingVersion ?? 1,
      contact_phone_verified_at: overrides.phoneVerified ? new Date() : null,
      contact_email_verified_at: overrides.emailVerified ? new Date() : null,
      submitted_at:
        overrides.submittedAt === undefined
          ? overrides.approvalStatus === 'pending'
            ? new Date()
            : null
          : overrides.submittedAt,
      is_active: overrides.isActive ?? true,
    },
  });
  createdSchoolIds.add(school.id);

  return {
    userId: user.id,
    schoolId: school.id,
    email: user.email,
    accessToken: await login(user.email),
    name,
  };
}

function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

describe.runIf(config.DATABASE_URL !== undefined)('school profile and requirements', () => {
  let masters: {
    subjectId: string;
    classId: string;
    districtId: string;
  };
  let primary: Awaited<ReturnType<typeof createSchool>>;
  let second: Awaited<ReturnType<typeof createSchool>>;
  let createdPincode = false;
  let restoreDistrictLaunch: { id: string; is_launched: boolean } | null = null;

  beforeAll(async () => {
    db = getDb();
    const adminUser = await createUser('admin');
    admin = { userId: adminUser.id, accessToken: await login(adminUser.email) };
    const mapping = await db.class_subjects.findFirst();
    const existingPincode = await db.pincodes.findUnique({ where: { pincode: testPincode } });
    const district =
      existingPincode === null
        ? ((await db.districts.findFirst({
            where: { is_launched: true },
            select: { id: true, state_id: true, is_launched: true },
          })) ??
          (await db.districts.findFirst({
            select: { id: true, state_id: true, is_launched: true },
          })))
        : await db.districts.findUnique({
            where: { id: existingPincode.district_id },
            select: { id: true, state_id: true, is_launched: true },
          });

    if (mapping === null || district === null) {
      throw new Error('Seed data missing class subjects or launched districts.');
    }

    if (district.is_launched !== true) {
      await db.districts.update({ where: { id: district.id }, data: { is_launched: true } });
      restoreDistrictLaunch = { id: district.id, is_launched: district.is_launched ?? false };
    }

    if (existingPincode === null) {
      await db.pincodes.create({
        data: {
          pincode: testPincode,
          district_id: district.id,
          state_id: district.state_id,
          locality: 'Test locality',
          is_active: true,
          source: 'test',
        },
      });
      createdPincode = true;
    }

    masters = {
      subjectId: mapping.subject_id,
      classId: mapping.class_id,
      districtId: existingPincode?.district_id ?? district.id,
    };
    primary = await createSchool({ name: `North Star ${Date.now()}` });
    second = await createSchool({
      name: `South Star ${Date.now()}`,
      approvalStatus: 'pending',
    });
  });

  afterAll(async () => {
    const requirementIds = [...createdRequirementIds];
    await db.commissions.deleteMany({ where: { requirement_id: { in: requirementIds } } });
    await db.messages.deleteMany({ where: { requirement_id: { in: requirementIds } } });
    await db.requirement_teachers.deleteMany({
      where: { requirement_id: { in: requirementIds } },
    });
    await db.requirements.deleteMany({ where: { id: { in: requirementIds } } });
    await db.schools.deleteMany({ where: { id: { in: [...createdSchoolIds] } } });
    for (const userId of createdUserIds) {
      await db.onboarding_events.deleteMany({ where: { user_id: userId } });
      await db.notification_logs.deleteMany({ where: { user_id: userId } });
      await db.otp_logs.deleteMany({ where: { user_id: userId } });
    }
    await db.users.deleteMany({ where: { id: { in: [...createdUserIds] } } });
    await db.auth_rate_events.deleteMany({});
    if (createdPincode) {
      await db.pincodes.deleteMany({ where: { pincode: testPincode, source: 'test' } });
    }
    if (restoreDistrictLaunch !== null) {
      await db.districts.update({
        where: { id: restoreDistrictLaunch.id },
        data: { is_launched: restoreDistrictLaunch.is_launched },
      });
    }
    await closeDb();
  });

  it('rejects non-school roles on school endpoints', async () => {
    const teacher = await createUser('teacher');
    const token = await login(teacher.email);

    const profile = await supertest(app)
      .put('/v1/me/school/profile')
      .set(auth(token))
      .send({ name: 'Nope' })
      .expect(403);
    expect(profile.body.error.code).toBe('FORBIDDEN');

    const requirements = await supertest(app).get('/v1/requirements').set(auth(token)).expect(403);
    expect(requirements.body.error.code).toBe('FORBIDDEN');
  });

  it('updates the school profile and completes onboarding', async () => {
    const response = await supertest(app)
      .put('/v1/me/school/profile')
      .set(auth(primary.accessToken))
      .send({
        name: primary.name,
        contact_person: 'Asha Rao',
        phone: '9876543210',
        email: primary.email,
        address: '12 School Road, Bengaluru',
        pincode: testPincode,
        district_id: masters.districtId,
        school_type: 'private',
        board: 'CBSE',
        website: 'https://northstar.example.com',
        established_year: 1998,
      })
      .expect(200);

    expect(response.body.data.school_id).toBe(primary.schoolId);
    expect(response.body.data.profile_completed).toBe(false);
    expect(response.body.data.approval_status).toBe('draft');

    const complete = await supertest(app)
      .post('/v1/me/school/complete')
      .set(auth(primary.accessToken))
      .expect(200);

    expect(complete.body.data).toEqual({
      profile_completed: true,
      approval_status: 'pending',
      account_status: 'active',
      submitted_at: expect.any(String),
      onboarding_version: 1,
    });

    const stored = await db.schools.findUnique({ where: { id: primary.schoolId } });
    expect(stored?.profile_completed).toBe(true);
    expect(stored?.approval_status).toBe('pending');

    const me = await supertest(app).get('/v1/me').set(auth(primary.accessToken)).expect(200);
    expect(me.body.data.school.profile_completed).toBe(true);
  });

  it('rejects completing an incomplete profile', async () => {
    const incomplete = await createSchool({ withProfile: false });

    const response = await supertest(app)
      .post('/v1/me/school/complete')
      .set(auth(incomplete.accessToken))
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    const stored = await db.schools.findUnique({ where: { id: incomplete.schoolId } });
    expect(stored?.approval_status).toBe('draft');
  });

  it('blocks operational endpoints until onboarding is submitted', async () => {
    const draft = await createSchool({ name: `Onboarding Gate ${Date.now()}` });

    const listBlocked = await supertest(app)
      .get('/v1/requirements')
      .set(auth(draft.accessToken))
      .expect(409);
    expect(listBlocked.body.error.code).toBe('ONBOARDING_INCOMPLETE');

    const createBlocked = await supertest(app)
      .post('/v1/requirements')
      .set(auth(draft.accessToken))
      .send({
        title: 'Blocked before onboarding',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 24000,
      })
      .expect(409);
    expect(createBlocked.body.error.code).toBe('ONBOARDING_INCOMPLETE');

    await supertest(app)
      .put('/v1/me/school/profile')
      .set(auth(draft.accessToken))
      .send({
        name: draft.name,
        contact_person: 'Asha Rao',
        phone: '9876543210',
        email: draft.email,
        address: '12 School Road',
        district_id: masters.districtId,
        school_type: 'private',
        board: 'CBSE',
      })
      .expect(200);

    await supertest(app).get('/v1/requirements').set(auth(draft.accessToken)).expect(409);

    await supertest(app).post('/v1/me/school/complete').set(auth(draft.accessToken)).expect(200);

    await supertest(app).get('/v1/requirements').set(auth(draft.accessToken)).expect(200);
  });

  it('lists the pending review queue oldest first', async () => {
    const older = await createSchool({
      approvalStatus: 'pending',
      submittedAt: new Date(Date.now() - 2 * 3_600_000),
    });
    const newer = await createSchool({
      approvalStatus: 'pending',
      submittedAt: new Date(),
    });

    const response = await supertest(app)
      .get('/v1/admin/schools?approval_status=pending&limit=100')
      .set(auth(admin.accessToken))
      .expect(200);

    const ids = (response.body.data.items as { school_id: string }[]).map((item) => item.school_id);
    const olderIndex = ids.indexOf(older.schoolId);
    const newerIndex = ids.indexOf(newer.schoolId);

    expect(olderIndex).toBeGreaterThanOrEqual(0);
    expect(newerIndex).toBeGreaterThanOrEqual(0);
    expect(olderIndex).toBeLessThan(newerIndex);
  });

  it('rejects unknown master references when creating a requirement', async () => {
    const response = await supertest(app)
      .post('/v1/requirements')
      .set(auth(primary.accessToken))
      .send({
        title: 'Physics teacher',
        subject_id: '00000000-0000-4000-8000-000000000000',
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 30000,
      })
      .expect(404);

    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('requires active admin-managed hiring type and experience level', async () => {
    const missing = await supertest(app)
      .post('/v1/requirements')
      .set(auth(primary.accessToken))
      .send({
        title: 'Missing options',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        salary_min: 30000,
      })
      .expect(400);

    expect(missing.body.error.code).toBe('VALIDATION_ERROR');
    expect(missing.body.error.fields).toEqual(
      expect.arrayContaining([
        { field: 'experience_required', issue: 'Choose an experience level.' },
        { field: 'hiring_type', issue: 'Choose a hiring type.' },
      ]),
    );

    const unknown = await supertest(app)
      .post('/v1/requirements')
      .set(auth(primary.accessToken))
      .send({
        title: 'Unknown options',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        salary_min: 30000,
        experience_required: '20 years',
        hiring_type: 'Gig',
      })
      .expect(400);

    expect(unknown.body.error.code).toBe('VALIDATION_ERROR');
    expect(unknown.body.error.fields).toEqual(
      expect.arrayContaining([
        {
          field: 'experience_required',
          issue: 'Choose an experience level from the list.',
        },
        { field: 'hiring_type', issue: 'Choose a hiring type from the list.' },
      ]),
    );
  });

  it('keeps an inactive option on unchanged requirement updates', async () => {
    const suffix = Date.now();
    const hiringType = await db.hiring_types.create({
      data: { name: `Legacy Hiring ${suffix}`, is_active: false },
    });
    const experienceLevel = await db.experience_levels.create({
      data: { name: `Legacy Experience ${suffix}`, is_active: false },
    });
    const created = await db.requirements.create({
      data: {
        school_id: primary.schoolId,
        title: 'Legacy options',
        hiring_type: hiringType.name,
        experience_required: experienceLevel.name,
        status: 'draft',
      },
    });
    createdRequirementIds.add(created.id);

    try {
      const update = await supertest(app)
        .put(`/v1/requirements/${created.id}`)
        .set(auth(primary.accessToken))
        .send({
          title: 'Legacy options updated',
          subject_id: masters.subjectId,
          class_id: masters.classId,
          pincode: testPincode,
          district_id: masters.districtId,
          number_of_teachers: 1,
          hiring_type: hiringType.name,
          experience_required: experienceLevel.name,
          salary_min: 30000,
        })
        .expect(200);

      expect(update.body.data).toMatchObject({
        title: 'Legacy options updated',
        hiring_type: hiringType.name,
        experience_required: experienceLevel.name,
      });

      const changed = await supertest(app)
        .put(`/v1/requirements/${created.id}`)
        .set(auth(primary.accessToken))
        .send({
          title: 'Legacy options changed',
          subject_id: masters.subjectId,
          class_id: masters.classId,
          pincode: testPincode,
          district_id: masters.districtId,
          number_of_teachers: 1,
          hiring_type: hiringType.name,
          experience_required: 'Unknown level',
          salary_min: 30000,
        })
        .expect(400);

      expect(changed.body.error.fields).toEqual([
        {
          field: 'experience_required',
          issue: 'Choose an experience level from the list.',
        },
      ]);
    } finally {
      await db.requirements.deleteMany({ where: { id: created.id } });
      await db.hiring_types.deleteMany({ where: { id: hiringType.id } });
      await db.experience_levels.deleteMany({ where: { id: experienceLevel.id } });
    }
  });

  it('creates a requirement, enqueues admin notification and lists it', async () => {
    const response = await supertest(app)
      .post('/v1/requirements')
      .set(auth(primary.accessToken))
      .send({
        title: 'Physics teacher',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 2,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 30000,
        salary_max: 45000,
        extra_notes: 'Immediate joining',
        status: 'open',
      })
      .expect(201);

    expect(response.body.data).toEqual({
      id: expect.any(String),
      status: 'open',
    });
    const requirementId = response.body.data.id as string;
    createdRequirementIds.add(requirementId);

    const notification = await db.notification_logs.findFirst({
      where: {
        template_key: 'admin_new_requirement',
        entity_ref: { startsWith: `${requirementId}:` },
      },
    });
    expect(notification).not.toBeNull();

    const list = await supertest(app)
      .get('/v1/requirements?status=open')
      .set(auth(primary.accessToken))
      .expect(200);
    const listed = list.body.data.items.find((item: { id: string }) => item.id === requirementId);
    expect(listed).toMatchObject({
      title: 'Physics teacher',
      salary_min: 30000,
      salary_max: 45000,
      number_of_teachers: 2,
      status: 'open',
      source_count: 0,
    });

    const detail = await supertest(app)
      .get(`/v1/requirements/${requirementId}`)
      .set(auth(primary.accessToken))
      .expect(200);
    expect(detail.body.data.district.id).toBe(masters.districtId);
  });

  it('blocks publishing a requirement in an unlaunched district', async () => {
    await db.districts.update({
      where: { id: masters.districtId },
      data: { is_launched: false },
    });

    try {
      const publish = await supertest(app)
        .post('/v1/requirements')
        .set(auth(primary.accessToken))
        .send({
          title: 'Unlaunched physics teacher',
          subject_id: masters.subjectId,
          class_id: masters.classId,
          pincode: testPincode,
          district_id: masters.districtId,
          number_of_teachers: 1,
          hiring_type: 'Full time',
          experience_required: '1–2 years',
          salary_min: 30000,
          status: 'open',
        })
        .expect(409);
      expect(publish.body.error.code).toBe('DISTRICT_NOT_LAUNCHED');

      const draft = await supertest(app)
        .post('/v1/requirements')
        .set(auth(primary.accessToken))
        .send({
          title: 'Unlaunched draft teacher',
          subject_id: masters.subjectId,
          class_id: masters.classId,
          pincode: testPincode,
          district_id: masters.districtId,
          number_of_teachers: 1,
          hiring_type: 'Full time',
          experience_required: '1–2 years',
          salary_min: 30000,
          status: 'draft',
        })
        .expect(201);
      const requirementId = draft.body.data.id as string;
      createdRequirementIds.add(requirementId);

      const reopen = await supertest(app)
        .patch(`/v1/requirements/${requirementId}/status`)
        .set(auth(primary.accessToken))
        .send({ status: 'open' })
        .expect(409);
      expect(reopen.body.error.code).toBe('DISTRICT_NOT_LAUNCHED');
    } finally {
      await db.districts.update({
        where: { id: masters.districtId },
        data: { is_launched: true },
      });
    }
  });

  it('blocks moving an open requirement to an unlaunched district', async () => {
    const masterDistrict = await db.districts.findUniqueOrThrow({
      where: { id: masters.districtId },
      select: { state_id: true },
    });
    const unlaunchedPincode = '560009';
    const unlaunched = await db.districts.create({
      data: {
        state_id: masterDistrict.state_id,
        name: `Move Unlaunched ${Date.now()}`,
        is_active: true,
        is_launched: false,
      },
    });

    try {
      await db.pincodes.create({
        data: {
          pincode: unlaunchedPincode,
          district_id: unlaunched.id,
          state_id: masterDistrict.state_id,
          locality: 'Test move locality',
          is_active: true,
          source: 'test',
        },
      });

      const created = await supertest(app)
        .post('/v1/requirements')
        .set(auth(primary.accessToken))
        .send({
          title: 'Movable Maths teacher',
          subject_id: masters.subjectId,
          class_id: masters.classId,
          pincode: testPincode,
          district_id: masters.districtId,
          number_of_teachers: 1,
          hiring_type: 'Full time',
          experience_required: '1–2 years',
          salary_min: 25000,
          status: 'open',
        })
        .expect(201);
      const requirementId = created.body.data.id as string;
      createdRequirementIds.add(requirementId);

      const move = await supertest(app)
        .put(`/v1/requirements/${requirementId}`)
        .set(auth(primary.accessToken))
        .send({
          title: 'Movable Maths teacher',
          subject_id: masters.subjectId,
          class_id: masters.classId,
          pincode: unlaunchedPincode,
          district_id: unlaunched.id,
          number_of_teachers: 1,
          hiring_type: 'Full time',
          experience_required: '1–2 years',
          salary_min: 25000,
        })
        .expect(409);
      expect(move.body.error.code).toBe('DISTRICT_NOT_LAUNCHED');
      expect(move.body.error.message).toBe(
        `We are not launched in ${unlaunched.name} yet. Choose a PIN in a launched district.`,
      );

      const unchanged = await db.requirements.findUniqueOrThrow({
        where: { id: requirementId },
        select: { district_id: true, pincode: true },
      });
      expect(unchanged).toEqual({
        district_id: masters.districtId,
        pincode: testPincode,
      });
    } finally {
      await db.pincodes.deleteMany({ where: { pincode: unlaunchedPincode, source: 'test' } });
      await db.districts.deleteMany({ where: { id: unlaunched.id } });
    }
  });

  it('rejects malformed and unknown PINs on school profile updates', async () => {
    const school = await createSchool({ name: `PIN Check ${Date.now()}` });

    const malformed = await supertest(app)
      .put('/v1/me/school/profile')
      .set(auth(school.accessToken))
      .send({ name: school.name, pincode: '12345' })
      .expect(400);
    expect(malformed.body.error.code).toBe('VALIDATION_ERROR');
    expect(malformed.body.error.fields).toEqual([
      { field: 'pincode', issue: 'must be a 6-digit PIN' },
    ]);

    const unknown = await supertest(app)
      .put('/v1/me/school/profile')
      .set(auth(school.accessToken))
      .send({ name: school.name, pincode: '000000' })
      .expect(400);
    expect(unknown.body.error.code).toBe('VALIDATION_ERROR');
    expect(unknown.body.error.fields).toEqual([{ field: 'pincode', issue: 'PIN code not found' }]);
  });

  it('validates salary_max against salary_min', async () => {
    const response = await supertest(app)
      .post('/v1/requirements')
      .set(auth(primary.accessToken))
      .send({
        title: 'Chemistry teacher',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 40000,
        salary_max: 30000,
      })
      .expect(400);

    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.fields).toEqual(
      expect.arrayContaining([
        { field: 'salary_max', issue: 'must be greater than or equal to salary_min' },
      ]),
    );
  });

  it('updates open requirements and enforces school status rules', async () => {
    const created = await supertest(app)
      .post('/v1/requirements')
      .set(auth(primary.accessToken))
      .send({
        title: 'Maths teacher',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 25000,
        status: 'open',
      })
      .expect(201);
    const requirementId = created.body.data.id as string;
    createdRequirementIds.add(requirementId);

    const updated = await supertest(app)
      .put(`/v1/requirements/${requirementId}`)
      .set(auth(primary.accessToken))
      .send({
        title: 'Senior Maths teacher',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 3,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 28000,
        salary_max: 38000,
      })
      .expect(200);
    expect(updated.body.data.title).toBe('Senior Maths teacher');
    expect(updated.body.data.salary_max).toBe(38000);

    const held = await supertest(app)
      .patch(`/v1/requirements/${requirementId}/status`)
      .set(auth(primary.accessToken))
      .send({ status: 'on_hold' })
      .expect(200);
    expect(held.body.data.status).toBe('on_hold');

    const blockedUpdate = await supertest(app)
      .put(`/v1/requirements/${requirementId}`)
      .set(auth(primary.accessToken))
      .send({
        title: 'Blocked edit',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 25000,
      })
      .expect(409);
    expect(blockedUpdate.body.error.code).toBe('REQUIREMENT_CLOSED');

    const reopened = await supertest(app)
      .patch(`/v1/requirements/${requirementId}/status`)
      .set(auth(primary.accessToken))
      .send({ status: 'open' })
      .expect(200);
    expect(reopened.body.data.status).toBe('open');

    const closed = await supertest(app)
      .patch(`/v1/requirements/${requirementId}/status`)
      .set(auth(primary.accessToken))
      .send({ status: 'closed' })
      .expect(200);
    expect(closed.body.data.status).toBe('closed');

    const closedUpdate = await supertest(app)
      .put(`/v1/requirements/${requirementId}`)
      .set(auth(primary.accessToken))
      .send({
        title: 'Should fail',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 25000,
      })
      .expect(409);
    expect(closedUpdate.body.error.code).toBe('REQUIREMENT_CLOSED');

    const reopenClosed = await supertest(app)
      .patch(`/v1/requirements/${requirementId}/status`)
      .set(auth(primary.accessToken))
      .send({ status: 'open' })
      .expect(200);
    expect(reopenClosed.body.data.status).toBe('open');
  });

  it('hides another school requirement', async () => {
    const created = await supertest(app)
      .post('/v1/requirements')
      .set(auth(primary.accessToken))
      .send({
        title: 'Hidden requirement',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 22000,
        status: 'open',
      })
      .expect(201);
    const requirementId = created.body.data.id as string;
    createdRequirementIds.add(requirementId);

    const response = await supertest(app)
      .get(`/v1/requirements/${requirementId}`)
      .set(auth(second.accessToken))
      .expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('refuses writes for a blocked school while keeping reads', async () => {
    const created = await supertest(app)
      .post('/v1/requirements')
      .set(auth(second.accessToken))
      .send({
        title: 'Blocked school requirement',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 21000,
        status: 'open',
      })
      .expect(201);
    const requirementId = created.body.data.id as string;
    createdRequirementIds.add(requirementId);

    await supertest(app)
      .post(`/v1/admin/schools/${second.schoolId}/block`)
      .set(auth(admin.accessToken))
      .send({ reason: 'Repeated no-shows at interviews.' })
      .expect(200);

    const list = await supertest(app)
      .get('/v1/requirements')
      .set(auth(second.accessToken))
      .expect(200);
    expect(list.body.data.items.map((item: { id: string }) => item.id)).toContain(requirementId);

    const detail = await supertest(app)
      .get(`/v1/requirements/${requirementId}`)
      .set(auth(second.accessToken))
      .expect(200);
    expect(detail.body.data.status).toBe('open');

    const write = await supertest(app)
      .post('/v1/requirements')
      .set(auth(second.accessToken))
      .send({
        title: 'Should be refused',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 21000,
      })
      .expect(409);
    expect(write.body.error.code).toBe('SCHOOL_BLOCKED');

    const profileWrite = await supertest(app)
      .put('/v1/me/school/profile')
      .set(auth(second.accessToken))
      .send({
        name: second.name,
        contact_person: 'Asha Rao',
        phone: '9876543210',
        email: second.email,
        address: '12 School Road',
        district_id: masters.districtId,
        school_type: 'private',
        board: 'CBSE',
      })
      .expect(200);
    expect(profileWrite.body.data.school_id).toBe(second.schoolId);

    const unblock = await supertest(app)
      .post(`/v1/admin/schools/${second.schoolId}/unblock`)
      .set(auth(admin.accessToken))
      .expect(200);
    expect(unblock.body.data.is_active).toBe(true);
  });

  it('lets admins list, inspect, verify, block and unblock schools', async () => {
    const list = await supertest(app)
      .get(`/v1/admin/schools?name=${encodeURIComponent(primary.name)}`)
      .set(auth(admin.accessToken))
      .expect(200);
    expect(
      list.body.data.items.some(
        (school: { school_id: string }) => school.school_id === primary.schoolId,
      ),
    ).toBe(true);

    const pending = await supertest(app)
      .get(`/v1/admin/schools?approval_status=pending`)
      .set(auth(admin.accessToken))
      .expect(200);
    expect(
      pending.body.data.items.some(
        (school: { school_id: string }) => school.school_id === primary.schoolId,
      ),
    ).toBe(true);

    const detail = await supertest(app)
      .get(`/v1/admin/schools/${primary.schoolId}`)
      .set(auth(admin.accessToken))
      .expect(200);
    expect(detail.body.data.school.school_id).toBe(primary.schoolId);
    expect(Array.isArray(detail.body.data.requirements)).toBe(true);
    expect(Array.isArray(detail.body.data.backlog)).toBe(true);

    const missingReason = await supertest(app)
      .post(`/v1/admin/schools/${primary.schoolId}/verify`)
      .set(auth(admin.accessToken))
      .send({ approval_status: 'rejected' })
      .expect(400);
    expect(missingReason.body.error.code).toBe('VALIDATION_ERROR');

    const approved = await supertest(app)
      .post(`/v1/admin/schools/${primary.schoolId}/verify`)
      .set(auth(admin.accessToken))
      .send({ approval_status: 'approved' })
      .expect(200);
    expect(approved.body.data.approval_status).toBe('approved');

    const verificationNotification = await db.notification_logs.findFirst({
      where: {
        template_key: 'school_verification_result',
        entity_ref: `${primary.schoolId}:approved`,
      },
    });
    expect(verificationNotification).not.toBeNull();

    const missingBlockReason = await supertest(app)
      .post(`/v1/admin/schools/${primary.schoolId}/block`)
      .set(auth(admin.accessToken))
      .send({})
      .expect(400);
    expect(missingBlockReason.body.error.code).toBe('VALIDATION_ERROR');

    const blocked = await supertest(app)
      .post(`/v1/admin/schools/${primary.schoolId}/block`)
      .set(auth(admin.accessToken))
      .send({ reason: 'Documents could not be verified.' })
      .expect(200);
    expect(blocked.body.data.is_active).toBe(false);
    expect(blocked.body.data.block_reason).toBe('Documents could not be verified.');
    expect(blocked.body.data.approval_status).toBe('approved');

    const unblocked = await supertest(app)
      .post(`/v1/admin/schools/${primary.schoolId}/unblock`)
      .set(auth(admin.accessToken))
      .expect(200);
    expect(unblocked.body.data.is_active).toBe(true);
    expect(unblocked.body.data.block_reason).toBeNull();
  });

  it('gates v2 publishing and keeps drafts owner-only', async () => {
    const school = await createSchool({
      name: `V2 Draft ${Date.now()}`,
      onboardingVersion: 2,
      approvalStatus: 'pending',
      phoneVerified: true,
      emailVerified: true,
    });

    const draft = await supertest(app)
      .post('/v1/requirements')
      .set(auth(school.accessToken))
      .send({
        title: 'Draft physics role',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 24000,
      })
      .expect(201);
    expect(draft.body.data.status).toBe('draft');
    const draftId = draft.body.data.id as string;
    createdRequirementIds.add(draftId);

    const unpublished = await supertest(app)
      .post('/v1/requirements')
      .set(auth(school.accessToken))
      .send({
        title: 'Publishing should fail',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 24000,
        status: 'open',
      })
      .expect(409);
    expect(unpublished.body.error.code).toBe('SCHOOL_NOT_VERIFIED');

    const publish = await supertest(app)
      .patch(`/v1/requirements/${draftId}/status`)
      .set(auth(school.accessToken))
      .send({ status: 'open' })
      .expect(409);
    expect(publish.body.error.code).toBe('SCHOOL_NOT_VERIFIED');

    const ownerList = await supertest(app)
      .get('/v1/requirements')
      .set(auth(school.accessToken))
      .expect(200);
    expect(ownerList.body.data.items.map((item: { id: string }) => item.id)).toContain(draftId);

    const adminDraftFilter = await supertest(app)
      .get('/v1/requirements?status=draft')
      .set(auth(admin.accessToken))
      .expect(200);
    expect(adminDraftFilter.body.data.items).toEqual([]);

    const adminDetail = await supertest(app)
      .get(`/v1/requirements/${draftId}`)
      .set(auth(admin.accessToken))
      .expect(404);
    expect(adminDetail.body.error.code).toBe('NOT_FOUND');

    const adminSchool = await supertest(app)
      .get(`/v1/admin/schools/${school.schoolId}`)
      .set(auth(admin.accessToken))
      .expect(200);
    expect(adminSchool.body.data.requirements.map((item: { id: string }) => item.id)).not.toContain(
      draftId,
    );
  });

  it('verifies v2 contact details, submits, approves and reopens on a critical edit', async () => {
    const school = await createSchool({
      name: `V2 Verify ${Date.now()}`,
      onboardingVersion: 2,
    });

    const incomplete = await supertest(app)
      .post('/v1/me/school/complete')
      .set(auth(school.accessToken))
      .expect(400);
    expect(incomplete.body.error.fields.map((field: { field: string }) => field.field)).toEqual(
      expect.arrayContaining(['phone', 'email']),
    );

    const phoneRequest = await supertest(app)
      .post('/v1/me/school/contact/phone/request-otp')
      .set(auth(school.accessToken))
      .expect(200);
    expect(phoneRequest.body.data).toEqual({
      channel: 'whatsapp',
      sent: true,
      expires_in: 600,
    });

    const otpNotification = await db.notification_logs.findFirst({
      where: {
        user_id: school.userId,
        template_key: 'otp_verification',
        channel: 'whatsapp',
      },
      orderBy: { created_at: 'desc' },
    });
    const otp = (otpNotification?.payload as { otp?: string } | null)?.otp;
    expect(otp).toMatch(/^\d{6}$/);

    const wrongOtp = await supertest(app)
      .post('/v1/me/school/contact/phone/verify-otp')
      .set(auth(school.accessToken))
      .send({ otp: '000000' })
      .expect(400);
    expect(wrongOtp.body.error.code).toBe('OTP_INVALID');

    const phoneVerified = await supertest(app)
      .post('/v1/me/school/contact/phone/verify-otp')
      .set(auth(school.accessToken))
      .send({ otp })
      .expect(200);
    expect(phoneVerified.body.data).toEqual({ contact_phone_verified: true });

    const emailRequest = await supertest(app)
      .post('/v1/me/school/contact/email/request-verification')
      .set(auth(school.accessToken))
      .expect(200);
    expect(emailRequest.body.data).toEqual({ sent: true, expires_in: 86400 });

    const emailNotification = await db.notification_logs.findFirst({
      where: {
        user_id: school.userId,
        template_key: 'school_contact_verify',
        channel: 'email',
      },
      orderBy: { created_at: 'desc' },
    });
    const emailUrl = (emailNotification?.payload as { url?: string } | null)?.url;
    expect(emailUrl).toBeTruthy();
    const token = new URL(emailUrl as string).searchParams.get('token');
    expect(token).toBeTruthy();

    const emailVerified = await supertest(app)
      .post('/v1/me/school/contact/email/verify')
      .send({ token })
      .expect(200);
    expect(emailVerified.body.data).toEqual({ contact_email_verified: true });

    const completed = await supertest(app)
      .post('/v1/me/school/complete')
      .set(auth(school.accessToken))
      .expect(200);
    expect(completed.body.data).toEqual({
      profile_completed: true,
      approval_status: 'pending',
      account_status: 'active',
      submitted_at: expect.any(String),
      onboarding_version: 2,
    });

    const submittedNotification = await db.notification_logs.findFirst({
      where: {
        template_key: 'admin_school_submitted',
        entity_ref: { startsWith: `${school.schoolId}:` },
      },
    });
    expect(submittedNotification).not.toBeNull();

    const pending = await supertest(app)
      .get('/v1/admin/schools?approval_status=pending')
      .set(auth(admin.accessToken))
      .expect(200);
    expect(
      pending.body.data.items.some(
        (item: { school_id: string }) => item.school_id === school.schoolId,
      ),
    ).toBe(true);

    const pendingDetail = await supertest(app)
      .get(`/v1/admin/schools/${school.schoolId}`)
      .set(auth(admin.accessToken))
      .expect(200);
    expect(
      pendingDetail.body.data.verification_history.some(
        (row: { new_status: string }) => row.new_status === 'pending',
      ),
    ).toBe(true);

    const approved = await supertest(app)
      .post(`/v1/admin/schools/${school.schoolId}/verify`)
      .set(auth(admin.accessToken))
      .send({ approval_status: 'approved' })
      .expect(200);
    expect(approved.body.data.approval_status).toBe('approved');
    expect(approved.body.data.rejection_reason).toBeNull();

    const published = await supertest(app)
      .post('/v1/requirements')
      .set(auth(school.accessToken))
      .send({
        title: 'Approved physics role',
        subject_id: masters.subjectId,
        class_id: masters.classId,
        pincode: testPincode,
        district_id: masters.districtId,
        number_of_teachers: 1,
        hiring_type: 'Full time',
        experience_required: '1–2 years',
        salary_min: 26000,
        status: 'open',
      })
      .expect(201);
    expect(published.body.data.status).toBe('open');
    createdRequirementIds.add(published.body.data.id as string);

    const edit = await supertest(app)
      .put('/v1/me/school/profile')
      .set(auth(school.accessToken))
      .send({ name: `${school.name} Renamed` })
      .expect(200);
    expect(edit.body.data.approval_status).toBe('draft');
    expect(edit.body.data.verification_required).toBe(true);
    expect(edit.body.data.submitted_at).toBeNull();

    const reopenedDetail = await supertest(app)
      .get(`/v1/admin/schools/${school.schoolId}`)
      .set(auth(admin.accessToken))
      .expect(200);
    expect(
      reopenedDetail.body.data.verification_history.some(
        (row: { new_status: string; remarks: string | null }) =>
          row.new_status === 'draft' && row.remarks === 'critical_edit',
      ),
    ).toBe(true);

    const republish = await supertest(app)
      .patch(`/v1/requirements/${published.body.data.id as string}/status`)
      .set(auth(school.accessToken))
      .send({ status: 'open' })
      .expect(409);
    expect(republish.body.error.code).toBe('ONBOARDING_INCOMPLETE');

    const invalidVerify = await supertest(app)
      .post(`/v1/admin/schools/${school.schoolId}/verify`)
      .set(auth(admin.accessToken))
      .send({ approval_status: 'approved' })
      .expect(409);
    expect(invalidVerify.body.error.code).toBe('INVALID_STAGE_TRANSITION');
  });

  it('uploads and removes school documents and reopens approved review', async () => {
    const school = await createSchool({
      name: `V2 Documents ${Date.now()}`,
      onboardingVersion: 2,
      approvalStatus: 'approved',
      phoneVerified: true,
      emailVerified: true,
      submittedAt: new Date(),
    });

    const uploadUrl = await supertest(app)
      .post('/v1/me/school/documents/upload-url')
      .set(auth(school.accessToken))
      .send({
        doc_type: 'registration_certificate',
        original_filename: 'registration.pdf',
        mime_type: 'application/pdf',
        size_bytes: 2048,
      })
      .expect(200);
    expect(uploadUrl.body.data.storage_key).toContain(`schools/${school.schoolId}/`);

    const recorded = await supertest(app)
      .post('/v1/me/school/documents')
      .set(auth(school.accessToken))
      .send({
        doc_type: 'registration_certificate',
        storage_key: uploadUrl.body.data.storage_key,
        original_filename: 'registration.pdf',
        mime_type: 'application/pdf',
        size_bytes: 2048,
      })
      .expect(201);
    expect(recorded.body.data.verification_status).toBe('pending');
    expect(recorded.body.data.is_current).toBe(true);
    const documentId = recorded.body.data.id as string;

    const reopened = await supertest(app).get('/v1/me').set(auth(school.accessToken)).expect(200);
    expect(reopened.body.data.school.approval_status).toBe('draft');
    expect(reopened.body.data.school.verification_required).toBe(true);

    const list = await supertest(app)
      .get('/v1/me/school/documents')
      .set(auth(school.accessToken))
      .expect(200);
    expect(list.body.data.items.map((item: { id: string }) => item.id)).toContain(documentId);

    const preview = await supertest(app)
      .get(`/v1/school-documents/${documentId}/preview-url`)
      .set(auth(school.accessToken))
      .expect(200);
    expect(preview.body.data.preview_url).toContain('http');

    const adminDetail = await supertest(app)
      .get(`/v1/admin/schools/${school.schoolId}`)
      .set(auth(admin.accessToken))
      .expect(200);
    expect(
      adminDetail.body.data.documents.some(
        (document: { id: string }) => document.id === documentId,
      ),
    ).toBe(true);

    await supertest(app)
      .delete(`/v1/me/school/documents/${documentId}`)
      .set(auth(school.accessToken))
      .expect(204);

    const afterDelete = await supertest(app)
      .get('/v1/me/school/documents')
      .set(auth(school.accessToken))
      .expect(200);
    expect(afterDelete.body.data.items).toEqual([]);
  });

  it('maintains updated_at in the database on every school update', async () => {
    const school = await createSchool({ name: `Updated At ${Date.now()}` });
    const before = await db.schools.findUniqueOrThrow({
      where: { id: school.schoolId },
      select: { updated_at: true },
    });

    await new Promise((resolve) => setTimeout(resolve, 10));

    const after = await db.schools.update({
      where: { id: school.schoolId },
      data: { name: `${school.name} changed` },
      select: { updated_at: true },
    });

    expect(after.updated_at.getTime()).toBeGreaterThan(before.updated_at.getTime());
  });
});
