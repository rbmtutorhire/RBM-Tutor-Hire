import type {
  ChangeMobileRequest,
  ChangeMobileResponse,
  ResendOtpRequest,
  ResendOtpResponse,
  VerifyMobileRequest,
  VerifyMobileResponse,
} from '@rbm/contracts';

import { devAuthBypass } from '../config.js';
import { hashToken } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { generateOtp, hashOtp, verifyOtpHash } from '../lib/otp.js';

const otpLifetimeMs = 10 * 60 * 1000;
const otpResendCooldownMs = 60 * 1000;
const otpHourlyLimit = 3;
const otpDailyLimit = 5;
const otpChannel = 'whatsapp';
const otpTemplateKey = 'otp_verification';

type TransactionClient = Parameters<Parameters<ReturnType<typeof getDb>['$transaction']>[0]>[0];

function hourlyWindowStart(now: Date): Date {
  return new Date(now.getTime() - 60 * 60 * 1000);
}

function dailyWindowStart(now: Date): Date {
  return new Date(now.getTime() - 24 * 60 * 60 * 1000);
}

async function lockUser(tx: TransactionClient, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT count(*)::int AS acquired FROM (SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))) AS lock`;
}

async function otpEventCounts(
  tx: TransactionClient,
  userId: string,
  now: Date,
): Promise<{ hourly: number; daily: number }> {
  const [hourly, daily] = await Promise.all([
    tx.otp_logs.count({
      where: { user_id: userId, created_at: { gt: hourlyWindowStart(now) } },
    }),
    tx.otp_logs.count({
      where: { user_id: userId, created_at: { gt: dailyWindowStart(now) } },
    }),
  ]);

  return { hourly, daily };
}

async function invalidateOutstandingCodes(
  tx: TransactionClient,
  userId: string,
  now: Date,
): Promise<void> {
  await tx.otp_logs.updateMany({
    where: {
      user_id: userId,
      kind: 'issued',
      verified: false,
      expires_at: { gt: now },
    },
    data: { expires_at: now },
  });

  await tx.notification_logs.updateMany({
    where: {
      user_id: userId,
      channel: otpChannel,
      template_key: otpTemplateKey,
      status: 'pending',
    },
    data: { status: 'cancelled' },
  });
}

async function recordVerifyAttempt(
  tx: TransactionClient,
  userId: string,
  otp: string,
  now: Date,
): Promise<void> {
  await tx.otp_logs.create({
    data: {
      user_id: userId,
      channel: otpChannel,
      kind: 'verify_attempt',
      otp_hash: hashOtp(otp),
      expires_at: now,
      verified: false,
      created_at: now,
    },
  });
}

function rateLimitedError(retryAfterSeconds: number): ApiError {
  return new ApiError('RATE_LIMITED', 'Too many verification code requests. Try again later.', {
    retryAfterSeconds,
  });
}

async function ownMobile(
  userId: string,
  mobile: string,
): Promise<{ id: string; mobile: string; pendingMobile: string | null }> {
  const user = await getDb().users.findUnique({
    where: { id: userId },
    select: { id: true, mobile: true, pending_mobile: true },
  });

  if (user === null) {
    throw new ApiError('NO_LOCAL_ACCOUNT', 'This account no longer exists.');
  }

  if (user.mobile !== mobile && user.pending_mobile !== mobile) {
    throw ApiError.forbidden('You can only verify your own mobile number.');
  }

  return {
    id: user.id,
    mobile,
    pendingMobile: user.pending_mobile,
  };
}

async function revokeOtherSessions(
  tx: TransactionClient,
  userId: string,
  refreshToken: string | undefined,
  now: Date,
): Promise<void> {
  let currentFamilyId: string | null = null;

  if (refreshToken !== undefined) {
    const session = await tx.auth_sessions.findUnique({
      where: { refresh_token_hash: hashToken(refreshToken) },
      select: { family_id: true, revoked_at: true },
    });

    if (session !== null && session.revoked_at === null) {
      currentFamilyId = session.family_id;
    }
  }

  await tx.auth_sessions.updateMany({
    where: {
      user_id: userId,
      revoked_at: null,
      ...(currentFamilyId === null ? {} : { family_id: { not: currentFamilyId } }),
    },
    data: { revoked_at: now },
  });
}

async function recordMobileStepSaved(
  tx: TransactionClient,
  userId: string,
  now: Date,
): Promise<void> {
  const teacher = await tx.teachers.findUnique({
    where: { user_id: userId },
    select: { id: true },
  });

  if (teacher === null) {
    return;
  }

  await tx.onboarding_events.create({
    data: {
      user_id: userId,
      role: 'teacher',
      teacher_id: teacher.id,
      event_name: 'step_saved',
      step: 'mobile_verification',
      properties: {},
      created_at: now,
    },
  });
}

async function promotePendingMobile(
  tx: TransactionClient,
  userId: string,
  mobile: string,
  refreshToken: string | undefined,
  now: Date,
): Promise<void> {
  await tx.users.update({
    where: { id: userId },
    data: {
      mobile,
      pending_mobile: null,
      pending_mobile_requested_at: null,
      whatsapp_verified: true,
    },
  });

  await revokeOtherSessions(tx, userId, refreshToken, now);
  await recordMobileStepSaved(tx, userId, now);
}

export async function changeMobile(
  userId: string,
  input: ChangeMobileRequest,
): Promise<ChangeMobileResponse> {
  const db = getDb();
  const current = await db.users.findUnique({
    where: { id: userId },
    select: { id: true, mobile: true },
  });

  if (current === null) {
    throw new ApiError('NO_LOCAL_ACCOUNT', 'This account no longer exists.');
  }

  if (current.mobile === input.mobile) {
    throw ApiError.validation([
      { field: 'mobile', issue: 'must be different from the current number' },
    ]);
  }

  const conflict = await db.users.findFirst({
    where: {
      id: { not: userId },
      OR: [{ mobile: input.mobile }, { pending_mobile: input.mobile }],
    },
    select: { id: true },
  });

  if (conflict !== null) {
    throw new ApiError('ALREADY_EXISTS', 'This mobile number is already in use.');
  }

  const now = new Date();

  if (devAuthBypass()) {
    await db.users.update({
      where: { id: userId },
      data: {
        pending_mobile: input.mobile,
        pending_mobile_requested_at: now,
      },
    });

    return { pending_mobile: input.mobile, otp_sent: true, expires_in: 600 };
  }

  const otp = generateOtp();
  const otpHash = hashOtp(otp);
  const expiresAt = new Date(now.getTime() + otpLifetimeMs);

  const outcome = await db.$transaction(async (tx) => {
    await lockUser(tx, userId);

    const counts = await otpEventCounts(tx, userId, now);

    if (counts.hourly >= otpHourlyLimit || counts.daily >= otpDailyLimit) {
      await invalidateOutstandingCodes(tx, userId, now);
      return {
        status: 'rate_limited' as const,
        retryAfterSeconds: counts.daily >= otpDailyLimit ? 86_400 : 3_600,
      };
    }

    const latestIssued = await tx.otp_logs.findFirst({
      where: { user_id: userId, kind: 'issued' },
      orderBy: { created_at: 'desc' },
      select: { created_at: true },
    });

    if (latestIssued !== null) {
      const elapsed = now.getTime() - latestIssued.created_at.getTime();

      if (elapsed < otpResendCooldownMs) {
        return {
          status: 'rate_limited' as const,
          retryAfterSeconds: Math.max(1, Math.ceil((otpResendCooldownMs - elapsed) / 1000)),
        };
      }
    }

    await invalidateOutstandingCodes(tx, userId, now);

    await tx.users.update({
      where: { id: userId },
      data: {
        pending_mobile: input.mobile,
        pending_mobile_requested_at: now,
      },
    });

    const otpLog = await tx.otp_logs.create({
      data: {
        user_id: userId,
        channel: otpChannel,
        kind: 'issued',
        otp_hash: otpHash,
        expires_at: expiresAt,
        verified: false,
        created_at: now,
      },
    });

    await tx.notification_logs.create({
      data: {
        user_id: userId,
        channel: otpChannel,
        template_key: otpTemplateKey,
        to_address: input.mobile,
        payload: { channel: 'WhatsApp', otp },
        status: 'pending',
        attempts: 0,
        entity_ref: otpLog.id,
      },
    });

    return { status: 'issued' as const };
  });

  if (outcome.status === 'rate_limited') {
    throw rateLimitedError(outcome.retryAfterSeconds);
  }

  return { pending_mobile: input.mobile, otp_sent: true, expires_in: 600 };
}

export async function resendOtp(
  userId: string,
  input: ResendOtpRequest,
): Promise<ResendOtpResponse> {
  const user = await ownMobile(userId, input.mobile);

  if (devAuthBypass()) {
    return { channel: 'whatsapp', sent: true, expires_in: 600 };
  }

  const db = getDb();
  const now = new Date();
  const otp = generateOtp();
  const otpHash = hashOtp(otp);
  const expiresAt = new Date(now.getTime() + otpLifetimeMs);

  const outcome = await db.$transaction(async (tx) => {
    await lockUser(tx, userId);

    const counts = await otpEventCounts(tx, userId, now);

    if (counts.hourly >= otpHourlyLimit || counts.daily >= otpDailyLimit) {
      await invalidateOutstandingCodes(tx, userId, now);
      return {
        status: 'rate_limited' as const,
        retryAfterSeconds: counts.daily >= otpDailyLimit ? 86_400 : 3_600,
      };
    }

    const latestIssued = await tx.otp_logs.findFirst({
      where: { user_id: userId, kind: 'issued' },
      orderBy: { created_at: 'desc' },
      select: { created_at: true },
    });

    if (latestIssued !== null) {
      const elapsed = now.getTime() - latestIssued.created_at.getTime();

      if (elapsed < otpResendCooldownMs) {
        return {
          status: 'rate_limited' as const,
          retryAfterSeconds: Math.max(1, Math.ceil((otpResendCooldownMs - elapsed) / 1000)),
        };
      }
    }

    await invalidateOutstandingCodes(tx, userId, now);

    const otpLog = await tx.otp_logs.create({
      data: {
        user_id: userId,
        channel: otpChannel,
        kind: 'issued',
        otp_hash: otpHash,
        expires_at: expiresAt,
        verified: false,
        created_at: now,
      },
    });

    await tx.notification_logs.create({
      data: {
        user_id: userId,
        channel: otpChannel,
        template_key: otpTemplateKey,
        to_address: user.mobile,
        payload: { channel: 'WhatsApp', otp },
        status: 'pending',
        attempts: 0,
        entity_ref: otpLog.id,
      },
    });

    return { status: 'issued' as const };
  });

  if (outcome.status === 'rate_limited') {
    throw rateLimitedError(outcome.retryAfterSeconds);
  }

  return { channel: 'whatsapp', sent: true, expires_in: 600 };
}

export async function verifyMobileOtp(
  userId: string,
  input: VerifyMobileRequest,
  refreshToken?: string,
): Promise<VerifyMobileResponse> {
  const user = await ownMobile(userId, input.mobile);
  const now = new Date();

  if (devAuthBypass()) {
    if (input.otp !== '123456') {
      throw new ApiError('OTP_INVALID', 'The verification code is incorrect.');
    }

    await getDb().$transaction(async (tx) => {
      if (input.mobile === user.pendingMobile) {
        await promotePendingMobile(tx, userId, input.mobile, refreshToken, now);
        return;
      }

      await tx.users.update({
        where: { id: userId },
        data: { whatsapp_verified: true },
      });
      await recordMobileStepSaved(tx, userId, now);
    });

    return { whatsapp_verified: true };
  }

  const db = getDb();

  const outcome = await db.$transaction(async (tx) => {
    await lockUser(tx, userId);

    const counts = await otpEventCounts(tx, userId, now);

    if (counts.hourly >= otpHourlyLimit || counts.daily >= otpDailyLimit) {
      await invalidateOutstandingCodes(tx, userId, now);
      return {
        status: 'rate_limited' as const,
        retryAfterSeconds: counts.daily >= otpDailyLimit ? 86_400 : 3_600,
      };
    }

    const issued = await tx.otp_logs.findFirst({
      where: { user_id: userId, kind: 'issued', verified: false },
      orderBy: { created_at: 'desc' },
    });

    if (issued === null) {
      await recordVerifyAttempt(tx, userId, input.otp, now);
      return { status: 'invalid' as const };
    }

    if (issued.expires_at === null || issued.expires_at.getTime() <= now.getTime()) {
      await recordVerifyAttempt(tx, userId, input.otp, now);
      return { status: 'expired' as const };
    }

    if (!verifyOtpHash(input.otp, issued.otp_hash)) {
      await recordVerifyAttempt(tx, userId, input.otp, now);
      return { status: 'invalid' as const };
    }

    await recordVerifyAttempt(tx, userId, input.otp, now);

    const verified = await tx.otp_logs.updateMany({
      where: { id: issued.id, verified: false },
      data: { verified: true },
    });

    if (verified.count !== 1) {
      return { status: 'invalid' as const };
    }

    if (input.mobile === user.pendingMobile) {
      await promotePendingMobile(tx, userId, input.mobile, refreshToken, now);
    } else {
      await tx.users.update({
        where: { id: userId },
        data: { whatsapp_verified: true },
      });
      await recordMobileStepSaved(tx, userId, now);
    }

    await tx.notification_logs.updateMany({
      where: { entity_ref: issued.id, status: 'pending' },
      data: { status: 'cancelled' },
    });

    return { status: 'verified' as const };
  });

  if (outcome.status === 'rate_limited') {
    throw rateLimitedError(outcome.retryAfterSeconds);
  }

  if (outcome.status === 'expired') {
    throw new ApiError('OTP_EXPIRED', 'The verification code has expired.');
  }

  if (outcome.status === 'invalid') {
    throw new ApiError('OTP_INVALID', 'The verification code is incorrect.');
  }

  return { whatsapp_verified: true };
}
