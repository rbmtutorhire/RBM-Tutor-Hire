import type {
  SchoolContactEmailRequestResponse,
  SchoolContactEmailVerifyRequest,
  SchoolContactEmailVerifyResponse,
  SchoolContactPhoneOtpRequestResponse,
  SchoolContactPhoneVerifyRequest,
  SchoolContactPhoneVerifyResponse,
} from '@rbm/contracts';
import { randomBytes } from 'node:crypto';

import { devAuthBypass, webBaseUrl } from '../config.js';
import { hashToken } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { generateOtp, hashOtp, verifyOtpHash } from '../lib/otp.js';
import { schoolForUser } from './school-access.js';

const otpLifetimeMs = 10 * 60 * 1000;
const otpResendCooldownMs = 60 * 1000;
const otpHourlyLimit = 3;
const otpDailyLimit = 5;
const emailTokenLifetimeMs = 24 * 60 * 60 * 1000;
const emailResendCooldownMs = 60 * 1000;
const emailHourlyLimit = 5;
const otpTemplateKey = 'otp_verification';
const emailTemplateKey = 'school_contact_verify';

function rateLimited(retryAfterSeconds: number): ApiError {
  return new ApiError('RATE_LIMITED', 'Too many verification requests. Try again later.', {
    retryAfterSeconds,
  });
}

export async function requestSchoolContactPhoneOtp(
  userId: string,
): Promise<SchoolContactPhoneOtpRequestResponse> {
  const school = await schoolForUser(userId);

  if (school.phone === null || school.phone.trim().length === 0) {
    throw ApiError.validation([
      { field: 'phone', issue: 'must be saved before requesting verification' },
    ]);
  }

  if (devAuthBypass()) {
    return { channel: 'whatsapp', sent: true, expires_in: 600 };
  }

  const db = getDb();
  const now = new Date();
  const hourlyStart = new Date(now.getTime() - 60 * 60 * 1000);
  const dailyStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const result = await db.$transaction(async (tx) => {
    const [hourly, daily, latest] = await Promise.all([
      tx.otp_logs.count({
        where: {
          user_id: userId,
          kind: 'school_contact_phone',
          created_at: { gt: hourlyStart },
        },
      }),
      tx.otp_logs.count({
        where: {
          user_id: userId,
          kind: 'school_contact_phone',
          created_at: { gt: dailyStart },
        },
      }),
      tx.otp_logs.findFirst({
        where: { user_id: userId, kind: 'school_contact_phone' },
        orderBy: { created_at: 'desc' },
        select: { created_at: true },
      }),
    ]);

    if (hourly >= otpHourlyLimit || daily >= otpDailyLimit) {
      return {
        status: 'rate_limited' as const,
        retryAfterSeconds: daily >= otpDailyLimit ? 86_400 : 3_600,
      };
    }

    if (latest !== null) {
      const elapsed = now.getTime() - latest.created_at.getTime();

      if (elapsed < otpResendCooldownMs) {
        return {
          status: 'rate_limited' as const,
          retryAfterSeconds: Math.max(1, Math.ceil((otpResendCooldownMs - elapsed) / 1000)),
        };
      }
    }

    await tx.otp_logs.updateMany({
      where: {
        user_id: userId,
        kind: 'school_contact_phone',
        verified: false,
        expires_at: { gt: now },
      },
      data: { expires_at: now },
    });

    const otp = generateOtp();
    const otpLog = await tx.otp_logs.create({
      data: {
        user_id: userId,
        channel: 'whatsapp',
        kind: 'school_contact_phone',
        otp_hash: hashOtp(otp),
        expires_at: new Date(now.getTime() + otpLifetimeMs),
        verified: false,
        created_at: now,
      },
    });

    await tx.notification_logs.create({
      data: {
        user_id: userId,
        channel: 'whatsapp',
        template_key: otpTemplateKey,
        to_address: school.phone as string,
        payload: { channel: 'WhatsApp', otp },
        status: 'pending',
        attempts: 0,
        entity_ref: otpLog.id,
        created_at: now,
      },
    });

    return { status: 'issued' as const };
  });

  if (result.status === 'rate_limited') {
    throw rateLimited(result.retryAfterSeconds);
  }

  return { channel: 'whatsapp', sent: true, expires_in: 600 };
}

async function markContactPhoneVerified(userId: string, now: Date): Promise<void> {
  await getDb().schools.update({
    where: { user_id: userId },
    data: { contact_phone_verified_at: now, updated_at: now },
  });
}

export async function verifySchoolContactPhoneOtp(
  userId: string,
  input: SchoolContactPhoneVerifyRequest,
): Promise<SchoolContactPhoneVerifyResponse> {
  await schoolForUser(userId);
  const now = new Date();

  if (devAuthBypass()) {
    if (input.otp !== '123456') {
      throw new ApiError('OTP_INVALID', 'The verification code is incorrect.');
    }

    await markContactPhoneVerified(userId, now);
    return { contact_phone_verified: true };
  }

  const db = getDb();

  const result = await db.$transaction(async (tx) => {
    const issued = await tx.otp_logs.findFirst({
      where: { user_id: userId, kind: 'school_contact_phone', verified: false },
      orderBy: { created_at: 'desc' },
    });

    if (issued === null) {
      return { status: 'invalid' as const };
    }

    if (issued.expires_at === null || issued.expires_at.getTime() <= now.getTime()) {
      return { status: 'expired' as const };
    }

    if (!verifyOtpHash(input.otp, issued.otp_hash)) {
      return { status: 'invalid' as const };
    }

    const verified = await tx.otp_logs.updateMany({
      where: { id: issued.id, verified: false },
      data: { verified: true },
    });

    if (verified.count !== 1) {
      return { status: 'invalid' as const };
    }

    await tx.notification_logs.updateMany({
      where: { entity_ref: issued.id, status: 'pending' },
      data: { status: 'cancelled' },
    });

    return { status: 'verified' as const };
  });

  if (result.status === 'expired') {
    throw new ApiError('OTP_EXPIRED', 'The verification code has expired.');
  }

  if (result.status === 'invalid') {
    throw new ApiError('OTP_INVALID', 'The verification code is incorrect.');
  }

  await markContactPhoneVerified(userId, now);

  return { contact_phone_verified: true };
}

export async function requestSchoolContactEmailVerification(
  userId: string,
): Promise<SchoolContactEmailRequestResponse> {
  const school = await schoolForUser(userId);

  if (school.email === null || school.email.trim().length === 0) {
    throw ApiError.validation([
      { field: 'email', issue: 'must be saved before requesting verification' },
    ]);
  }

  if (devAuthBypass()) {
    const now = new Date();

    await getDb().schools.update({
      where: { id: school.id },
      data: {
        contact_email_verified_at: now,
        contact_email_token_hash: null,
        contact_email_token_expires_at: null,
        contact_email_token_sent_at: null,
        updated_at: now,
      },
    });

    return { sent: true, expires_in: 86_400 };
  }

  const db = getDb();
  const now = new Date();
  const hourlyStart = new Date(now.getTime() - 60 * 60 * 1000);

  if (school.contact_email_token_sent_at !== null) {
    const elapsed = now.getTime() - school.contact_email_token_sent_at.getTime();

    if (elapsed < emailResendCooldownMs) {
      throw rateLimited(Math.max(1, Math.ceil((emailResendCooldownMs - elapsed) / 1000)));
    }
  }

  const recent = await db.notification_logs.count({
    where: {
      user_id: userId,
      template_key: emailTemplateKey,
      channel: 'email',
      created_at: { gt: hourlyStart },
    },
  });

  if (recent >= emailHourlyLimit) {
    throw rateLimited(3_600);
  }

  const token = randomBytes(32).toString('hex');
  const expiresAt = new Date(now.getTime() + emailTokenLifetimeMs);

  await db.schools.update({
    where: { id: school.id },
    data: {
      contact_email_token_hash: hashToken(token),
      contact_email_token_expires_at: expiresAt,
      contact_email_token_sent_at: now,
      updated_at: now,
    },
  });

  await db.notification_logs.create({
    data: {
      user_id: userId,
      channel: 'email',
      template_key: emailTemplateKey,
      to_address: school.email,
      payload: {
        email: school.email,
        school_name: school.name,
        url: `${webBaseUrl()}/school/contact/verify?token=${token}`,
      },
      status: 'pending',
      attempts: 0,
      entity_ref: `${school.id}:${now.getTime()}`,
      created_at: now,
    },
  });

  return { sent: true, expires_in: 86_400 };
}

export async function verifySchoolContactEmail(
  input: SchoolContactEmailVerifyRequest,
): Promise<SchoolContactEmailVerifyResponse> {
  const tokenHash = hashToken(input.token);
  const school = await getDb().schools.findUnique({
    where: { contact_email_token_hash: tokenHash },
  });

  if (school === null) {
    throw new ApiError('AUTH_TOKEN_INVALID', 'This verification link is not valid.');
  }

  const now = new Date();

  if (
    school.contact_email_token_expires_at === null ||
    school.contact_email_token_expires_at.getTime() <= now.getTime()
  ) {
    throw new ApiError('AUTH_TOKEN_EXPIRED', 'This verification link has expired.');
  }

  await getDb().schools.update({
    where: { id: school.id },
    data: {
      contact_email_verified_at: now,
      contact_email_token_hash: null,
      contact_email_token_expires_at: null,
      contact_email_token_sent_at: null,
      updated_at: now,
    },
  });

  return { contact_email_verified: true };
}
