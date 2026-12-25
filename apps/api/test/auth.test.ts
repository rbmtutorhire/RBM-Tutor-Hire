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
import type { ResolvedEmailDeliverySettings } from '../src/services/email-delivery-settings.js';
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
    put: (url: string) => agent.put(url).set('X-Forwarded-For', sourceIp),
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
    .send({
      token,
      password: adminPassword,
      full_name: 'Bootstrap Admin',
      mobile: uniqueMobile(),
    })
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
    const role = await db.admin_roles.findUniqueOrThrow({ where: { builtin_key: 'admin' } });
    const inviteBody = {
      email: uniqueEmail('invitee'),
      full_name: 'Invited Admin',
      mobile: uniqueMobile(),
      admin_role_id: role.id,
    };

    const forbidden = await request(app)
      .post('/v1/admin/invites')
      .set('Authorization', `Bearer ${teacher.accessToken}`)
      .send(inviteBody)
      .expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');

    const email = inviteBody.email;
    const created = await request(app)
      .post('/v1/admin/invites')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send(inviteBody)
      .expect(201);

    expect(created.body.data).toMatchObject({
      email,
      role: 'admin',
      account_status: 'inactive',
      full_name: 'Invited Admin',
      admin_role_id: role.id,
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
      .send({ ...inviteBody, mobile: uniqueMobile() })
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
    const role = await db.admin_roles.findUniqueOrThrow({ where: { builtin_key: 'admin' } });
    const created = await request(app)
      .post('/v1/admin/invites')
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .send({
        email,
        full_name: 'Expired Invite Admin',
        mobile: uniqueMobile(),
        admin_role_id: role.id,
      })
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

  it('manages admin-only global email delivery settings and encrypts credentials', async () => {
    const authorization = `Bearer ${admin.accessToken}`;
    const previousSettings = await db.email_delivery_settings.findUnique({
      where: { id: 1 },
    });
    const previousResendKey = config.RESEND_API_KEY;
    const previousFrom = config.EMAIL_FROM;

    try {
      config.RESEND_API_KEY = undefined;
      config.EMAIL_FROM = undefined;
      await db.email_delivery_settings.deleteMany({ where: { id: 1 } });
      const teacher = await registerVerifiedTeacher();

      await request(app)
        .get('/v1/admin/email-delivery-settings')
        .set('Authorization', `Bearer ${teacher.accessToken}`)
        .expect(403);
      await request(app)
        .put('/v1/admin/email-delivery-settings')
        .set('Authorization', `Bearer ${teacher.accessToken}`)
        .send({ provider: 'resend' })
        .expect(403);

      const initial = await request(app)
        .get('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .expect(200);
      expect(initial.body.data).toEqual({
        provider: 'resend',
        from_address: null,
        resend_api_key: { configured: false, masked: null },
        ses_region: null,
        ses_access_key_id: { configured: false, masked: null },
        ses_secret_access_key: { configured: false, masked: null },
        is_configured: false,
        sources: {
          provider: 'default',
          from_address: 'default',
          resend_api_key: 'default',
          ses_region: 'default',
          ses_access_key_id: 'default',
          ses_secret_access_key: 'default',
        },
        updated_at: null,
      });

      const invalidProvider = await request(app)
        .put('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .send({ provider: 'postmark' })
        .expect(400);
      expect(invalidProvider.body.error.code).toBe('VALIDATION_ERROR');

      const invalidKey = await request(app)
        .put('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .send({ provider: 'resend', resend_api_key: '   ' })
        .expect(400);
      expect(invalidKey.body.error.code).toBe('VALIDATION_ERROR');

      const resendKey = 're_test_secret_1234';
      const sesAccessKey = 'AKIAEXAMPLE1234';
      const sesSecret = 'ses-secret-5678';
      const updated = await request(app)
        .put('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .send({
          provider: 'resend',
          from_address: '  RBMTutorHire <mail@example.com>  ',
          resend_api_key: resendKey,
          ses_region: ' ap-south-1 ',
          ses_access_key_id: sesAccessKey,
          ses_secret_access_key: sesSecret,
        })
        .expect(200);

      expect(updated.body.data).toMatchObject({
        provider: 'resend',
        from_address: 'RBMTutorHire <mail@example.com>',
        resend_api_key: { configured: true, masked: '.1234' },
        ses_region: 'ap-south-1',
        ses_access_key_id: { configured: true, masked: '.1234' },
        ses_secret_access_key: { configured: true, masked: '.5678' },
        is_configured: true,
        sources: {
          provider: 'settings',
          from_address: 'settings',
          resend_api_key: 'settings',
          ses_region: 'settings',
          ses_access_key_id: 'settings',
          ses_secret_access_key: 'settings',
        },
      });
      expect(updated.body.data.updated_at).toEqual(expect.any(String));
      expect(JSON.stringify(updated.body)).not.toContain(resendKey);
      expect(JSON.stringify(updated.body)).not.toContain(sesAccessKey);
      expect(JSON.stringify(updated.body)).not.toContain(sesSecret);

      const row = await db.email_delivery_settings.findUniqueOrThrow({ where: { id: 1 } });
      expect(row.updated_by).toBe(admin.userId);
      for (const value of [
        row.resend_api_key,
        row.ses_access_key_id,
        row.ses_secret_access_key,
      ]) {
        expect(value).not.toBeNull();
        expect(value).toMatch(/^enc:v1:/);
      }
      expect(row.resend_api_key).not.toContain(resendKey);
      expect(row.ses_access_key_id).not.toContain(sesAccessKey);
      expect(row.ses_secret_access_key).not.toContain(sesSecret);

      const switched = await request(app)
        .put('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .send({ provider: 'ses' })
        .expect(200);
      expect(switched.body.data).toMatchObject({
        provider: 'ses',
        from_address: 'RBMTutorHire <mail@example.com>',
        resend_api_key: { configured: true, masked: '.1234' },
        ses_region: 'ap-south-1',
        ses_access_key_id: { configured: true, masked: '.1234' },
        ses_secret_access_key: { configured: true, masked: '.5678' },
        is_configured: true,
      });

      const cleared = await request(app)
        .put('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .send({ provider: 'ses', resend_api_key: null })
        .expect(200);
      expect(cleared.body.data.resend_api_key).toEqual({ configured: false, masked: null });
      expect(cleared.body.data.is_configured).toBe(true);

      const unconfigured = await request(app)
        .put('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .send({ provider: 'resend' })
        .expect(200);
      expect(unconfigured.body.data.is_configured).toBe(false);
      expect(unconfigured.body.data.sources.resend_api_key).toBe('default');

      config.RESEND_API_KEY = 're_env_fallback_9999';
      const envFallback = await request(app)
        .get('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .expect(200);
      expect(envFallback.body.data).toMatchObject({
        provider: 'resend',
        resend_api_key: { configured: true, masked: '.9999' },
        is_configured: true,
        sources: { resend_api_key: 'env', from_address: 'settings' },
      });
    } finally {
      config.RESEND_API_KEY = previousResendKey;
      config.EMAIL_FROM = previousFrom;
      await db.email_delivery_settings.deleteMany({ where: { id: 1 } });
      if (previousSettings !== null) {
        await db.email_delivery_settings.create({ data: previousSettings });
      }
    }
  });

  it('selects the active configured email provider without fallback or unconfigured calls', async () => {
    const authorization = `Bearer ${admin.accessToken}`;
    const previousSettings = await db.email_delivery_settings.findUnique({
      where: { id: 1 },
    });
    const previousResendKey = config.RESEND_API_KEY;
    const previousFrom = config.EMAIL_FROM;
    const resendCalls: Array<{
      idempotencyKey: string;
      provider: string;
      from: string | null;
      apiKey: string | null;
    }> = [];
    const sesCalls: Array<{
      idempotencyKey: string;
      provider: string;
      region: string | null;
      accessKeyId: string | null;
      secretAccessKey: string | null;
    }> = [];

    const providerSenders = {
      resend: async (email: OutboxEmail, settings: ResolvedEmailDeliverySettings) => {
        resendCalls.push({
          idempotencyKey: email.idempotencyKey,
          provider: settings.provider,
          from: settings.from_address,
          apiKey: settings.resend_api_key,
        });
        return { id: `resend-${email.idempotencyKey}` };
      },
      ses: async (email: OutboxEmail, settings: ResolvedEmailDeliverySettings) => {
        sesCalls.push({
          idempotencyKey: email.idempotencyKey,
          provider: settings.provider,
          region: settings.ses_region,
          accessKeyId: settings.ses_access_key_id,
          secretAccessKey: settings.ses_secret_access_key,
        });
        return { id: `ses-${email.idempotencyKey}` };
      },
    };

    async function pendingVerificationNotification(userId: string) {
      return db.notification_logs.findFirstOrThrow({
        where: {
          user_id: userId,
          template_key: 'auth_verify_email',
          channel: 'email',
          status: 'pending',
        },
        orderBy: { created_at: 'desc' },
      });
    }

    try {
      config.RESEND_API_KEY = undefined;
      config.EMAIL_FROM = undefined;
      await db.email_delivery_settings.deleteMany({ where: { id: 1 } });

      const firstRegistration = await request(app)
        .post('/v1/auth/register')
        .send(teacherBody())
        .expect(201);
      const firstUserId = firstRegistration.body.data.user_id as string;
      remember(firstUserId);
      const firstNotification = await pendingVerificationNotification(firstUserId);

      await drainOutbox({ batchSize: 1000, providerSenders });
      expect(resendCalls).toHaveLength(0);
      expect(sesCalls).toHaveLength(0);
      const firstStillPending = await db.notification_logs.findUniqueOrThrow({
        where: { id: firstNotification.id },
      });
      expect(firstStillPending.status).toBe('pending');
      expect(firstStillPending.attempts ?? 0).toBe(0);
      expect(firstStillPending.locked_until).toBeNull();

      await request(app)
        .put('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .send({
          provider: 'resend',
          from_address: 'RBMTutorHire <mail@example.com>',
          resend_api_key: 're_switch_secret',
          ses_region: 'ap-south-1',
          ses_access_key_id: 'AKIA-SWITCH-KEY',
          ses_secret_access_key: 'ses-switch-secret',
        })
        .expect(200);

      await drainOutbox({ batchSize: 1000, providerSenders });
      const firstSent = await db.notification_logs.findUniqueOrThrow({
        where: { id: firstNotification.id },
      });
      expect(firstSent.status).toBe('sent');
      expect(firstSent.provider_ref).toBe(`resend-${firstNotification.id}`);
      expect(resendCalls.some((call) => call.idempotencyKey === firstNotification.id)).toBe(
        true,
      );
      expect(
        resendCalls.find((call) => call.idempotencyKey === firstNotification.id),
      ).toMatchObject({
        provider: 'resend',
        apiKey: 're_switch_secret',
        from: 'RBMTutorHire <mail@example.com>',
      });
      expect(sesCalls).toHaveLength(0);

      const secondRegistration = await request(app)
        .post('/v1/auth/register')
        .send(teacherBody())
        .expect(201);
      const secondUserId = secondRegistration.body.data.user_id as string;
      remember(secondUserId);
      const secondNotification = await pendingVerificationNotification(secondUserId);

      resendCalls.length = 0;
      const failingProviderSenders = {
        ...providerSenders,
        resend: async (email: OutboxEmail) => {
          resendCalls.push({
            idempotencyKey: email.idempotencyKey,
            provider: 'resend',
            from: null,
            apiKey: null,
          });
          throw new Error('resend down');
        },
      };

      await drainOutbox({ batchSize: 1000, providerSenders: failingProviderSenders });
      const failedAttempt = await db.notification_logs.findUniqueOrThrow({
        where: { id: secondNotification.id },
      });
      expect(failedAttempt.status).toBe('pending');
      expect(failedAttempt.attempts).toBe(1);
      expect(failedAttempt.error_message).toBe('resend down');
      expect(failedAttempt.locked_until).toBeNull();
      expect(resendCalls.some((call) => call.idempotencyKey === secondNotification.id)).toBe(
        true,
      );
      expect(sesCalls).toHaveLength(0);

      await request(app)
        .put('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .send({ provider: 'ses' })
        .expect(200);

      resendCalls.length = 0;
      await drainOutbox({ batchSize: 1000, providerSenders });
      const secondSent = await db.notification_logs.findUniqueOrThrow({
        where: { id: secondNotification.id },
      });
      expect(secondSent.status).toBe('sent');
      expect(secondSent.attempts).toBe(2);
      expect(secondSent.provider_ref).toBe(`ses-${secondNotification.id}`);
      expect(
        sesCalls.find((call) => call.idempotencyKey === secondNotification.id),
      ).toMatchObject({
        provider: 'ses',
        region: 'ap-south-1',
        accessKeyId: 'AKIA-SWITCH-KEY',
        secretAccessKey: 'ses-switch-secret',
      });
      expect(resendCalls).toHaveLength(0);

      await request(app)
        .put('/v1/admin/email-delivery-settings')
        .set('Authorization', authorization)
        .send({ provider: 'resend', resend_api_key: null })
        .expect(200);

      const thirdRegistration = await request(app)
        .post('/v1/auth/register')
        .send(teacherBody())
        .expect(201);
      const thirdUserId = thirdRegistration.body.data.user_id as string;
      remember(thirdUserId);
      const thirdNotification = await pendingVerificationNotification(thirdUserId);
      resendCalls.length = 0;
      sesCalls.length = 0;

      await drainOutbox({ batchSize: 1000, providerSenders });
      expect(resendCalls).toHaveLength(0);
      expect(sesCalls).toHaveLength(0);
      const thirdStillPending = await db.notification_logs.findUniqueOrThrow({
        where: { id: thirdNotification.id },
      });
      expect(thirdStillPending.status).toBe('pending');
      expect(thirdStillPending.attempts ?? 0).toBe(0);
      expect(thirdStillPending.locked_until).toBeNull();
    } finally {
      config.RESEND_API_KEY = previousResendKey;
      config.EMAIL_FROM = previousFrom;
      await db.email_delivery_settings.deleteMany({ where: { id: 1 } });
      if (previousSettings !== null) {
        await db.email_delivery_settings.create({ data: previousSettings });
      }
    }
  });

  it('manages admin-only role channel settings and validates complete updates', async () => {
    const authorization = `Bearer ${admin.accessToken}`;
    const teacher = await registerVerifiedTeacher();
    const teacherAuthorization = `Bearer ${teacher.accessToken}`;
    const original = await request(app)
      .get('/v1/admin/notification-settings')
      .set('Authorization', authorization)
      .expect(200);

    expect(original.body.data.items.map((item: { role: string }) => item.role)).toEqual([
      'admin',
      'teacher',
      'school',
    ]);

    try {
      const forbidden = await request(app)
        .get('/v1/admin/notification-settings')
        .set('Authorization', teacherAuthorization)
        .expect(403);
      expect(forbidden.body.error.code).toBe('FORBIDDEN');

      const invalid = await request(app)
        .put('/v1/admin/notification-settings/teacher')
        .set('Authorization', authorization)
        .send({
          channels: [
            { channel: 'email', is_enabled: false },
            { channel: 'email', is_enabled: true },
            { channel: 'in_app', is_enabled: true },
          ],
        })
        .expect(400);
      expect(invalid.body.error.code).toBe('VALIDATION_ERROR');

      const updated = await request(app)
        .put('/v1/admin/notification-settings/teacher')
        .set('Authorization', authorization)
        .send({
          channels: [
            { channel: 'whatsapp', is_enabled: true },
            { channel: 'email', is_enabled: false },
            { channel: 'in_app', is_enabled: true },
          ],
        })
        .expect(200);

      expect(updated.body.data).toMatchObject({
        role: 'teacher',
        channels: [
          { channel: 'email', is_enabled: false },
          { channel: 'in_app', is_enabled: true },
          { channel: 'whatsapp', is_enabled: true },
        ],
      });
    } finally {
      await db.notification_channel_settings.updateMany({
        where: { role: 'teacher' },
        data: { is_enabled: true, updated_at: new Date() },
      });
    }
  });

  it('returns per-role notification types and updates one type independently', async () => {
    const authorization = `Bearer ${admin.accessToken}`;

    try {
      const original = await request(app)
        .get('/v1/admin/notification-settings')
        .set('Authorization', authorization)
        .expect(200);
      const teacher = original.body.data.items.find(
        (item: { role: string }) => item.role === 'teacher',
      ) as {
        types: Array<{
          template_key: string;
          is_protected: boolean;
          channels: Array<{ channel: string; is_enabled: boolean }>;
        }>;
      };
      expect(teacher.types.map((item) => item.template_key)).toContain('teacher_new_request');
      expect(teacher.types.map((item) => item.template_key)).not.toContain(
        'admin_new_requirement',
      );
      expect(teacher.types).toContainEqual(
        expect.objectContaining({
          template_key: 'otp_verification',
          is_protected: true,
        }),
      );
      const approved = teacher.types.find(
        (item) => item.template_key === 'teacher_approved',
      ) as {
        channels: Array<{
          channel: string;
          is_available: boolean;
          is_template_approved: boolean;
        }>;
      };
      expect(approved.channels).toContainEqual(
        expect.objectContaining({ channel: 'whatsapp', is_available: false }),
      );
      expect(approved.channels).toContainEqual(
        expect.objectContaining({
          channel: 'email',
          is_available: true,
          is_template_approved: true,
        }),
      );
      const newRequestOriginal = teacher.types.find(
        (item) => item.template_key === 'teacher_new_request',
      ) as {
        channels: Array<{
          channel: string;
          is_available: boolean;
          is_template_approved: boolean;
        }>;
      };
      expect(newRequestOriginal.channels.every((channel) => channel.is_available)).toBe(true);
      expect(newRequestOriginal.channels).toContainEqual(
        expect.objectContaining({
          channel: 'whatsapp',
          is_available: true,
          is_template_approved: false,
        }),
      );
      const otp = teacher.types.find((item) => item.template_key === 'otp_verification') as {
        channels: Array<{
          channel: string;
          is_enabled: boolean;
          is_template_approved: boolean;
        }>;
      };
      expect(otp.channels).toContainEqual(
        expect.objectContaining({
          channel: 'whatsapp',
          is_enabled: true,
          is_template_approved: false,
        }),
      );

      const unavailable = await request(app)
        .put('/v1/admin/notification-settings/teacher')
        .set('Authorization', authorization)
        .send({
          items: [
            {
              template_key: 'teacher_approved',
              channels: [
                { channel: 'email', is_enabled: true },
                { channel: 'in_app', is_enabled: true },
                { channel: 'whatsapp', is_enabled: true },
              ],
            },
          ],
        })
        .expect(400);
      expect(unavailable.body.error.code).toBe('VALIDATION_ERROR');

      const updated = await request(app)
        .put('/v1/admin/notification-settings/teacher')
        .set('Authorization', authorization)
        .send({
          items: [
            {
              template_key: 'teacher_new_request',
              channels: [
                { channel: 'email', is_enabled: false },
                { channel: 'in_app', is_enabled: true },
                { channel: 'whatsapp', is_enabled: false },
              ],
            },
          ],
        })
        .expect(200);
      const teacherUpdated = updated.body.data as {
        types: Array<{
          template_key: string;
          channels: Array<{
            channel: string;
            is_enabled: boolean;
            is_available: boolean;
            is_template_approved: boolean;
          }>;
        }>;
      };
      const newRequest = teacherUpdated.types.find(
        (item) => item.template_key === 'teacher_new_request',
      );
      const otherType = teacherUpdated.types.find(
        (item) => item.template_key === 'teacher_approved',
      );
      expect(newRequest?.channels).toMatchObject([
        { channel: 'email', is_enabled: false, is_template_approved: true },
        { channel: 'in_app', is_enabled: true, is_template_approved: true },
        { channel: 'whatsapp', is_enabled: false, is_template_approved: false },
      ]);
      expect(otherType?.channels).toMatchObject([
        { channel: 'email', is_enabled: true, is_available: true, is_template_approved: true },
        { channel: 'in_app', is_enabled: true, is_available: true, is_template_approved: true },
        {
          channel: 'whatsapp',
          is_enabled: false,
          is_available: false,
          is_template_approved: false,
        },
      ]);

      const wrongRole = await request(app)
        .put('/v1/admin/notification-settings/teacher')
        .set('Authorization', authorization)
        .send({
          items: [
            {
              template_key: 'admin_new_requirement',
              channels: [
                { channel: 'email', is_enabled: false },
                { channel: 'in_app', is_enabled: true },
                { channel: 'whatsapp', is_enabled: true },
              ],
            },
          ],
        })
        .expect(400);
      expect(wrongRole.body.error.code).toBe('VALIDATION_ERROR');

      const protectedKey = await request(app)
        .put('/v1/admin/notification-settings/teacher')
        .set('Authorization', authorization)
        .send({
          items: [
            {
              template_key: 'otp_verification',
              channels: [
                { channel: 'email', is_enabled: false },
                { channel: 'in_app', is_enabled: false },
                { channel: 'whatsapp', is_enabled: false },
              ],
            },
          ],
        })
        .expect(400);
      expect(protectedKey.body.error.code).toBe('VALIDATION_ERROR');
    } finally {
      await db.notification_channel_settings.updateMany({
        where: { role: 'teacher', template_key: { not: '' } },
        data: { is_enabled: true, updated_at: new Date() },
      });
    }
  });

  it('projects and updates pipeline notification templates without WhatsApp', async () => {
    const authorization = `Bearer ${admin.accessToken}`;

    try {
      const original = await request(app)
        .get('/v1/admin/notification-settings')
        .set('Authorization', authorization)
        .expect(200);
      const roles = original.body.data.items as Array<{
        role: string;
        types: Array<{
          template_key: string;
          is_protected: boolean;
          channels: Array<{
            channel: string;
            is_enabled: boolean;
            is_available: boolean;
            is_template_approved: boolean;
          }>;
        }>;
      }>;
      const teacherSelected = roles
        .find((item) => item.role === 'teacher')
        ?.types.find((item) => item.template_key === 'teacher_selected');
      const adminNoShow = roles
        .find((item) => item.role === 'admin')
        ?.types.find((item) => item.template_key === 'admin_interview_no_show');

      for (const [definition, expectedKey] of [
        [teacherSelected, 'teacher_selected'],
        [adminNoShow, 'admin_interview_no_show'],
      ] as const) {
        expect(definition).toMatchObject({
          template_key: expectedKey,
          is_protected: false,
        });
        expect(definition?.channels).toMatchObject([
          {
            channel: 'email',
            is_enabled: true,
            is_available: true,
            is_template_approved: true,
          },
          {
            channel: 'in_app',
            is_enabled: true,
            is_available: true,
            is_template_approved: true,
          },
          {
            channel: 'whatsapp',
            is_enabled: false,
            is_available: false,
            is_template_approved: false,
          },
        ]);
      }

      const updated = await request(app)
        .put('/v1/admin/notification-settings/admin')
        .set('Authorization', authorization)
        .send({
          items: [
            {
              template_key: 'admin_interview_no_show',
              channels: [
                { channel: 'email', is_enabled: false },
                { channel: 'in_app', is_enabled: true },
                { channel: 'whatsapp', is_enabled: false },
              ],
            },
          ],
        })
        .expect(200);
      const updatedTypes = updated.body.data.types as Array<{
        template_key: string;
        channels: Array<{
          channel: string;
          is_enabled: boolean;
          is_available: boolean;
          is_template_approved: boolean;
        }>;
      }>;
      expect(
        updatedTypes.find((item) => item.template_key === 'admin_interview_no_show')?.channels,
      ).toMatchObject([
        { channel: 'email', is_enabled: false, is_available: true, is_template_approved: true },
        { channel: 'in_app', is_enabled: true, is_available: true, is_template_approved: true },
        {
          channel: 'whatsapp',
          is_enabled: false,
          is_available: false,
          is_template_approved: false,
        },
      ]);

      const unavailable = await request(app)
        .put('/v1/admin/notification-settings/admin')
        .set('Authorization', authorization)
        .send({
          items: [
            {
              template_key: 'admin_interview_no_show',
              channels: [
                { channel: 'email', is_enabled: true },
                { channel: 'in_app', is_enabled: true },
                { channel: 'whatsapp', is_enabled: true },
              ],
            },
          ],
        })
        .expect(400);
      expect(unavailable.body.error.code).toBe('VALIDATION_ERROR');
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

  it('creates and updates WhatsApp notification templates with approval rules', async () => {
    const authorization = `Bearer ${admin.accessToken}`;
    const existing = await db.notification_templates.findUnique({
      where: { key_channel: { key: 'teacher_approved', channel: 'whatsapp' } },
    });
    expect(existing).toBeNull();

    const missingSubject = await request(app)
      .post('/v1/admin/notification-templates')
      .set('Authorization', authorization)
      .send({ key: 'teacher_rejected', channel: 'email', body: 'Hello' })
      .expect(400);
    expect(missingSubject.body.error.code).toBe('VALIDATION_ERROR');
    expect(missingSubject.body.error.fields).toContainEqual(
      expect.objectContaining({ field: 'subject' }),
    );

    const unknownKey = await request(app)
      .post('/v1/admin/notification-templates')
      .set('Authorization', authorization)
      .send({ key: 'not_a_notification', channel: 'in_app', body: 'Hello' })
      .expect(400);
    expect(unknownKey.body.error.code).toBe('VALIDATION_ERROR');

    const invalidWhatsappStatus = await request(app)
      .post('/v1/admin/notification-templates')
      .set('Authorization', authorization)
      .send({
        key: 'teacher_approved',
        channel: 'whatsapp',
        body: 'Hello',
        approval_status: 'not_required',
      })
      .expect(400);
    expect(invalidWhatsappStatus.body.error.code).toBe('VALIDATION_ERROR');

    let templateId: string | null = null;

    try {
      const created = await request(app)
        .post('/v1/admin/notification-templates')
        .set('Authorization', authorization)
        .send({
          key: 'teacher_approved',
          channel: 'whatsapp',
          subject: null,
          body: 'Hello {{teacher_name}}',
        })
        .expect(201);
      templateId = created.body.data.id as string;
      expect(created.body.data).toMatchObject({
        id: templateId,
        key: 'teacher_approved',
        channel: 'whatsapp',
        subject: null,
        body: 'Hello {{teacher_name}}',
        is_active: true,
        provider: 'meta',
        provider_ref: null,
        approval_status: 'draft',
        rejection_reason: null,
        reviewed_at: null,
      });

      const duplicate = await request(app)
        .post('/v1/admin/notification-templates')
        .set('Authorization', authorization)
        .send({
          key: 'teacher_approved',
          channel: 'whatsapp',
          body: 'Another body',
        })
        .expect(409);
      expect(duplicate.body.error.code).toBe('ALREADY_EXISTS');

      const approved = await request(app)
        .put(`/v1/admin/notification-templates/${templateId}`)
        .set('Authorization', authorization)
        .send({ approval_status: 'approved' })
        .expect(200);
      expect(approved.body.data.approval_status).toBe('approved');
      expect(approved.body.data.reviewed_at).toEqual(expect.any(String));

      const rejectedWithoutReason = await request(app)
        .put(`/v1/admin/notification-templates/${templateId}`)
        .set('Authorization', authorization)
        .send({ approval_status: 'rejected' })
        .expect(400);
      expect(rejectedWithoutReason.body.error.code).toBe('VALIDATION_ERROR');

      const rejected = await request(app)
        .put(`/v1/admin/notification-templates/${templateId}`)
        .set('Authorization', authorization)
        .send({ approval_status: 'rejected', rejection_reason: 'Needs clearer wording.' })
        .expect(200);
      expect(rejected.body.data).toMatchObject({
        approval_status: 'rejected',
        rejection_reason: 'Needs clearer wording.',
      });

      const subjectNotAllowed = await request(app)
        .put(`/v1/admin/notification-templates/${templateId}`)
        .set('Authorization', authorization)
        .send({ subject: 'Not allowed' })
        .expect(400);
      expect(subjectNotAllowed.body.error.code).toBe('VALIDATION_ERROR');

      const deactivated = await request(app)
        .put(`/v1/admin/notification-templates/${templateId}`)
        .set('Authorization', authorization)
        .send({ is_active: false })
        .expect(200);
      expect(deactivated.body.data.is_active).toBe(false);

      const missingId = await request(app)
        .put('/v1/admin/notification-templates/00000000-0000-4000-8000-000000000000')
        .set('Authorization', authorization)
        .send({ is_active: true })
        .expect(404);
      expect(missingId.body.error.code).toBe('NOT_FOUND');
    } finally {
      if (templateId !== null) {
        await db.notification_templates.deleteMany({ where: { id: templateId } });
      }
    }
  });

  it('marks email templates unavailable when subject or body is blank', async () => {
    const authorization = `Bearer ${admin.accessToken}`;
    const template = await db.notification_templates.findFirstOrThrow({
      where: { key: 'teacher_new_request', channel: 'email' },
    });

    async function emailChannelSetting(): Promise<{
      is_available: boolean;
      is_template_approved: boolean;
      is_enabled: boolean;
    }> {
      const response = await request(app)
        .get('/v1/admin/notification-settings')
        .set('Authorization', authorization)
        .expect(200);
      const teacher = response.body.data.items.find(
        (item: { role: string }) => item.role === 'teacher',
      ) as {
        types: Array<{
          template_key: string;
          channels: Array<{
            channel: string;
            is_available: boolean;
            is_template_approved: boolean;
            is_enabled: boolean;
          }>;
        }>;
      };
      const type = teacher.types.find((item) => item.template_key === 'teacher_new_request');
      const channel = type?.channels.find((item) => item.channel === 'email');
      if (channel === undefined) {
        throw new Error('Teacher email notification setting was not returned.');
      }
      return channel;
    }

    try {
      await db.notification_templates.update({
        where: { id: template.id },
        data: { subject: '' },
      });
      expect(await emailChannelSetting()).toMatchObject({
        is_available: false,
        is_template_approved: false,
        is_enabled: false,
      });

      await db.notification_templates.update({
        where: { id: template.id },
        data: { subject: template.subject, body: '' },
      });
      expect(await emailChannelSetting()).toMatchObject({
        is_available: false,
        is_template_approved: false,
        is_enabled: false,
      });
    } finally {
      await db.notification_templates.update({
        where: { id: template.id },
        data: { subject: template.subject, body: template.body },
      });
    }
  });

  it('returns the redacted delivery log and retries the same eligible email row', async () => {
    const authorization = `Bearer ${admin.accessToken}`;
    const teacher = await registerVerifiedTeacher();
    const entityRef = `notification-retry-${teacher.userId}-${Date.now()}`;
    const failed = await db.notification_logs.create({
      data: {
        user_id: teacher.userId,
        channel: 'email',
        template_key: 'auth_verify_email',
        to_address: teacher.body.email,
        payload: { verification_url: 'https://example.test/private' },
        status: 'failed',
        attempts: 3,
        error_message: 'Provider failed',
        entity_ref: entityRef,
        created_at: new Date(),
      },
    });

    const listed = await request(app)
      .get(
        '/v1/admin/notifications?status=failed&channel=email&role=teacher&template_key=auth_verify_email&limit=200',
      )
      .set('Authorization', authorization)
      .expect(200);
    const item = listed.body.data.items.find(
      (entry: { id: string }) => entry.id === failed.id,
    ) as Record<string, unknown>;

    expect(item).toBeDefined();
    expect(item).toMatchObject({
      id: failed.id,
      user_id: teacher.userId,
      role: 'teacher',
      template_key: 'auth_verify_email',
      channel: 'email',
      status: 'failed',
      attempts: 3,
      can_retry: true,
    });
    expect(item).not.toHaveProperty('to_address');
    expect(item).not.toHaveProperty('payload');
    expect(item).not.toHaveProperty('body');

    const retried = await request(app)
      .post(`/v1/admin/notifications/${failed.id}/retry`)
      .set('Authorization', authorization)
      .expect(200);

    expect(retried.body.data).toMatchObject({
      id: failed.id,
      user_id: teacher.userId,
      status: 'pending',
      attempts: 0,
      error_message: null,
      sent_at: null,
      can_retry: false,
    });

    const stored = await db.notification_logs.findUniqueOrThrow({ where: { id: failed.id } });
    expect(stored.entity_ref).toBe(entityRef);
    expect(stored.provider_ref).toBeNull();
    expect(stored.locked_until).toBeNull();
    expect(stored.created_at?.getTime()).toBe(failed.created_at?.getTime());

    const duplicateRetry = await request(app)
      .post(`/v1/admin/notifications/${failed.id}/retry`)
      .set('Authorization', authorization)
      .expect(409);
    expect(duplicateRetry.body.error.code).toBe('NOTIFICATION_NOT_RETRYABLE');

    const teacherRetry = await request(app)
      .post(`/v1/admin/notifications/${failed.id}/retry`)
      .set(
        'Authorization',
        `Bearer ${(await registerVerifiedTeacher()).accessToken}`,
      )
      .expect(403);
    expect(teacherRetry.body.error.code).toBe('FORBIDDEN');
  });

  it('cancels disabled pending rows and marks enabled in-app rows without provider calls', async () => {
    const authorization = `Bearer ${admin.accessToken}`;
    const teacher = await registerVerifiedTeacher();
    const suffix = `${teacher.userId}-${Date.now()}`;

    try {
      await request(app)
        .put('/v1/admin/notification-settings/teacher')
        .set('Authorization', authorization)
        .send({
          items: [
            {
              template_key: 'teacher_new_request',
              channels: [
                { channel: 'email', is_enabled: false },
                { channel: 'in_app', is_enabled: true },
                { channel: 'whatsapp', is_enabled: true },
              ],
            },
          ],
        })
        .expect(200);

      const disabled = await db.notification_logs.create({
        data: {
          user_id: teacher.userId,
          channel: 'email',
          template_key: 'teacher_new_request',
          to_address: teacher.body.email,
          payload: {},
          status: 'pending',
          attempts: 0,
          entity_ref: `${suffix}:disabled`,
          created_at: new Date(),
        },
      });
      const protectedRow = await db.notification_logs.create({
        data: {
          user_id: teacher.userId,
          channel: 'email',
          template_key: 'auth_verify_email',
          to_address: teacher.body.email,
          payload: { verification_url: 'https://example.test/verify?token=hidden' },
          status: 'pending',
          attempts: 0,
          entity_ref: `${suffix}:protected`,
          created_at: new Date(),
        },
      });
      const inApp = await db.notification_logs.create({
        data: {
          user_id: teacher.userId,
          channel: 'in_app',
          template_key: 'teacher_new_request',
          to_address: teacher.userId,
          payload: {},
          status: 'pending',
          attempts: 0,
          entity_ref: `${suffix}:in-app`,
          created_at: new Date(),
        },
      });
      const deliveries: OutboxEmail[] = [];
      await drainOutbox({
        batchSize: 500,
        sender: async (email) => {
          deliveries.push(email);
          return { id: `outbox-${suffix}` };
        },
      });

      const cancelled = await db.notification_logs.findUniqueOrThrow({
        where: { id: disabled.id },
      });
      expect(cancelled.status).toBe('cancelled');
      expect(cancelled.error_message).toBe('Channel disabled for role.');
      expect(cancelled.locked_until).toBeNull();

      const protectedSent = await db.notification_logs.findUniqueOrThrow({
        where: { id: protectedRow.id },
      });
      expect(protectedSent.status).toBe('sent');
      expect(protectedSent.locked_until).toBeNull();
      expect(deliveries.some((email) => email.to === teacher.body.email)).toBe(true);

      const inAppSent = await db.notification_logs.findUniqueOrThrow({
        where: { id: inApp.id },
      });
      expect(inAppSent.status).toBe('sent');
      expect(inAppSent.provider_ref).toBeNull();
      expect(inAppSent.locked_until).toBeNull();

      const listed = await request(app)
        .get('/v1/admin/notifications?status=cancelled&channel=email&role=teacher&limit=200')
        .set('Authorization', authorization)
        .expect(200);
      const cancelledItem = listed.body.data.items.find(
        (entry: { id: string }) => entry.id === disabled.id,
      );
      expect(cancelledItem).toMatchObject({ can_retry: false });

      const refusedRetry = await request(app)
        .post(`/v1/admin/notifications/${disabled.id}/retry`)
        .set('Authorization', authorization)
        .expect(409);
      expect(refusedRetry.body.error.code).toBe('NOTIFICATION_NOT_RETRYABLE');
    } finally {
      await db.notification_channel_settings.updateMany({
        where: { role: 'teacher' },
        data: { is_enabled: true, updated_at: new Date() },
      });
    }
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
