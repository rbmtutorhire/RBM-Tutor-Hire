import type { LegalCurrentResponse } from '@rbm/contracts';
import { jwtVerify } from 'jose';
import pino from 'pino';
import supertest from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { config, internalJobToken, jwtSigningKey } from '../src/config.js';
import { hashToken, verifyPassword } from '../src/lib/auth.js';
import { closeDb, getDb, type Db } from '../src/lib/db.js';
import { bootstrapFirstAdmin } from '../src/services/auth.js';
import { drainOutbox, type OutboxEmail } from '../src/services/outbox.js';

const logger = pino({ level: 'silent' });
const app = createApp({ logger });
let requestCounter = 0;
const sourceIpPrefix = `10.${1 + Math.floor(Math.random() * 254)}.${1 + Math.floor(Math.random() * 254)}`;

function request(sourceApp: Parameters<typeof supertest>[0]) {
  requestCounter += 1;
  const host = (requestCounter % 250) + 1;
  const sourceIp = `${sourceIpPrefix}.${host}`;
  const agent = supertest(sourceApp);

  return {
    get: (url: string) => agent.get(url).set('X-Forwarded-For', sourceIp),
    post: (url: string) => agent.post(url).set('X-Forwarded-For', sourceIp),
  };
}

function randomTestIp(): string {
  return `203.0.113.${1 + Math.floor(Math.random() * 250)}`;
}

const origin = 'http://localhost:3000';
const createdUserIds = new Set<string>();
let db: Db;
let legal: LegalCurrentResponse;
let legalIds: { terms: string; privacy: string };
let admin: { userId: string; email: string; accessToken: string };
let counter = 0;
const adminPassword = 'bootstrap admin passphrase';

function uniqueEmail(prefix: string): string {
  counter += 1;
  return `${prefix}.${Date.now()}.${counter}@example.com`;
}

function uniqueMobile(): string {
  counter += 1;
  return String(9_000_000_000 + (counter % 999_999_999));
}

function teacherBody(overrides: Record<string, unknown> = {}) {
  return {
    email: uniqueEmail('teacher'),
    password: 'correct horse battery staple',
    role: 'teacher',
    full_name: 'Asha Rao',
    mobile: uniqueMobile(),
    consents: {
      terms_version: legal.terms.version,
      privacy_version: legal.privacy.version,
    },
    ...overrides,
  };
}

function schoolBody(overrides: Record<string, unknown> = {}) {
  return {
    email: uniqueEmail('school'),
    password: 'correct horse battery staple',
    role: 'school',
    school_name: 'Example Public School',
    contact_person: 'Principal Meera',
    mobile: uniqueMobile(),
    consents: {
      terms_version: legal.terms.version,
      privacy_version: legal.privacy.version,
    },
    ...overrides,
  };
}

function remember(userId: string): void {
  createdUserIds.add(userId);
}

function cookiePair(setCookie: string | string[] | undefined): string {
  const value = Array.isArray(setCookie) ? setCookie[0] : setCookie;

  if (value === undefined) {
    throw new Error('Expected a Set-Cookie header.');
  }

  return value.split(';')[0] ?? value;
}

function cookieToken(cookie: string): string {
  return cookie.slice(cookie.indexOf('=') + 1);
}

async function verificationTokenFor(
  userId: string,
): Promise<{ token: string; notificationId: string }> {
  const notification = await db.notification_logs.findFirstOrThrow({
    where: {
      user_id: userId,
      template_key: 'auth_verify_email',
      status: 'pending',
    },
    orderBy: { created_at: 'desc' },
  });
  const payload = notification.payload as { verification_url?: string };
  const token = new URL(payload.verification_url as string).searchParams.get('token');

  if (token === null) {
    throw new Error('Expected a verification token.');
  }

  return { token, notificationId: notification.id };
}

async function passwordResetTokenFor(
  userId: string,
): Promise<{ token: string; notificationId: string }> {
  const notification = await db.notification_logs.findFirstOrThrow({
    where: {
      user_id: userId,
      template_key: 'auth_reset_password',
      status: 'pending',
    },
    orderBy: { created_at: 'desc' },
  });
  const payload = notification.payload as { reset_url?: string };
  const token = new URL(payload.reset_url as string).searchParams.get('token');

  if (token === null) {
    throw new Error('Expected a password reset token.');
  }

  return { token, notificationId: notification.id };
}

async function adminInviteTokenFor(userId: string): Promise<string> {
  const notification = await db.notification_logs.findFirstOrThrow({
    where: {
      user_id: userId,
      template_key: 'auth_admin_invite',
      status: 'pending',
    },
    orderBy: { created_at: 'desc' },
  });
  const payload = notification.payload as { invite_url?: string };
  const token = new URL(payload.invite_url as string).searchParams.get('token');

  if (token === null) {
    throw new Error('Expected an admin invite token.');
  }

  return token;
}

async function latestOtpFor(
  userId: string,
): Promise<{ otp: string; otpLogId: string; mobile: string }> {
  const notification = await db.notification_logs.findFirstOrThrow({
    where: {
      user_id: userId,
      template_key: 'otp_verification',
      channel: 'whatsapp',
      status: 'pending',
    },
    orderBy: { created_at: 'desc' },
  });
  const payload = notification.payload as { otp?: string };

  if (payload.otp === undefined || notification.entity_ref === null) {
    throw new Error('Expected an OTP notification payload.');
  }

  return {
    otp: payload.otp,
    otpLogId: notification.entity_ref,
    mobile: notification.to_address as string,
  };
}

async function registerVerifiedTeacher(overrides: Record<string, unknown> = {}): Promise<{
  body: ReturnType<typeof teacherBody>;
  userId: string;
  accessToken: string;
  cookie: string;
}> {
  const body = teacherBody(overrides);
  const registration = await request(app).post('/v1/auth/register').send(body).expect(201);
  const userId = registration.body.data.user_id as string;
  remember(userId);

  const { token } = await verificationTokenFor(userId);
  const verified = await request(app)
    .post('/v1/auth/verify-email')
    .set('Origin', origin)
    .send({ token })
    .expect(200);

  return {
    body,
    userId,
    accessToken: verified.body.data.access_token as string,
    cookie: cookiePair(verified.headers['set-cookie']),
  };
}

async function createActiveAdmin(): Promise<{
  userId: string;
  email: string;
  accessToken: string;
}> {
  const email = uniqueEmail('admin');
  const invite = await bootstrapFirstAdmin(email);
  remember(invite.user_id);

  const token = await adminInviteTokenFor(invite.user_id);
  await request(app)
    .post('/v1/auth/invite/accept')
    .send({ token, password: adminPassword })
    .expect(200);

  const login = await request(app)
    .post('/v1/auth/login')
    .set('Origin', origin)
    .send({ email, password: adminPassword })
    .expect(200);

  return {
    userId: invite.user_id,
    email,
    accessToken: login.body.data.access_token as string,
  };
}

describe.runIf(config.DATABASE_URL !== undefined)('auth and legal routes', () => {
  beforeAll(async () => {
    db = getDb();
    const response = await request(app).get('/v1/legal/current').expect(200);
    legal = response.body.data as LegalCurrentResponse;

    const terms = await db.legal_documents.findFirstOrThrow({
      where: { document_type: 'terms', version: legal.terms.version },
    });
    const privacy = await db.legal_documents.findFirstOrThrow({
      where: { document_type: 'privacy', version: legal.privacy.version },
    });
    legalIds = { terms: terms.id, privacy: privacy.id };
    admin = await createActiveAdmin();
  });

  afterAll(async () => {
    for (const userId of createdUserIds) {
      await db.notification_logs.deleteMany({ where: { user_id: userId } });
      await db.otp_logs.deleteMany({ where: { user_id: userId } });
      await db.users.deleteMany({ where: { id: userId } });
    }

    await db.auth_rate_events.deleteMany({});
    await closeDb();
  });

  it('serves the current legal documents', async () => {
    const response = await request(app).get('/v1/legal/current').expect(200);

    expect(response.body).toEqual({
      success: true,
      data: {
        terms: {
          version: legal.terms.version,
          url: legal.terms.url,
          effective_at: legal.terms.effective_at,
          content_hash: legal.terms.content_hash,
        },
        privacy: {
          version: legal.privacy.version,
          url: legal.privacy.url,
          effective_at: legal.privacy.effective_at,
          content_hash: legal.privacy.content_hash,
        },
      },
    });
    expect(response.headers['cache-control']).toBe('public, max-age=300');
  });

  it('registers a teacher with consents, verification evidence and an outbox row', async () => {
    const body = teacherBody();
    const response = await request(app).post('/v1/auth/register').send(body).expect(201);

    expect(response.body).toEqual({
      success: true,
      data: {
        user_id: expect.any(String),
        email: body.email,
        role: 'teacher',
        email_verified: false,
        account_status: 'draft',
      },
    });

    const userId = response.body.data.user_id as string;
    remember(userId);

    const user = await db.users.findUniqueOrThrow({ where: { id: userId } });
    expect(user.email).toBe(body.email);
    expect(user.role).toBe('teacher');
    expect(user.account_status).toBe('draft');
    expect(user.email_verified_at).toBeNull();
    expect(user.password_hash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(response.body)).not.toContain(body.password);

    const teacher = await db.teachers.findUniqueOrThrow({
      where: { user_id: userId },
    });
    expect(teacher.full_name).toBe(body.full_name);
    expect(teacher.teacher_code).toMatch(/^TCH-[0-9A-F]{10}$/);
    expect(teacher.approval_status).toBe('draft');
    expect(teacher.account_status).toBe('inactive');

    const consents = await db.user_consents.findMany({ where: { user_id: userId } });
    expect(consents).toHaveLength(2);
    expect(consents.map((row) => row.legal_document_id).sort()).toEqual(
      [legalIds.terms, legalIds.privacy].sort(),
    );

    const token = await db.auth_tokens.findFirstOrThrow({
      where: { user_id: userId, kind: 'email_verification' },
    });
    expect(token.used_at).toBeNull();
    expect(token.expires_at.getTime()).toBeGreaterThan(Date.now());

    const notification = await db.notification_logs.findFirstOrThrow({
      where: { user_id: userId, template_key: 'auth_verify_email' },
    });
    expect(notification.status).toBe('pending');
    expect(notification.to_address).toBe(body.email);
    expect(notification.entity_ref).toBe(`${userId}:${token.id}`);
    expect(notification.payload).toEqual({
      verification_url: expect.stringContaining('/auth/verify-email?token='),
    });
  });

  it('rejects verify-email without an allowed Origin and then signs the teacher in', async () => {
    const registration = await request(app)
      .post('/v1/auth/register')
      .send(teacherBody())
      .expect(201);

    const userId = registration.body.data.user_id as string;
    remember(userId);

    const notification = await db.notification_logs.findFirstOrThrow({
      where: { user_id: userId, template_key: 'auth_verify_email' },
    });
    const payload = notification.payload as { verification_url?: string };
    expect(payload.verification_url).toBeDefined();

    const token = new URL(payload.verification_url as string).searchParams.get('token');
    expect(token).not.toBeNull();

    const rejected = await request(app).post('/v1/auth/verify-email').send({ token }).expect(403);
    expect(rejected.body.error.code).toBe('FORBIDDEN');

    const response = await request(app)
      .post('/v1/auth/verify-email')
      .set('Origin', origin)
      .send({ token })
      .expect(200);

    expect(response.body.data).toMatchObject({
      token_type: 'Bearer',
      expires_in: 900,
      user: {
        user_id: userId,
        role: 'teacher',
        email_verified: true,
        account_status: 'active',
      },
      next: '/onboarding/teacher',
    });

    const verified = await jwtVerify(response.body.data.access_token, jwtSigningKey(), {
      issuer: 'rbm-api',
      audience: 'rbm-web',
    });
    expect(verified.payload.sub).toBe(userId);

    const cookie = String(response.headers['set-cookie']);
    expect(cookie).toContain('rbm_refresh=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/v1/auth');
    expect(cookie).toContain('Max-Age=2592000');

    const user = await db.users.findUniqueOrThrow({ where: { id: userId } });
    expect(user.account_status).toBe('active');
    expect(user.email_verified_at).not.toBeNull();
    expect(user.last_login_at).not.toBeNull();

    const sessions = await db.auth_sessions.findMany({ where: { user_id: userId } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.revoked_at).toBeNull();

    const replay = await request(app)
      .post('/v1/auth/verify-email')
      .set('Origin', origin)
      .send({ token })
      .expect(400);
    expect(replay.body.error.code).toBe('AUTH_TOKEN_INVALID');
  });

  it('registers a school with its required profile fields', async () => {
    const body = schoolBody();
    const response = await request(app).post('/v1/auth/register').send(body).expect(201);

    const userId = response.body.data.user_id as string;
    remember(userId);

    const school = await db.schools.findUniqueOrThrow({ where: { user_id: userId } });
    expect(school.name).toBe(body.school_name);
    expect(school.contact_person).toBe(body.contact_person);
    expect(school.school_code).toMatch(/^SCH-[0-9A-F]{10}$/);
    expect(school.profile_completed).toBe(false);
    expect(school.approval_status).toBe('draft');
    expect(school.is_active).toBe(true);

    const notification = await db.notification_logs.findFirstOrThrow({
      where: { user_id: userId, template_key: 'auth_verify_email' },
    });
    const notificationPayload = notification.payload as { verification_url?: string };
    const token = new URL(notificationPayload.verification_url as string).searchParams.get('token');

    const verified = await request(app)
      .post('/v1/auth/verify-email')
      .set('Origin', origin)
      .send({ token })
      .expect(200);

    expect(verified.body.data.next).toBe('/onboarding/school');
    expect(verified.body.data.user).toMatchObject({
      user_id: userId,
      role: 'school',
      email_verified: true,
      account_status: 'active',
    });
  });

  it('rejects duplicate email and stale legal versions', async () => {
    const body = teacherBody();
    const first = await request(app).post('/v1/auth/register').send(body).expect(201);
    remember(first.body.data.user_id as string);

    const duplicate = await request(app)
      .post('/v1/auth/register')
      .send({ ...body, mobile: uniqueMobile() })
      .expect(409);
    expect(duplicate.body.error.code).toBe('ALREADY_EXISTS');

    const stale = await request(app)
      .post('/v1/auth/register')
      .send(
        teacherBody({
          consents: {
            terms_version: '2000-01-01',
            privacy_version: legal.privacy.version,
          },
        }),
      )
      .expect(409);
    expect(stale.body.error.code).toBe('LEGAL_VERSION_OUTDATED');
  });

  it('rejects admin self-registration and incomplete teacher fields', async () => {
    const admin = await request(app)
      .post('/v1/auth/register')
      .send({
        email: uniqueEmail('admin'),
        password: 'correct horse battery staple',
        role: 'admin',
        mobile: uniqueMobile(),
        consents: {
          terms_version: legal.terms.version,
          privacy_version: legal.privacy.version,
        },
      })
      .expect(403);
    expect(admin.body.error.code).toBe('ADMIN_SELF_REGISTRATION');

    const missingName = teacherBody({ full_name: undefined });
    const invalid = await request(app).post('/v1/auth/register').send(missingName).expect(400);
    expect(invalid.body.error.fields).toEqual(
      expect.arrayContaining([{ field: 'full_name', issue: 'is required when role is teacher' }]),
    );
  });

  it('logs in, serves the session, rotates refresh tokens, rejects reuse and logs out', async () => {
    const { body, userId, accessToken, cookie: verifiedCookie } = await registerVerifiedTeacher();

    const session = await request(app)
      .get('/v1/auth/session')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(session.body.data).toMatchObject({
      user_id: userId,
      role: 'teacher',
      email: body.email,
      mobile: body.mobile,
      whatsapp_verified: false,
      email_verified: true,
      account_status: 'active',
      profile_completed: false,
    });

    const unauthenticated = await request(app).get('/v1/auth/session').expect(401);
    expect(unauthenticated.body.error.code).toBe('AUTH_INVALID');

    const missingOrigin = await request(app)
      .post('/v1/auth/login')
      .send({ email: body.email, password: body.password })
      .expect(403);
    expect(missingOrigin.body.error.code).toBe('FORBIDDEN');

    const login = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: body.email, password: body.password })
      .expect(200);
    expect(login.body.data).toMatchObject({
      token_type: 'Bearer',
      expires_in: 900,
      user: {
        user_id: userId,
        role: 'teacher',
        email: body.email,
        email_verified: true,
      },
    });
    const loginCookie = cookiePair(login.headers['set-cookie']);
    expect(String(login.headers['set-cookie'])).toContain('rbm_refresh=');

    const loginSession = await db.auth_sessions.findFirstOrThrow({
      where: { refresh_token_hash: hashToken(cookieToken(loginCookie)) },
    });
    expect(loginSession.revoked_at).toBeNull();

    const refreshWithoutOrigin = await request(app)
      .post('/v1/auth/refresh')
      .set('Cookie', loginCookie)
      .expect(403);
    expect(refreshWithoutOrigin.body.error.code).toBe('FORBIDDEN');

    const refreshWithoutCookie = await request(app)
      .post('/v1/auth/refresh')
      .set('Origin', origin)
      .expect(401);
    expect(refreshWithoutCookie.body.error.code).toBe('AUTH_INVALID');

    const refreshed = await request(app)
      .post('/v1/auth/refresh')
      .set('Origin', origin)
      .set('Cookie', loginCookie)
      .expect(200);
    expect(refreshed.body.data).toMatchObject({ token_type: 'Bearer', expires_in: 900 });
    const refreshedCookie = cookiePair(refreshed.headers['set-cookie']);
    expect(cookieToken(refreshedCookie)).not.toBe(cookieToken(loginCookie));

    const rotatedSession = await db.auth_sessions.findFirstOrThrow({
      where: { refresh_token_hash: hashToken(cookieToken(loginCookie)) },
    });
    expect(rotatedSession.revoked_at).not.toBeNull();
    expect(rotatedSession.replaced_by_session_id).not.toBeNull();

    const replacementSession = await db.auth_sessions.findFirstOrThrow({
      where: { refresh_token_hash: hashToken(cookieToken(refreshedCookie)) },
    });
    expect(replacementSession.family_id).toBe(rotatedSession.family_id);
    expect(replacementSession.expires_at.getTime()).toBe(rotatedSession.expires_at.getTime());

    const replay = await request(app)
      .post('/v1/auth/refresh')
      .set('Origin', origin)
      .set('Cookie', loginCookie)
      .expect(401);
    expect(replay.body.error.code).toBe('AUTH_INVALID');

    const familySessions = await db.auth_sessions.findMany({
      where: { family_id: rotatedSession.family_id },
    });
    expect(familySessions.every((row) => row.revoked_at !== null)).toBe(true);

    const afterReuse = await request(app)
      .post('/v1/auth/refresh')
      .set('Origin', origin)
      .set('Cookie', refreshedCookie)
      .expect(401);
    expect(afterReuse.body.error.code).toBe('AUTH_INVALID');

    const secondLogin = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: body.email, password: body.password })
      .expect(200);
    const secondCookie = cookiePair(secondLogin.headers['set-cookie']);
    const secondSession = await db.auth_sessions.findFirstOrThrow({
      where: { refresh_token_hash: hashToken(cookieToken(secondCookie)) },
    });

    const logout = await request(app)
      .post('/v1/auth/logout')
      .set('Origin', origin)
      .set('Cookie', secondCookie)
      .expect(204);
    expect(String(logout.headers['set-cookie'])).toContain('rbm_refresh=');
    expect(
      await db.auth_sessions.count({
        where: { family_id: secondSession.family_id, revoked_at: null },
      }),
    ).toBe(0);

    await request(app)
      .post('/v1/auth/logout')
      .set('Origin', origin)
      .set('Cookie', secondCookie)
      .expect(204);
    await request(app).post('/v1/auth/logout').set('Origin', origin).expect(204);

    await db.users.update({
      where: { id: userId },
      data: { account_status: 'suspended' },
    });
    const suspended = await request(app)
      .get('/v1/auth/session')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(403);
    expect(suspended.body.error.code).toBe('ACCOUNT_SUSPENDED');

    const unusedVerifiedCookie = await request(app)
      .post('/v1/auth/refresh')
      .set('Origin', origin)
      .set('Cookie', verifiedCookie)
      .expect(401);
    expect(unusedVerifiedCookie.body.error.code).toBe('AUTH_INVALID');
  });

  it('refuses unverified and locked accounts without confirming unknown emails', async () => {
    const body = teacherBody();
    const registration = await request(app).post('/v1/auth/register').send(body).expect(201);
    remember(registration.body.data.user_id as string);

    const unknown = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: uniqueEmail('missing'), password: body.password })
      .expect(401);
    expect(unknown.body.error.code).toBe('INVALID_CREDENTIALS');

    const unverified = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: body.email, password: body.password })
      .expect(403);
    expect(unverified.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const failed = await request(app)
        .post('/v1/auth/login')
        .set('Origin', origin)
        .send({ email: body.email, password: 'wrong password' })
        .expect(401);
      expect(failed.body.error.code).toBe('INVALID_CREDENTIALS');
    }

    const locked = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: body.email, password: 'wrong password' })
      .expect(429);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);

    const correctWhileLocked = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: body.email, password: body.password })
      .expect(429);
    expect(correctWhileLocked.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('resends verification, invalidates old links and enforces the resend limit', async () => {
    const body = teacherBody();
    const registration = await request(app).post('/v1/auth/register').send(body).expect(201);
    const userId = registration.body.data.user_id as string;
    remember(userId);

    const old = await verificationTokenFor(userId);
    const firstResend = await request(app)
      .post('/v1/auth/resend-verification')
      .send({ email: body.email })
      .expect(200);
    expect(firstResend.body.data).toEqual({ sent: true });

    const oldToken = await db.auth_tokens.findFirstOrThrow({
      where: { user_id: userId, kind: 'email_verification', token_hash: { not: '' } },
      orderBy: { created_at: 'asc' },
    });
    expect(oldToken.used_at).not.toBeNull();

    const oldNotification = await db.notification_logs.findUniqueOrThrow({
      where: { id: old.notificationId },
    });
    expect(oldNotification.status).toBe('cancelled');

    const replacement = await verificationTokenFor(userId);
    expect(replacement.token).not.toBe(old.token);

    const oldLink = await request(app)
      .post('/v1/auth/verify-email')
      .set('Origin', origin)
      .send({ token: old.token })
      .expect(400);
    expect(oldLink.body.error.code).toBe('AUTH_TOKEN_INVALID');

    await request(app)
      .post('/v1/auth/verify-email')
      .set('Origin', origin)
      .send({ token: replacement.token })
      .expect(200);
    const sentNotification = await db.notification_logs.findUniqueOrThrow({
      where: { id: replacement.notificationId },
    });
    expect(sentNotification.status).toBe('cancelled');

    const rateLimitedBody = teacherBody();
    const rateLimited = await request(app)
      .post('/v1/auth/register')
      .send(rateLimitedBody)
      .expect(201);
    remember(rateLimited.body.data.user_id as string);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await request(app)
        .post('/v1/auth/resend-verification')
        .send({ email: rateLimitedBody.email })
        .expect(200);
      expect(response.body.data).toEqual({ sent: true });
    }

    const limited = await request(app)
      .post('/v1/auth/resend-verification')
      .send({ email: rateLimitedBody.email })
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);

    const unknown = await request(app)
      .post('/v1/auth/resend-verification')
      .send({ email: uniqueEmail('missing') })
      .expect(200);
    expect(unknown.body.data).toEqual({ sent: true });
  });

  it('requests a password reset generically and enforces the per-email limit', async () => {
    const { body, userId } = await registerVerifiedTeacher();

    const unknown = await request(app)
      .post('/v1/auth/forgot-password')
      .send({ email: uniqueEmail('missing') })
      .expect(200);
    expect(unknown.body.data).toEqual({ sent: true });

    const first = await request(app)
      .post('/v1/auth/forgot-password')
      .send({ email: body.email })
      .expect(200);
    expect(first.body.data).toEqual({ sent: true });

    const token = await db.auth_tokens.findFirstOrThrow({
      where: { user_id: userId, kind: 'password_reset' },
      orderBy: { created_at: 'desc' },
    });
    expect(token.used_at).toBeNull();
    expect(token.expires_at.getTime()).toBeGreaterThan(Date.now());

    const notification = await db.notification_logs.findFirstOrThrow({
      where: {
        user_id: userId,
        template_key: 'auth_reset_password',
        status: 'pending',
      },
    });
    expect(notification.to_address).toBe(body.email);
    expect(notification.entity_ref).toBe(`${userId}:${token.id}`);
    expect(notification.payload).toEqual({
      reset_url: expect.stringContaining('/auth/reset-password?token='),
    });

    await request(app).post('/v1/auth/forgot-password').send({ email: body.email }).expect(200);
    await request(app).post('/v1/auth/forgot-password').send({ email: body.email }).expect(200);

    const limited = await request(app)
      .post('/v1/auth/forgot-password')
      .send({ email: body.email })
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);

    const unverifiedBody = teacherBody();
    const registration = await request(app)
      .post('/v1/auth/register')
      .send(unverifiedBody)
      .expect(201);
    remember(registration.body.data.user_id as string);

    const unverified = await request(app)
      .post('/v1/auth/forgot-password')
      .send({ email: unverifiedBody.email })
      .expect(200);
    expect(unverified.body.data).toEqual({ sent: true });
    expect(
      await db.auth_tokens.count({
        where: {
          user_id: registration.body.data.user_id as string,
          kind: 'password_reset',
        },
      }),
    ).toBe(0);
  });

  it('resets a password once, revokes sessions and invalidates the link', async () => {
    const { body, userId } = await registerVerifiedTeacher();

    await request(app).post('/v1/auth/forgot-password').send({ email: body.email }).expect(200);
    const { token } = await passwordResetTokenFor(userId);

    const reset = await request(app)
      .post('/v1/auth/reset-password')
      .set('Origin', origin)
      .send({ token, new_password: 'a brand new passphrase' })
      .expect(200);
    expect(reset.body.data).toEqual({ password_changed: true });
    expect(String(reset.headers['set-cookie'])).toContain('rbm_refresh=');

    const user = await db.users.findUniqueOrThrow({ where: { id: userId } });
    expect(user.password_changed_at).not.toBeNull();
    expect(await verifyPassword(user.password_hash as string, 'a brand new passphrase')).toBe(true);
    expect(await db.auth_sessions.count({ where: { user_id: userId, revoked_at: null } })).toBe(0);

    const replay = await request(app)
      .post('/v1/auth/reset-password')
      .set('Origin', origin)
      .send({ token, new_password: 'another brand new passphrase' })
      .expect(400);
    expect(replay.body.error.code).toBe('AUTH_TOKEN_INVALID');

    const oldPassword = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: body.email, password: body.password })
      .expect(401);
    expect(oldPassword.body.error.code).toBe('INVALID_CREDENTIALS');

    await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: body.email, password: 'a brand new passphrase' })
      .expect(200);
  });

  it('rejects an expired password reset token', async () => {
    const { body, userId } = await registerVerifiedTeacher();

    await request(app).post('/v1/auth/forgot-password').send({ email: body.email }).expect(200);
    const { token } = await passwordResetTokenFor(userId);

    await db.auth_tokens.updateMany({
      where: { user_id: userId, kind: 'password_reset', used_at: null },
      data: { expires_at: new Date(Date.now() - 1_000) },
    });

    const expired = await request(app)
      .post('/v1/auth/reset-password')
      .set('Origin', origin)
      .send({ token, new_password: 'a brand new passphrase' })
      .expect(400);
    expect(expired.body.error.code).toBe('AUTH_TOKEN_EXPIRED');
  });

  it('changes the password, requires the current password and revokes sessions', async () => {
    const { body, userId, accessToken } = await registerVerifiedTeacher();

    const anonymous = await request(app)
      .post('/v1/auth/change-password')
      .send({ current_password: body.password, new_password: 'a brand new passphrase' })
      .expect(401);
    expect(anonymous.body.error.code).toBe('AUTH_INVALID');

    const wrong = await request(app)
      .post('/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ current_password: 'wrong password', new_password: 'a brand new passphrase' })
      .expect(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');

    const same = await request(app)
      .post('/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ current_password: body.password, new_password: body.password })
      .expect(400);
    expect(same.body.error.code).toBe('VALIDATION_ERROR');

    const changed = await request(app)
      .post('/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ current_password: body.password, new_password: 'a brand new passphrase' })
      .expect(200);
    expect(changed.body.data).toEqual({ password_changed: true });
    expect(String(changed.headers['set-cookie'])).toContain('rbm_refresh=');

    expect(await db.auth_sessions.count({ where: { user_id: userId, revoked_at: null } })).toBe(0);

    const oldPassword = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: body.email, password: body.password })
      .expect(401);
    expect(oldPassword.body.error.code).toBe('INVALID_CREDENTIALS');

    await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: body.email, password: 'a brand new passphrase' })
      .expect(200);
  });

  it('invites an admin, rejects duplicates and non-admins, and accepts the invite once', async () => {
    const teacher = await registerVerifiedTeacher();

    const forbidden = await request(app)
      .post('/v1/admin/invites')
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ email: uniqueEmail('invitee') })
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const email = uniqueEmail('invitee');
    const created = await request(app)
      .post('/v1/admin/invites')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ email })
      .expect(201);

    expect(created.body.data).toMatchObject({
      email,
      role: 'admin',
      account_status: 'inactive',
    });
    const inviteUserId = created.body.data.user_id as string;
    remember(inviteUserId);
    expect(new Date(created.body.data.invite_expires_at).getTime()).toBeGreaterThan(Date.now());

    const inviteRecord = await db.auth_tokens.findFirstOrThrow({
      where: { user_id: inviteUserId, kind: 'admin_invite' },
    });
    expect(inviteRecord.used_at).toBeNull();
    expect(inviteRecord.expires_at.getTime()).toBeGreaterThan(Date.now());

    const duplicate = await request(app)
      .post('/v1/admin/invites')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ email })
      .expect(409);
    expect(duplicate.body.error.code).toBe('ALREADY_EXISTS');

    await expect(bootstrapFirstAdmin(uniqueEmail('admin'))).rejects.toMatchObject({
      code: 'ALREADY_EXISTS',
    });

    const token = await adminInviteTokenFor(inviteUserId);
    const accepted = await request(app)
      .post('/v1/auth/invite/accept')
      .send({ token, password: 'new admin passphrase' })
      .expect(200);
    expect(accepted.body.data).toEqual({
      user_id: inviteUserId,
      email,
      role: 'admin',
      account_status: 'active',
    });

    const replay = await request(app)
      .post('/v1/auth/invite/accept')
      .send({ token, password: 'new admin passphrase' })
      .expect(400);
    expect(replay.body.error.code).toBe('AUTH_TOKEN_INVALID');

    await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email, password: 'new admin passphrase' })
      .expect(200);
  });

  it('rejects an expired admin invite token', async () => {
    const email = uniqueEmail('invitee');
    const created = await request(app)
      .post('/v1/admin/invites')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ email })
      .expect(201);
    const inviteUserId = created.body.data.user_id as string;
    remember(inviteUserId);

    const token = await adminInviteTokenFor(inviteUserId);
    await db.auth_tokens.updateMany({
      where: { user_id: inviteUserId, kind: 'admin_invite', used_at: null },
      data: { expires_at: new Date(Date.now() - 1_000) },
    });

    const expired = await request(app)
      .post('/v1/auth/invite/accept')
      .send({ token, password: 'expired admin passphrase' })
      .expect(400);
    expect(expired.body.error.code).toBe('AUTH_TOKEN_EXPIRED');
  });

  it('bans and unbans a teacher, revoking sessions and refusing non-teachers', async () => {
    const teacher = await registerVerifiedTeacher();

    const notAdmin = await request(app)
      .post(`/v1/admin/users/${teacher.userId}/ban`)
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send({ ban: true, reason: 'test' })
      .expect(403);
    expect(notAdmin.body.error.code).toBe('FORBIDDEN');

    const missingReason = await request(app)
      .post(`/v1/admin/users/${teacher.userId}/ban`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ ban: true })
      .expect(400);
    expect(missingReason.body.error.code).toBe('VALIDATION_ERROR');

    const banned = await request(app)
      .post(`/v1/admin/users/${teacher.userId}/ban`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ ban: true, reason: 'Three strikes' })
      .expect(200);
    expect(banned.body.data).toEqual({
      user_id: teacher.userId,
      role: 'teacher',
      account_status: 'suspended',
      is_banned: true,
    });

    const bannedUser = await db.users.findUniqueOrThrow({ where: { id: teacher.userId } });
    expect(bannedUser.account_status).toBe('suspended');

    const bannedProfile = await db.teachers.findUniqueOrThrow({
      where: { user_id: teacher.userId },
    });
    expect(bannedProfile.is_banned).toBe(true);
    expect(bannedProfile.account_status).toBe('suspended');
    expect(bannedProfile.banned_at).not.toBeNull();
    expect(
      await db.auth_sessions.count({ where: { user_id: teacher.userId, revoked_at: null } }),
    ).toBe(0);

    const suspendedLogin = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: teacher.body.email, password: teacher.body.password })
      .expect(403);
    expect(suspendedLogin.body.error.code).toBe('ACCOUNT_SUSPENDED');

    const unbanned = await request(app)
      .post(`/v1/admin/users/${teacher.userId}/ban`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ ban: false })
      .expect(200);
    expect(unbanned.body.data).toEqual({
      user_id: teacher.userId,
      role: 'teacher',
      account_status: 'active',
      is_banned: false,
    });

    expect(
      await db.auth_sessions.count({ where: { user_id: teacher.userId, revoked_at: null } }),
    ).toBe(0);

    await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: teacher.body.email, password: teacher.body.password })
      .expect(200);

    const missing = await request(app)
      .post('/v1/admin/users/00000000-0000-4000-8000-0000000000ff/ban')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ ban: false })
      .expect(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');

    const school = await request(app).post('/v1/auth/register').send(schoolBody()).expect(201);
    const schoolUserId = school.body.data.user_id as string;
    remember(schoolUserId);

    const schoolBan = await request(app)
      .post(`/v1/admin/users/${schoolUserId}/ban`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({ ban: true, reason: 'Not a teacher' })
      .expect(404);
    expect(schoolBan.body.error.code).toBe('NOT_FOUND');
  });

  it('drains pending email notifications through the configured sender', async () => {
    const body = teacherBody();
    const registration = await request(app).post('/v1/auth/register').send(body).expect(201);
    const userId = registration.body.data.user_id as string;
    remember(userId);

    const notification = await db.notification_logs.findFirstOrThrow({
      where: {
        user_id: userId,
        template_key: 'auth_verify_email',
        status: 'pending',
      },
    });
    const deliveries: OutboxEmail[] = [];
    const result = await drainOutbox({
      batchSize: 100,
      sender: async (email) => {
        deliveries.push(email);
        return { id: 'resend-test-id' };
      },
    });

    expect(result.skipped).toBe(false);
    expect(result.sent).toBeGreaterThan(0);

    const sent = await db.notification_logs.findUniqueOrThrow({
      where: { id: notification.id },
    });
    expect(sent.status).toBe('sent');
    expect(sent.attempts).toBe(1);
    expect(sent.provider_ref).toBe('resend-test-id');
    expect(sent.sent_at).not.toBeNull();

    const delivery = deliveries.find((email) => email.to === body.email);
    expect(delivery).toBeDefined();
    expect(delivery?.subject).toContain('Verify your RBMTutorHire email');
    expect(delivery?.html).toContain('/auth/verify-email?token=');
    expect(delivery?.html).not.toContain('{{');
    expect(delivery?.idempotencyKey).toBe(notification.id);
  });

  it('enqueues a WhatsApp OTP and enforces the resend cooldown', async () => {
    const { body, userId, accessToken } = await registerVerifiedTeacher();
    const authorization = `Bearer ${accessToken}`;

    const forbidden = await request(app)
      .post('/v1/auth/resend-otp')
      .set('Authorization', authorization)
      .send({ channel: 'whatsapp', mobile: uniqueMobile() })
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const sent = await request(app)
      .post('/v1/auth/resend-otp')
      .set('Authorization', authorization)
      .send({ channel: 'whatsapp', mobile: body.mobile })
      .expect(200);
    expect(sent.body).toEqual({
      success: true,
      data: { channel: 'whatsapp', sent: true, expires_in: 600 },
    });

    const issued = await db.otp_logs.findFirstOrThrow({
      where: { user_id: userId, kind: 'issued' },
      orderBy: { created_at: 'desc' },
    });
    expect(issued.otp_hash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{64}$/);

    const notification = await db.notification_logs.findFirstOrThrow({
      where: { entity_ref: issued.id },
    });
    expect(notification.channel).toBe('whatsapp');
    expect(notification.template_key).toBe('otp_verification');
    expect(notification.to_address).toBe(body.mobile);
    expect(notification.payload).toMatchObject({ otp: expect.stringMatching(/^\d{6}$/) });
    expect(JSON.stringify(notification.payload)).not.toContain(issued.otp_hash);

    const again = await request(app)
      .post('/v1/auth/resend-otp')
      .set('Authorization', authorization)
      .send({ channel: 'whatsapp', mobile: body.mobile })
      .expect(429);
    expect(again.body.error.code).toBe('RATE_LIMITED');
  });

  it('verifies the OTP and rejects an incorrect code', async () => {
    const { body, userId, accessToken } = await registerVerifiedTeacher();
    const authorization = `Bearer ${accessToken}`;

    await request(app)
      .post('/v1/auth/resend-otp')
      .set('Authorization', authorization)
      .send({ channel: 'whatsapp', mobile: body.mobile })
      .expect(200);

    const { otp } = await latestOtpFor(userId);
    const wrongOtp = otp === '000000' ? '111111' : '000000';

    const wrong = await request(app)
      .post('/v1/auth/verify-mobile')
      .set('Authorization', authorization)
      .send({ mobile: body.mobile, otp: wrongOtp })
      .expect(400);
    expect(wrong.body.error.code).toBe('OTP_INVALID');

    const attempts = await db.otp_logs.count({
      where: { user_id: userId, kind: 'verify_attempt' },
    });
    expect(attempts).toBe(1);

    const verified = await request(app)
      .post('/v1/auth/verify-mobile')
      .set('Authorization', authorization)
      .send({ mobile: body.mobile, otp })
      .expect(200);
    expect(verified.body).toEqual({ success: true, data: { whatsapp_verified: true } });

    const user = await db.users.findUniqueOrThrow({
      where: { id: userId },
      select: { whatsapp_verified: true },
    });
    expect(user.whatsapp_verified).toBe(true);
  });

  it('changes mobile only after verifying the pending number and revokes other sessions', async () => {
    const { body, userId, accessToken, cookie } = await registerVerifiedTeacher();
    const authorization = `Bearer ${accessToken}`;
    const newMobile = uniqueMobile();

    const secondLogin = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email: body.email, password: body.password })
      .expect(200);
    const secondCookie = cookiePair(secondLogin.headers['set-cookie']);

    const change = await request(app)
      .post('/v1/auth/change-mobile')
      .set('Authorization', authorization)
      .send({ mobile: newMobile })
      .expect(200);

    expect(change.body.data).toEqual({
      pending_mobile: newMobile,
      otp_sent: true,
      expires_in: 600,
    });

    const before = await db.users.findUniqueOrThrow({ where: { id: userId } });
    expect(before.mobile).toBe(body.mobile);
    expect(before.pending_mobile).toBe(newMobile);

    const { otp } = await latestOtpFor(userId);

    await request(app)
      .post('/v1/auth/verify-mobile')
      .set('Authorization', authorization)
      .set('Cookie', cookie)
      .send({ mobile: newMobile, otp })
      .expect(200);

    const after = await db.users.findUniqueOrThrow({ where: { id: userId } });
    expect(after.mobile).toBe(newMobile);
    expect(after.pending_mobile).toBeNull();
    expect(after.whatsapp_verified).toBe(true);

    const currentFamily = await db.auth_sessions.findFirstOrThrow({
      where: { refresh_token_hash: hashToken(cookieToken(cookie)) },
      select: { family_id: true },
    });
    const otherFamily = await db.auth_sessions.findFirstOrThrow({
      where: { refresh_token_hash: hashToken(cookieToken(secondCookie)) },
      select: { family_id: true },
    });

    expect(
      await db.auth_sessions.count({
        where: { family_id: currentFamily.family_id, revoked_at: null },
      }),
    ).toBeGreaterThan(0);
    expect(
      await db.auth_sessions.count({
        where: { family_id: otherFamily.family_id, revoked_at: null },
      }),
    ).toBe(0);
  });

  it('rejects an expired OTP', async () => {
    const { body, userId, accessToken } = await registerVerifiedTeacher();
    const authorization = `Bearer ${accessToken}`;

    await request(app)
      .post('/v1/auth/resend-otp')
      .set('Authorization', authorization)
      .send({ channel: 'whatsapp', mobile: body.mobile })
      .expect(200);

    const { otp, otpLogId } = await latestOtpFor(userId);
    await db.otp_logs.update({
      where: { id: otpLogId },
      data: { expires_at: new Date(Date.now() - 1000) },
    });

    const expired = await request(app)
      .post('/v1/auth/verify-mobile')
      .set('Authorization', authorization)
      .send({ mobile: body.mobile, otp })
      .expect(400);
    expect(expired.body.error.code).toBe('OTP_EXPIRED');
  });

  it('rate limits OTP attempts and invalidates the outstanding code', async () => {
    const { body, userId, accessToken } = await registerVerifiedTeacher();
    const authorization = `Bearer ${accessToken}`;

    await request(app)
      .post('/v1/auth/resend-otp')
      .set('Authorization', authorization)
      .send({ channel: 'whatsapp', mobile: body.mobile })
      .expect(200);

    const { otp, otpLogId } = await latestOtpFor(userId);
    const wrongOtp = otp === '000000' ? '111111' : '000000';

    for (let attempt = 0; attempt < 2; attempt += 1) {
      await request(app)
        .post('/v1/auth/verify-mobile')
        .set('Authorization', authorization)
        .send({ mobile: body.mobile, otp: wrongOtp })
        .expect(400);
    }

    const limited = await request(app)
      .post('/v1/auth/verify-mobile')
      .set('Authorization', authorization)
      .send({ mobile: body.mobile, otp })
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');

    const issued = await db.otp_logs.findUniqueOrThrow({ where: { id: otpLogId } });
    expect(issued.verified).toBe(false);
    expect(issued.expires_at?.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('rate limits registration per IP', async () => {
    const sourceIp = randomTestIp();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const registration = await supertest(app)
        .post('/v1/auth/register')
        .set('X-Forwarded-For', sourceIp)
        .send(teacherBody())
        .expect(201);
      remember(registration.body.data.user_id as string);
    }

    const limited = await supertest(app)
      .post('/v1/auth/register')
      .set('X-Forwarded-For', sourceIp)
      .send(teacherBody())
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('rate limits login attempts per IP and per email', async () => {
    const sourceIp = randomTestIp();

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await supertest(app)
        .post('/v1/auth/login')
        .set('Origin', origin)
        .set('X-Forwarded-For', sourceIp)
        .send({ email: uniqueEmail('login-ip'), password: 'wrong password' })
        .expect(401);
    }

    const ipLimited = await supertest(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .set('X-Forwarded-For', sourceIp)
      .send({ email: uniqueEmail('login-ip'), password: 'wrong password' })
      .expect(429);
    expect(ipLimited.body.error.code).toBe('RATE_LIMITED');

    const email = uniqueEmail('login-email');

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await request(app)
        .post('/v1/auth/login')
        .set('Origin', origin)
        .send({ email, password: 'wrong password' })
        .expect(401);
    }

    const emailLimited = await request(app)
      .post('/v1/auth/login')
      .set('Origin', origin)
      .send({ email, password: 'wrong password' })
      .expect(429);
    expect(emailLimited.body.error.code).toBe('RATE_LIMITED');
  });

  it('rate limits verify-email, reset-password and invite accept per IP', async () => {
    const endpoints = [
      { path: '/v1/auth/verify-email', body: { token: 'invalid-token' }, needsOrigin: true },
      {
        path: '/v1/auth/reset-password',
        body: { token: 'invalid-token', new_password: 'replacement passphrase' },
        needsOrigin: false,
      },
      {
        path: '/v1/auth/invite/accept',
        body: { token: 'invalid-token', password: 'replacement passphrase' },
        needsOrigin: false,
      },
    ];

    for (const endpoint of endpoints) {
      const sourceIp = randomTestIp();

      for (let attempt = 0; attempt < 10; attempt += 1) {
        const pending = supertest(app).post(endpoint.path).set('X-Forwarded-For', sourceIp);

        if (endpoint.needsOrigin) {
          pending.set('Origin', origin);
        }

        const response = await pending.send(endpoint.body).expect(400);
        expect(response.body.error.code).toBe('AUTH_TOKEN_INVALID');
      }

      const limitedRequest = supertest(app).post(endpoint.path).set('X-Forwarded-For', sourceIp);

      if (endpoint.needsOrigin) {
        limitedRequest.set('Origin', origin);
      }

      const limited = await limitedRequest.send(endpoint.body).expect(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
    }
  });

  it('rate limits change-password per user', async () => {
    const { accessToken } = await registerVerifiedTeacher();
    const authorization = `Bearer ${accessToken}`;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app)
        .post('/v1/auth/change-password')
        .set('Authorization', authorization)
        .send({ current_password: 'wrong password', new_password: 'replacement passphrase' })
        .expect(401);
    }

    const limited = await request(app)
      .post('/v1/auth/change-password')
      .set('Authorization', authorization)
      .send({ current_password: 'wrong password', new_password: 'replacement passphrase' })
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('rate limits refresh per session family', async () => {
    const { userId, cookie } = await registerVerifiedTeacher();
    const session = await db.auth_sessions.findFirstOrThrow({
      where: { user_id: userId, revoked_at: null },
      select: { family_id: true },
    });

    await db.auth_rate_events.createMany({
      data: Array.from({ length: 60 }, () => ({
        scope: 'auth.refresh.family',
        key: session.family_id,
        created_at: new Date(),
      })),
    });

    const limited = await request(app)
      .post('/v1/auth/refresh')
      .set('Origin', origin)
      .set('Cookie', cookie)
      .expect(429);
    expect(limited.body.error.code).toBe('RATE_LIMITED');
  });

  it('runs the hourly cleanup with the internal token', async () => {
    const { userId } = await registerVerifiedTeacher();
    const old = new Date(Date.now() - 49 * 60 * 60 * 1000);
    const oldOtp = await db.otp_logs.create({
      data: {
        user_id: userId,
        channel: 'whatsapp',
        kind: 'issued',
        otp_hash: 'salt:hash',
        expires_at: old,
        verified: false,
        created_at: old,
      },
    });
    const oldToken = await db.auth_tokens.create({
      data: {
        user_id: userId,
        kind: 'password_reset',
        token_hash: hashToken(`old-${userId}`),
        expires_at: old,
        used_at: old,
      },
    });

    const forbidden = await request(app).post('/v1/internal/jobs/hourly').expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const first = await request(app)
      .post('/v1/internal/jobs/hourly')
      .set('X-Internal-Token', internalJobToken())
      .expect(200);
    expect(first.body.data.job).toBe('hourly');
    expect(first.body.data.counts.otp_deleted).toBeGreaterThanOrEqual(1);
    expect(first.body.data.counts.auth_tokens_deleted).toBeGreaterThanOrEqual(1);

    await expect(db.otp_logs.findUnique({ where: { id: oldOtp.id } })).resolves.toBeNull();
    await expect(db.auth_tokens.findUnique({ where: { id: oldToken.id } })).resolves.toBeNull();

    const second = await request(app)
      .post('/v1/internal/jobs/hourly')
      .set('X-Internal-Token', internalJobToken())
      .expect(200);
    expect(second.body.data.counts.otp_deleted).toBe(0);
  });
});
