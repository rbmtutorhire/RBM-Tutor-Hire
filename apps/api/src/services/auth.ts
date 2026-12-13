import type {
  AcceptInviteRequest,
  ChangePasswordRequest,
  LoginRequest,
  LoginResponse,
  RefreshResponse,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordRequest,
  SessionUser,
  VerifyEmailResponse,
} from '@rbm/contracts';

import { config, devAuthBypass } from '../config.js';
import type { auth_tokens, users } from '../generated/prisma/client.js';
import {
  hashPassword,
  hashToken,
  humanCode,
  newFamilyId,
  newOpaqueToken,
  passwordResetUrl,
  adminInviteUrl,
  refreshSessionExpiry,
  signAccessToken,
  verificationUrl,
  verifyPassword,
} from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { getCurrentLegalDocuments } from '../lib/legal.js';
import { consumeRateLimit } from '../lib/rate-limit.js';

const emailVerificationLifetimeMs = 24 * 60 * 60 * 1000;
const passwordResetLifetimeMs = 60 * 60 * 1000;
const adminInviteLifetimeMs = 7 * 24 * 60 * 60 * 1000;
const loginLockoutThreshold = 5;
const loginLockoutMs = 15 * 60 * 1000;
const resendVerificationWindowMs = 60 * 60 * 1000;
const resendVerificationLimit = 3;
const forgotPasswordWindowMs = 60 * 60 * 1000;
const forgotPasswordLimit = 3;
const authHourMs = 60 * 60 * 1000;
const loginWindowMs = 15 * 60 * 1000;

export type RequestContext = {
  ip: string | null;
  userAgent: string | null;
};

function requestIp(context: RequestContext): string {
  return context.ip ?? 'unknown';
}

async function limitLoginIp(context: RequestContext): Promise<void> {
  await consumeRateLimit({
    scope: 'auth.login.ip',
    key: requestIp(context),
    limit: 10,
    windowMs: loginWindowMs,
  });
}

async function limitLoginEmail(email: string): Promise<void> {
  await consumeRateLimit({
    scope: 'auth.login.email',
    key: email,
    limit: 10,
    windowMs: loginWindowMs,
  });
}

async function limitRegisterIp(context: RequestContext): Promise<void> {
  await consumeRateLimit({
    scope: 'auth.register.ip',
    key: requestIp(context),
    limit: 5,
    windowMs: authHourMs,
  });
}

async function limitVerifyEmailIp(context: RequestContext): Promise<void> {
  await consumeRateLimit({
    scope: 'auth.verify-email.ip',
    key: requestIp(context),
    limit: 10,
    windowMs: authHourMs,
  });
}

async function limitResetPasswordIp(context: RequestContext): Promise<void> {
  await consumeRateLimit({
    scope: 'auth.reset-password.ip',
    key: requestIp(context),
    limit: 10,
    windowMs: authHourMs,
  });
}

async function limitInviteAcceptIp(context: RequestContext): Promise<void> {
  await consumeRateLimit({
    scope: 'auth.invite-accept.ip',
    key: requestIp(context),
    limit: 10,
    windowMs: authHourMs,
  });
}

async function limitChangePasswordUser(userId: string): Promise<void> {
  await consumeRateLimit({
    scope: 'auth.change-password.user',
    key: userId,
    limit: 5,
    windowMs: authHourMs,
  });
}

async function limitRefreshFamily(familyId: string): Promise<void> {
  await consumeRateLimit({
    scope: 'auth.refresh.family',
    key: familyId,
    limit: 60,
    windowMs: authHourMs,
  });
}

type AuthTokenWithUser = auth_tokens & { users: users };

type AccountStatus = SessionUser['account_status'];

function accountStatus(value: string | null): AccountStatus {
  if (value === 'draft' || value === 'inactive' || value === 'active' || value === 'suspended') {
    return value;
  }

  return 'inactive';
}

function accountLockedError(lockedUntil: Date, now: Date): ApiError {
  const retryAfterSeconds = Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000));

  return new ApiError('ACCOUNT_LOCKED', 'Too many failed sign-in attempts. Try again later.', {
    retryAfterSeconds,
  });
}

type UniqueConstraintError = {
  code: 'P2002';
  meta?: { target?: unknown };
};

function isUniqueConstraintError(error: unknown): error is UniqueConstraintError {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

function uniqueTargets(error: UniqueConstraintError): string[] {
  const target = error.meta?.target;

  if (Array.isArray(target)) {
    return target.filter((value): value is string => typeof value === 'string');
  }

  if (typeof target === 'string') {
    return [target];
  }

  return [];
}

function isAccountConflict(error: unknown): boolean {
  if (!isUniqueConstraintError(error)) {
    return false;
  }

  const targets = uniqueTargets(error);

  return targets.some((target) =>
    ['email', 'mobile', 'uq_users_email_lower', 'users_mobile_key'].includes(target),
  );
}

function requiredRoleField(value: string | undefined, field: string): string {
  if (value === undefined) {
    throw ApiError.validation([{ field, issue: 'is required' }]);
  }

  return value;
}

export async function registerAccount(
  input: RegisterRequest,
  context: RequestContext,
): Promise<RegisterResponse> {
  await limitRegisterIp(context);

  const role = input.role;

  if (role === 'admin') {
    throw new ApiError('ADMIN_SELF_REGISTRATION', 'Admin accounts are invite-only.');
  }

  const db = getDb();
  const existing = await db.users.findFirst({
    where: {
      OR: [{ email: input.email }, { mobile: input.mobile }],
    },
    select: { id: true },
  });

  if (existing !== null) {
    throw new ApiError('ALREADY_EXISTS', 'An account with this email or mobile already exists.');
  }

  const passwordHash = await hashPassword(input.password);
  const verificationToken = newOpaqueToken();
  const verificationTokenHash = hashToken(verificationToken);
  const verifyUrl = verificationUrl(verificationToken);
  const now = new Date();
  const tokenExpiresAt = new Date(now.getTime() + emailVerificationLifetimeMs);
  const bypassEmailVerification = devAuthBypass();

  try {
    return await db.$transaction(async (tx) => {
      const legal = await getCurrentLegalDocuments(tx, now);

      if (
        legal.terms.version !== input.consents.terms_version ||
        legal.privacy.version !== input.consents.privacy_version
      ) {
        throw new ApiError(
          'LEGAL_VERSION_OUTDATED',
          'The terms or privacy version is no longer current. Refresh the legal documents and try again.',
        );
      }

      let user: users;

      try {
        user = await tx.users.create({
          data: {
            email: input.email,
            mobile: input.mobile,
            role: role,
            password_hash: passwordHash,
            whatsapp_verified: false,
            email_verified_at: bypassEmailVerification ? now : null,
            account_status: bypassEmailVerification ? 'active' : 'draft',
          },
        });
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          throw new ApiError(
            'ALREADY_EXISTS',
            'An account with this email or mobile already exists.',
          );
        }
        throw error;
      }

      if (role === 'teacher') {
        await tx.teachers.create({
          data: {
            user_id: user.id,
            teacher_code: humanCode('TCH'),
            full_name: requiredRoleField(input.full_name, 'full_name'),
            approval_status: 'draft',
            account_status: 'inactive',
          },
        });
      } else {
        await tx.schools.create({
          data: {
            user_id: user.id,
            school_code: humanCode('SCH'),
            name: requiredRoleField(input.school_name, 'school_name'),
            contact_person: requiredRoleField(input.contact_person, 'contact_person'),
            profile_completed: false,
            approval_status: 'draft',
            onboarding_version: 2,
            verification_required: false,
            is_active: true,
          },
        });
      }

      await tx.user_consents.createMany({
        data: [
          {
            user_id: user.id,
            legal_document_id: legal.terms.id,
            ip: context.ip,
            user_agent: context.userAgent,
          },
          {
            user_id: user.id,
            legal_document_id: legal.privacy.id,
            ip: context.ip,
            user_agent: context.userAgent,
          },
        ],
      });

      if (!bypassEmailVerification) {
        const authToken = await tx.auth_tokens.create({
          data: {
            user_id: user.id,
            kind: 'email_verification',
            token_hash: verificationTokenHash,
            expires_at: tokenExpiresAt,
          },
        });

        await tx.notification_logs.create({
          data: {
            user_id: user.id,
            channel: 'email',
            template_key: 'auth_verify_email',
            to_address: user.email,
            payload: { verification_url: verifyUrl },
            status: 'pending',
            attempts: 0,
            entity_ref: `${user.id}:${authToken.id}`,
          },
        });
      }

      return {
        user_id: user.id,
        email: user.email,
        role: role,
        email_verified: false,
        account_status: 'draft',
      };
    });
  } catch (error) {
    if (isAccountConflict(error)) {
      throw new ApiError('ALREADY_EXISTS', 'An account with this email or mobile already exists.');
    }
    throw error;
  }
}

class RefreshReuseError extends Error {}

function publicRole(value: string): 'teacher' | 'school' | 'admin' {
  if (value === 'teacher' || value === 'school' || value === 'admin') {
    return value;
  }

  throw new ApiError('AUTH_INVALID', 'Authentication is required.');
}

async function revokeSessionFamily(familyId: string, now = new Date()): Promise<void> {
  await getDb().auth_sessions.updateMany({
    where: { family_id: familyId, revoked_at: null },
    data: { revoked_at: now },
  });
}

export type LoginResult = {
  response: LoginResponse;
  refreshToken: string;
};

export async function loginAccount(
  input: LoginRequest,
  context: RequestContext,
): Promise<LoginResult> {
  await limitLoginIp(context);
  await limitLoginEmail(input.email);

  const db = getDb();
  const now = new Date();
  const user = await db.users.findFirst({
    where: { email: input.email },
  });

  if (user === null || user.password_hash === null) {
    throw new ApiError('INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  if (user.locked_until !== null && user.locked_until.getTime() > now.getTime()) {
    throw accountLockedError(user.locked_until, now);
  }

  const lockExpired = user.locked_until !== null;
  const currentAttempts = lockExpired ? 0 : user.failed_login_attempts;
  const passwordValid = await verifyPassword(user.password_hash, input.password);

  if (!passwordValid) {
    const attempts = currentAttempts + 1;
    const shouldLock = attempts >= loginLockoutThreshold;
    const lockedUntil = shouldLock ? new Date(now.getTime() + loginLockoutMs) : null;

    await db.users.update({
      where: { id: user.id },
      data: {
        failed_login_attempts: attempts,
        locked_until: lockedUntil,
      },
    });

    if (shouldLock && lockedUntil !== null) {
      throw accountLockedError(lockedUntil, now);
    }

    throw new ApiError('INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  if (user.account_status === 'suspended') {
    throw new ApiError('ACCOUNT_SUSPENDED', 'This account is suspended.');
  }

  if (devAuthBypass() && (user.email_verified_at === null || user.account_status !== 'active')) {
    const activated = await db.users.updateMany({
      where: { id: user.id, account_status: { not: 'suspended' } },
      data: {
        email_verified_at: user.email_verified_at ?? now,
        account_status: 'active',
      },
    });

    if (activated.count !== 1) {
      throw new ApiError('ACCOUNT_SUSPENDED', 'This account is suspended.');
    }

    user.email_verified_at = user.email_verified_at ?? now;
    user.account_status = 'active';
  }

  if (user.email_verified_at === null || user.account_status !== 'active') {
    throw new ApiError('EMAIL_NOT_VERIFIED', 'Verify your email before signing in.');
  }

  const role = publicRole(user.role);
  const refreshToken = newOpaqueToken();
  const refreshTokenHash = hashToken(refreshToken);

  await db.$transaction(async (tx) => {
    const activated = await tx.users.updateMany({
      where: { id: user.id, account_status: 'active' },
      data: {
        failed_login_attempts: 0,
        locked_until: null,
        last_login_at: now,
      },
    });

    if (activated.count !== 1) {
      throw new ApiError('ACCOUNT_SUSPENDED', 'This account is suspended.');
    }

    await tx.auth_sessions.create({
      data: {
        user_id: user.id,
        family_id: newFamilyId(),
        refresh_token_hash: refreshTokenHash,
        expires_at: refreshSessionExpiry(now),
        last_used_at: now,
        ip: context.ip,
        user_agent: context.userAgent,
      },
    });
  });

  const accessToken = await signAccessToken(user.id);

  return {
    response: {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: config.AUTH_ACCESS_TTL_SECONDS,
      user: {
        user_id: user.id,
        role,
        email: user.email,
        email_verified: true,
      },
    },
    refreshToken,
  };
}

export type RefreshResult = {
  response: RefreshResponse;
  refreshToken: string;
  cookieMaxAgeMs: number;
};

export async function refreshSession(
  refreshToken: string,
  context: RequestContext,
): Promise<RefreshResult> {
  const db = getDb();
  const now = new Date();
  const session = await db.auth_sessions.findUnique({
    where: { refresh_token_hash: hashToken(refreshToken) },
    include: { users: true },
  });

  if (session === null) {
    throw new ApiError('AUTH_INVALID', 'Authentication is required.');
  }

  await limitRefreshFamily(session.family_id);

  if (session.revoked_at !== null || session.replaced_by_session_id !== null) {
    await revokeSessionFamily(session.family_id, now);
    throw new ApiError('AUTH_INVALID', 'Authentication is required.');
  }

  if (session.expires_at.getTime() <= now.getTime()) {
    await revokeSessionFamily(session.family_id, now);
    throw new ApiError('AUTH_INVALID', 'Authentication is required.');
  }

  const user = session.users;

  if (
    user.account_status !== 'active' ||
    user.email_verified_at === null ||
    (user.role !== 'teacher' && user.role !== 'school' && user.role !== 'admin')
  ) {
    await revokeSessionFamily(session.family_id, now);
    throw new ApiError('AUTH_INVALID', 'Authentication is required.');
  }

  const replacementToken = newOpaqueToken();
  const replacementHash = hashToken(replacementToken);

  const result = await db
    .$transaction(async (tx) => {
      const familyStart = await tx.auth_sessions.findFirst({
        where: { family_id: session.family_id },
        orderBy: { created_at: 'asc' },
        select: { expires_at: true },
      });
      const familyExpiresAt = familyStart?.expires_at ?? session.expires_at;

      if (familyExpiresAt.getTime() <= now.getTime()) {
        throw new ApiError('AUTH_INVALID', 'Authentication is required.');
      }

      const replacement = await tx.auth_sessions.create({
        data: {
          user_id: user.id,
          family_id: session.family_id,
          refresh_token_hash: replacementHash,
          expires_at: familyExpiresAt,
          last_used_at: now,
          ip: context.ip,
          user_agent: context.userAgent,
        },
      });

      const rotated = await tx.auth_sessions.updateMany({
        where: {
          id: session.id,
          revoked_at: null,
          replaced_by_session_id: null,
        },
        data: {
          revoked_at: now,
          replaced_by_session_id: replacement.id,
          last_used_at: now,
        },
      });

      if (rotated.count !== 1) {
        throw new RefreshReuseError();
      }

      return { familyExpiresAt };
    })
    .catch(async (error: unknown) => {
      if (error instanceof RefreshReuseError) {
        await revokeSessionFamily(session.family_id, now);
        throw new ApiError('AUTH_INVALID', 'Authentication is required.');
      }

      throw error;
    });

  const accessToken = await signAccessToken(user.id);

  return {
    response: {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: config.AUTH_ACCESS_TTL_SECONDS,
    },
    refreshToken: replacementToken,
    cookieMaxAgeMs: Math.max(1000, result.familyExpiresAt.getTime() - now.getTime()),
  };
}

export async function logoutSession(refreshToken: string | undefined): Promise<void> {
  if (refreshToken === undefined) {
    return;
  }

  const session = await getDb().auth_sessions.findUnique({
    where: { refresh_token_hash: hashToken(refreshToken) },
    select: { family_id: true },
  });

  if (session !== null) {
    await revokeSessionFamily(session.family_id);
  }
}

export async function sessionUser(userId: string): Promise<SessionUser> {
  const db = getDb();
  const user = await db.users.findUnique({ where: { id: userId } });

  if (user === null) {
    throw new ApiError('NO_LOCAL_ACCOUNT', 'This account no longer exists.');
  }

  const role = publicRole(user.role);
  let profileCompleted = true;

  if (role === 'teacher') {
    const teacher = await db.teachers.findUnique({
      where: { user_id: user.id },
      select: { profile_completed: true },
    });
    profileCompleted = teacher?.profile_completed ?? false;
  } else if (role === 'school') {
    const school = await db.schools.findUnique({
      where: { user_id: user.id },
      select: { profile_completed: true },
    });
    profileCompleted = school?.profile_completed ?? false;
  }

  return {
    user_id: user.id,
    role,
    email: user.email,
    mobile: user.mobile,
    whatsapp_verified: user.whatsapp_verified ?? false,
    email_verified: user.email_verified_at !== null,
    account_status: accountStatus(user.account_status),
    profile_completed: profileCompleted,
  };
}

export async function resendVerificationEmail(email: string): Promise<{ sent: true }> {
  const db = getDb();
  const user = await db.users.findFirst({
    where: { email },
    select: {
      id: true,
      email: true,
      role: true,
      account_status: true,
      email_verified_at: true,
    },
  });

  if (
    user === null ||
    user.email_verified_at !== null ||
    user.account_status === 'suspended' ||
    (user.role !== 'teacher' && user.role !== 'school')
  ) {
    return { sent: true };
  }

  const now = new Date();
  const windowStart = new Date(now.getTime() - resendVerificationWindowMs);
  const firstToken = await db.auth_tokens.findFirst({
    where: { user_id: user.id, kind: 'email_verification' },
    orderBy: { created_at: 'asc' },
    select: { created_at: true },
  });
  const recentTokenCount = await db.auth_tokens.count({
    where: {
      user_id: user.id,
      kind: 'email_verification',
      created_at: { gt: windowStart },
    },
  });
  const initialTokenInWindow =
    firstToken !== null && firstToken.created_at.getTime() > windowStart.getTime() ? 1 : 0;

  if (recentTokenCount - initialTokenInWindow >= resendVerificationLimit) {
    throw new ApiError('RATE_LIMITED', 'Too many verification emails requested. Try again later.', {
      retryAfterSeconds: Math.ceil(resendVerificationWindowMs / 1000),
    });
  }

  const verificationToken = newOpaqueToken();
  const tokenHash = hashToken(verificationToken);
  const verifyUrl = verificationUrl(verificationToken);

  await db.$transaction(async (tx) => {
    await tx.auth_tokens.updateMany({
      where: {
        user_id: user.id,
        kind: 'email_verification',
        used_at: null,
      },
      data: { used_at: now },
    });

    await tx.notification_logs.updateMany({
      where: {
        user_id: user.id,
        channel: 'email',
        template_key: 'auth_verify_email',
        status: 'pending',
      },
      data: { status: 'cancelled' },
    });

    const authToken = await tx.auth_tokens.create({
      data: {
        user_id: user.id,
        kind: 'email_verification',
        token_hash: tokenHash,
        expires_at: new Date(now.getTime() + emailVerificationLifetimeMs),
      },
    });

    await tx.notification_logs.create({
      data: {
        user_id: user.id,
        channel: 'email',
        template_key: 'auth_verify_email',
        to_address: user.email,
        payload: { verification_url: verifyUrl },
        status: 'pending',
        attempts: 0,
        entity_ref: `${user.id}:${authToken.id}`,
      },
    });
  });

  return { sent: true };
}

export type VerifyEmailResult = {
  response: VerifyEmailResponse;
  refreshToken: string;
};

export async function verifyEmailToken(
  token: string,
  context: RequestContext,
): Promise<VerifyEmailResult> {
  await limitVerifyEmailIp(context);

  const db = getDb();
  const tokenHash = hashToken(token);
  const refreshToken = newOpaqueToken();
  const refreshTokenHash = hashToken(refreshToken);
  const now = new Date();

  const result = await db.$transaction(async (tx) => {
    const authToken: AuthTokenWithUser | null = await tx.auth_tokens.findUnique({
      where: { token_hash: tokenHash },
      include: { users: true },
    });

    if (
      authToken === null ||
      authToken.kind !== 'email_verification' ||
      authToken.used_at !== null
    ) {
      throw new ApiError('AUTH_TOKEN_INVALID', 'This verification link is not valid.');
    }

    if (authToken.expires_at.getTime() <= now.getTime()) {
      throw new ApiError('AUTH_TOKEN_EXPIRED', 'This verification link has expired.');
    }

    const user = authToken.users;

    if (user.role !== 'teacher' && user.role !== 'school') {
      throw new ApiError('AUTH_TOKEN_INVALID', 'This verification link is not valid.');
    }

    const role: 'teacher' | 'school' = user.role;

    const consumed = await tx.auth_tokens.updateMany({
      where: { id: authToken.id, used_at: null },
      data: { used_at: now },
    });

    if (consumed.count !== 1) {
      throw new ApiError('AUTH_TOKEN_INVALID', 'This verification link is not valid.');
    }

    const activated = await tx.users.updateMany({
      where: {
        id: user.id,
        account_status: { not: 'suspended' },
      },
      data: {
        email_verified_at: now,
        account_status: 'active',
        last_login_at: now,
      },
    });

    if (activated.count !== 1) {
      throw new ApiError('ACCOUNT_SUSPENDED', 'This account is suspended.');
    }

    await tx.notification_logs.updateMany({
      where: {
        entity_ref: `${user.id}:${authToken.id}`,
        status: 'pending',
      },
      data: { status: 'cancelled' },
    });

    await tx.auth_sessions.create({
      data: {
        user_id: user.id,
        family_id: newFamilyId(),
        refresh_token_hash: refreshTokenHash,
        expires_at: refreshSessionExpiry(now),
        ip: context.ip,
        user_agent: context.userAgent,
      },
    });

    return {
      user,
      role,
    };
  });

  const accessToken = await signAccessToken(result.user.id);

  return {
    response: {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: config.AUTH_ACCESS_TTL_SECONDS,
      user: {
        user_id: result.user.id,
        role: result.role,
        email: result.user.email,
        email_verified: true,
        account_status: 'active',
      },
      next: result.role === 'teacher' ? '/onboarding/teacher' : '/onboarding/school',
    },
    refreshToken,
  };
}

export async function requestPasswordReset(email: string): Promise<{ sent: true }> {
  const db = getDb();
  const user = await db.users.findFirst({
    where: { email },
    select: {
      id: true,
      email: true,
      account_status: true,
      password_hash: true,
    },
  });

  if (user === null || user.password_hash === null || user.account_status !== 'active') {
    return { sent: true };
  }

  const now = new Date();
  const windowStart = new Date(now.getTime() - forgotPasswordWindowMs);
  const recentTokenCount = await db.auth_tokens.count({
    where: {
      user_id: user.id,
      kind: 'password_reset',
      created_at: { gt: windowStart },
    },
  });

  if (recentTokenCount >= forgotPasswordLimit) {
    throw new ApiError(
      'RATE_LIMITED',
      'Too many password reset emails requested. Try again later.',
      {
        retryAfterSeconds: Math.ceil(forgotPasswordWindowMs / 1000),
      },
    );
  }

  const resetToken = newOpaqueToken();
  const tokenHash = hashToken(resetToken);
  const resetUrl = passwordResetUrl(resetToken);

  await db.$transaction(async (tx) => {
    await tx.auth_tokens.updateMany({
      where: {
        user_id: user.id,
        kind: 'password_reset',
        used_at: null,
      },
      data: { used_at: now },
    });

    await tx.notification_logs.updateMany({
      where: {
        user_id: user.id,
        channel: 'email',
        template_key: 'auth_reset_password',
        status: 'pending',
      },
      data: { status: 'cancelled' },
    });

    const authToken = await tx.auth_tokens.create({
      data: {
        user_id: user.id,
        kind: 'password_reset',
        token_hash: tokenHash,
        expires_at: new Date(now.getTime() + passwordResetLifetimeMs),
      },
    });

    await tx.notification_logs.create({
      data: {
        user_id: user.id,
        channel: 'email',
        template_key: 'auth_reset_password',
        to_address: user.email,
        payload: { reset_url: resetUrl },
        status: 'pending',
        attempts: 0,
        entity_ref: `${user.id}:${authToken.id}`,
      },
    });
  });

  return { sent: true };
}

export async function resetPassword(
  input: ResetPasswordRequest,
  context: RequestContext,
): Promise<{ password_changed: true }> {
  await limitResetPasswordIp(context);

  const db = getDb();
  const tokenHash = hashToken(input.token);
  const now = new Date();
  const existing = await db.auth_tokens.findUnique({ where: { token_hash: tokenHash } });

  if (existing === null || existing.kind !== 'password_reset' || existing.used_at !== null) {
    throw new ApiError('AUTH_TOKEN_INVALID', 'This password reset link is not valid.');
  }

  if (existing.expires_at.getTime() <= now.getTime()) {
    throw new ApiError('AUTH_TOKEN_EXPIRED', 'This password reset link has expired.');
  }

  const passwordHash = await hashPassword(input.new_password);

  await db.$transaction(async (tx) => {
    const authToken = await tx.auth_tokens.findUnique({
      where: { token_hash: tokenHash },
    });

    if (authToken === null || authToken.kind !== 'password_reset' || authToken.used_at !== null) {
      throw new ApiError('AUTH_TOKEN_INVALID', 'This password reset link is not valid.');
    }

    if (authToken.expires_at.getTime() <= now.getTime()) {
      throw new ApiError('AUTH_TOKEN_EXPIRED', 'This password reset link has expired.');
    }

    const consumed = await tx.auth_tokens.updateMany({
      where: { id: authToken.id, used_at: null },
      data: { used_at: now },
    });

    if (consumed.count !== 1) {
      throw new ApiError('AUTH_TOKEN_INVALID', 'This password reset link is not valid.');
    }

    await tx.users.update({
      where: { id: authToken.user_id },
      data: {
        password_hash: passwordHash,
        password_changed_at: now,
      },
    });

    await tx.users.updateMany({
      where: { id: authToken.user_id, email_verified_at: null },
      data: { email_verified_at: now },
    });

    await tx.auth_sessions.updateMany({
      where: { user_id: authToken.user_id, revoked_at: null },
      data: { revoked_at: now },
    });

    await tx.notification_logs.updateMany({
      where: {
        entity_ref: `${authToken.user_id}:${authToken.id}`,
        status: 'pending',
      },
      data: { status: 'cancelled' },
    });
  });

  return { password_changed: true };
}

export async function changePassword(
  userId: string,
  input: ChangePasswordRequest,
): Promise<{ password_changed: true }> {
  await limitChangePasswordUser(userId);

  const db = getDb();
  const user = await db.users.findUnique({ where: { id: userId } });

  if (user === null) {
    throw new ApiError('NO_LOCAL_ACCOUNT', 'This account no longer exists.');
  }

  if (
    user.password_hash === null ||
    !(await verifyPassword(user.password_hash, input.current_password))
  ) {
    throw new ApiError('INVALID_CREDENTIALS', 'Current password is incorrect.');
  }

  if (await verifyPassword(user.password_hash, input.new_password)) {
    throw ApiError.validation([
      { field: 'new_password', issue: 'must be different from the current password' },
    ]);
  }

  const passwordHash = await hashPassword(input.new_password);
  const now = new Date();

  await db.$transaction(async (tx) => {
    await tx.users.update({
      where: { id: userId },
      data: {
        password_hash: passwordHash,
        password_changed_at: now,
      },
    });

    await tx.auth_sessions.updateMany({
      where: { user_id: userId, revoked_at: null },
      data: { revoked_at: now },
    });
  });

  return { password_changed: true };
}

export type AdminInviteCreation = {
  user_id: string;
  email: string;
  invite_expires_at: Date;
  invite_url: string;
};

type CreateAdminInviteOptions = {
  allowExistingInactiveAdmin?: boolean;
};

export async function createAdminInvite(
  email: string,
  options: CreateAdminInviteOptions = {},
): Promise<AdminInviteCreation> {
  const db = getDb();
  const existing = await db.users.findFirst({
    where: { email },
    select: { id: true, email: true, role: true, account_status: true },
  });

  if (existing !== null) {
    const canReissue =
      options.allowExistingInactiveAdmin === true &&
      existing.role === 'admin' &&
      existing.account_status === 'inactive';

    if (!canReissue) {
      throw new ApiError('ALREADY_EXISTS', 'An account with this email already exists.');
    }
  }

  const now = new Date();
  const token = newOpaqueToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(now.getTime() + adminInviteLifetimeMs);
  const inviteUrl = adminInviteUrl(token);

  try {
    return await db.$transaction(async (tx) => {
      let user = existing;

      if (user === null) {
        user = await tx.users.create({
          data: {
            email,
            role: 'admin',
            account_status: 'inactive',
            password_hash: null,
            whatsapp_verified: false,
          },
          select: { id: true, email: true, role: true, account_status: true },
        });
      } else {
        await tx.auth_tokens.updateMany({
          where: { user_id: user.id, kind: 'admin_invite', used_at: null },
          data: { used_at: now },
        });

        await tx.notification_logs.updateMany({
          where: {
            user_id: user.id,
            channel: 'email',
            template_key: 'auth_admin_invite',
            status: 'pending',
          },
          data: { status: 'cancelled' },
        });
      }

      const authToken = await tx.auth_tokens.create({
        data: {
          user_id: user.id,
          kind: 'admin_invite',
          token_hash: tokenHash,
          expires_at: expiresAt,
        },
      });

      await tx.notification_logs.create({
        data: {
          user_id: user.id,
          channel: 'email',
          template_key: 'auth_admin_invite',
          to_address: user.email,
          payload: { invite_url: inviteUrl },
          status: 'pending',
          attempts: 0,
          entity_ref: `${user.id}:${authToken.id}`,
        },
      });

      return {
        user_id: user.id,
        email: user.email,
        invite_expires_at: expiresAt,
        invite_url: inviteUrl,
      };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('ALREADY_EXISTS', 'An account with this email already exists.');
    }
    throw error;
  }
}

export async function bootstrapFirstAdmin(email: string): Promise<AdminInviteCreation> {
  const activeAdmin = await getDb().users.findFirst({
    where: { role: 'admin', account_status: 'active' },
    select: { id: true },
  });

  if (activeAdmin !== null) {
    throw new ApiError('ALREADY_EXISTS', 'An active admin already exists.');
  }

  return createAdminInvite(email, { allowExistingInactiveAdmin: true });
}

export type AcceptAdminInviteResult = {
  user_id: string;
  email: string;
  role: 'admin';
  account_status: 'active';
};

export async function acceptAdminInvite(
  input: AcceptInviteRequest,
  context: RequestContext,
): Promise<AcceptAdminInviteResult> {
  await limitInviteAcceptIp(context);

  const db = getDb();
  const tokenHash = hashToken(input.token);
  const now = new Date();
  const existing = await db.auth_tokens.findUnique({
    where: { token_hash: tokenHash },
    include: { users: true },
  });

  if (
    existing === null ||
    existing.kind !== 'admin_invite' ||
    existing.used_at !== null ||
    existing.users.role !== 'admin' ||
    existing.users.account_status !== 'inactive'
  ) {
    throw new ApiError('AUTH_TOKEN_INVALID', 'This invite link is not valid.');
  }

  if (existing.expires_at.getTime() <= now.getTime()) {
    throw new ApiError('AUTH_TOKEN_EXPIRED', 'This invite link has expired.');
  }

  const passwordHash = await hashPassword(input.password);

  return db.$transaction(async (tx) => {
    const authToken = await tx.auth_tokens.findUnique({
      where: { token_hash: tokenHash },
      include: { users: true },
    });

    if (
      authToken === null ||
      authToken.kind !== 'admin_invite' ||
      authToken.used_at !== null ||
      authToken.users.role !== 'admin' ||
      authToken.users.account_status !== 'inactive'
    ) {
      throw new ApiError('AUTH_TOKEN_INVALID', 'This invite link is not valid.');
    }

    if (authToken.expires_at.getTime() <= now.getTime()) {
      throw new ApiError('AUTH_TOKEN_EXPIRED', 'This invite link has expired.');
    }

    const consumed = await tx.auth_tokens.updateMany({
      where: { id: authToken.id, used_at: null },
      data: { used_at: now },
    });

    if (consumed.count !== 1) {
      throw new ApiError('AUTH_TOKEN_INVALID', 'This invite link is not valid.');
    }

    await tx.users.update({
      where: { id: authToken.user_id },
      data: {
        password_hash: passwordHash,
        password_changed_at: now,
        email_verified_at: now,
        account_status: 'active',
      },
    });

    await tx.notification_logs.updateMany({
      where: {
        entity_ref: `${authToken.user_id}:${authToken.id}`,
        status: 'pending',
      },
      data: { status: 'cancelled' },
    });

    return {
      user_id: authToken.user_id,
      email: authToken.users.email,
      role: 'admin' as const,
      account_status: 'active' as const,
    };
  });
}
