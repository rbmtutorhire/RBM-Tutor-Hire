import { describe, expect, it } from 'vitest';

import {
  acceptInviteResponseSchema,
  adminInviteResponseSchema,
  banUserRequestSchema,
  banUserResponseSchema,
  emailSchema,
  forgotPasswordResponseSchema,
  legalCurrentResponseSchema,
  loginResponseSchema,
  passwordChangedResponseSchema,
  refreshResponseSchema,
  registerRequestSchema,
  resendOtpResponseSchema,
  resendVerificationResponseSchema,
  resetPasswordRequestSchema,
  sessionUserSchema,
  verifyMobileResponseSchema,
} from '../src/auth.js';
import { errorBodySchema } from '../src/envelope.js';

describe('auth contracts', () => {
  it('normalises email addresses', () => {
    expect(emailSchema.parse('  Principal@Example.COM ')).toBe('principal@example.com');
  });

  it('accepts a teacher registration with consents and an Indian mobile', () => {
    const result = registerRequestSchema.parse({
      email: 'Teacher@Example.com',
      password: 'correct horse battery staple',
      role: 'teacher',
      full_name: 'Asha Rao',
      mobile: '9876543210',
      consents: { terms_version: '2026-12-01', privacy_version: '2026-12-01' },
    });

    expect(result.email).toBe('teacher@example.com');
    expect(result.mobile).toBe('9876543210');
  });

  it('requires school-specific registration fields', () => {
    const result = registerRequestSchema.safeParse({
      email: 'school@example.com',
      password: 'correct horse battery staple',
      role: 'school',
      school_name: 'Example School',
      mobile: '9876543210',
      consents: { terms_version: '2026-12-01', privacy_version: '2026-12-01' },
    });

    expect(result.success).toBe(false);
  });

  it('accepts an admin registration body so the route can return 403', () => {
    const result = registerRequestSchema.safeParse({
      email: 'admin@example.com',
      password: 'correct horse battery staple',
      role: 'admin',
      mobile: '9876543210',
      consents: { terms_version: '2026-12-01', privacy_version: '2026-12-01' },
    });

    expect(result.success).toBe(true);
  });

  it('rejects a common password', () => {
    expect(
      registerRequestSchema.safeParse({
        email: 'teacher@example.com',
        password: 'password123',
        role: 'teacher',
        full_name: 'Asha Rao',
        mobile: '9876543210',
        consents: { terms_version: '2026-12-01', privacy_version: '2026-12-01' },
      }).success,
    ).toBe(false);
  });

  it('requires a reason only when banning', () => {
    expect(banUserRequestSchema.safeParse({ ban: false }).success).toBe(true);
    expect(banUserRequestSchema.safeParse({ ban: true }).success).toBe(false);
    expect(banUserRequestSchema.safeParse({ ban: true, reason: 'Three strikes' }).success).toBe(
      true,
    );
  });

  it('rejects a short reset password', () => {
    expect(
      resetPasswordRequestSchema.safeParse({ token: 'token', new_password: 'short' }).success,
    ).toBe(false);
  });

  it('parses OTP verification responses', () => {
    expect(verifyMobileResponseSchema.parse({ whatsapp_verified: true })).toEqual({
      whatsapp_verified: true,
    });
    expect(() => verifyMobileResponseSchema.parse({ whatsapp_verified: false })).toThrow();

    expect(
      resendOtpResponseSchema.parse({ channel: 'whatsapp', sent: true, expires_in: 600 }),
    ).toEqual({ channel: 'whatsapp', sent: true, expires_in: 600 });
    expect(() =>
      resendOtpResponseSchema.parse({ channel: 'email', sent: true, expires_in: 600 }),
    ).toThrow();
  });

  it('parses login, refresh, session and resend verification responses', () => {
    expect(
      loginResponseSchema.parse({
        access_token: 'jwt',
        token_type: 'Bearer',
        expires_in: 900,
        user: {
          user_id: '00000000-0000-4000-8000-000000000001',
          role: 'teacher',
          email: 'teacher@example.com',
          email_verified: true,
        },
      }),
    ).toMatchObject({ token_type: 'Bearer' });

    expect(
      refreshResponseSchema.parse({
        access_token: 'jwt',
        token_type: 'Bearer',
        expires_in: 900,
      }),
    ).toMatchObject({ expires_in: 900 });

    expect(
      sessionUserSchema.parse({
        user_id: '00000000-0000-4000-8000-000000000001',
        role: 'teacher',
        email: 'teacher@example.com',
        mobile: '9876543210',
        whatsapp_verified: false,
        email_verified: true,
        account_status: 'active',
        profile_completed: false,
      }),
    ).toMatchObject({ role: 'teacher', profile_completed: false });

    expect(resendVerificationResponseSchema.parse({ sent: true })).toEqual({ sent: true });
    expect(forgotPasswordResponseSchema.parse({ sent: true })).toEqual({ sent: true });
    expect(passwordChangedResponseSchema.parse({ password_changed: true })).toEqual({
      password_changed: true,
    });

    expect(
      adminInviteResponseSchema.parse({
        user_id: '00000000-0000-4000-8000-000000000001',
        email: 'admin@example.com',
        role: 'admin',
        account_status: 'inactive',
        full_name: 'Admin User',
        mobile: '9876543210',
        admin_role_id: '00000000-0000-4000-8000-000000000002',
        invite_expires_at: '2026-12-08T00:00:00.000Z',
      }),
    ).toMatchObject({ role: 'admin', account_status: 'inactive' });

    expect(
      acceptInviteResponseSchema.parse({
        user_id: '00000000-0000-4000-8000-000000000001',
        email: 'admin@example.com',
        role: 'admin',
        account_status: 'active',
      }),
    ).toMatchObject({ account_status: 'active' });

    expect(
      banUserResponseSchema.parse({
        user_id: '00000000-0000-4000-8000-000000000001',
        role: 'teacher',
        account_status: 'suspended',
        is_banned: true,
      }),
    ).toMatchObject({ is_banned: true });
  });

  it('parses the current legal documents response', () => {
    expect(
      legalCurrentResponseSchema.parse({
        terms: {
          version: '2026-12-01',
          url: '/legal/terms',
          effective_at: '2026-12-01T00:00:00Z',
          content_hash: null,
        },
        privacy: {
          version: '2026-12-01',
          url: '/legal/privacy',
          effective_at: '2026-12-01T00:00:00Z',
          content_hash: null,
        },
      }),
    ).toMatchObject({
      terms: { version: '2026-12-01' },
      privacy: { version: '2026-12-01' },
    });
  });
});

describe('error envelope', () => {
  it('requires fields on 400 responses', () => {
    expect(
      errorBodySchema.safeParse({ code: 'VALIDATION_ERROR', message: 'Invalid request.' }).success,
    ).toBe(false);
  });

  it('allows a 400 with fields', () => {
    expect(
      errorBodySchema.parse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid request.',
        fields: [{ field: 'email', issue: 'must be an email' }],
      }),
    ).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Invalid request.',
      fields: [{ field: 'email', issue: 'must be an email' }],
    });
  });

  it('requires request_id on 500 responses', () => {
    expect(
      errorBodySchema.safeParse({ code: 'INTERNAL_ERROR', message: 'Unexpected error.' }).success,
    ).toBe(false);
  });

  it('rejects details on codes other than INVOICE_EXISTS', () => {
    expect(
      errorBodySchema.safeParse({
        code: 'NOT_FOUND',
        message: 'Not found.',
        details: { id: 'x' },
      }).success,
    ).toBe(false);
  });
});
