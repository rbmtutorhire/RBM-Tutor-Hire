import { z } from 'zod';

export const roleSchema = z.enum(['teacher', 'school', 'admin']);
export const publicRegistrationRoleSchema = z.enum(['teacher', 'school']);
export const accountStatusSchema = z.enum(['draft', 'inactive', 'active', 'suspended']);

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
export const mobileSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, 'must be a 10-digit Indian mobile number');

const commonPasswords = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '11111111',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'qwertyuiop',
  'admin123',
  'admin@123',
  'letmein',
  'welcome',
  'welcome1',
  'iloveyou',
  'abc12345',
  'football',
  'baseball',
  'sunshine',
  'princess',
  'dragon',
  'monkey',
  'teacher123',
  'school123',
]);

export const passwordSchema = z
  .string()
  .min(8)
  .max(128)
  .refine((value) => !commonPasswords.has(value.toLowerCase()), 'is too common');

export const legalConsentsRequestSchema = z.object({
  terms_version: z.string().trim().min(1).max(100),
  privacy_version: z.string().trim().min(1).max(100),
});

export type LegalConsentsRequest = z.infer<typeof legalConsentsRequestSchema>;

export const registerRequestSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    role: roleSchema,
    full_name: z.string().trim().min(1).max(200).optional(),
    school_name: z.string().trim().min(1).max(300).optional(),
    contact_person: z.string().trim().min(1).max(200).optional(),
    mobile: mobileSchema,
    consents: legalConsentsRequestSchema,
  })
  .superRefine((value, context) => {
    if (value.role === 'teacher' && value.full_name === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['full_name'],
        message: 'is required when role is teacher',
      });
    }

    if (value.role === 'school') {
      if (value.school_name === undefined) {
        context.addIssue({
          code: 'custom',
          path: ['school_name'],
          message: 'is required when role is school',
        });
      }
      if (value.contact_person === undefined) {
        context.addIssue({
          code: 'custom',
          path: ['contact_person'],
          message: 'is required when role is school',
        });
      }
    }
  });

export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const registerResponseSchema = z.object({
  user_id: z.string().uuid(),
  email: z.string().email(),
  role: publicRegistrationRoleSchema,
  email_verified: z.literal(false),
  account_status: z.literal('draft'),
});

export type RegisterResponse = z.infer<typeof registerResponseSchema>;

export const legalDocumentSchema = z.object({
  version: z.string().min(1),
  url: z.string().min(1),
  effective_at: z.iso.datetime({ offset: true }),
  content_hash: z.string().nullable(),
});

export type LegalDocument = z.infer<typeof legalDocumentSchema>;

export const legalCurrentResponseSchema = z.object({
  terms: legalDocumentSchema,
  privacy: legalDocumentSchema,
});

export type LegalCurrentResponse = z.infer<typeof legalCurrentResponseSchema>;

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const sessionUserSchema = z.object({
  user_id: z.string().uuid(),
  role: roleSchema,
  email: z.string().email(),
  mobile: z.string().nullable(),
  whatsapp_verified: z.boolean(),
  email_verified: z.boolean(),
  account_status: accountStatusSchema,
  profile_completed: z.boolean(),
});

export type SessionUser = z.infer<typeof sessionUserSchema>;

export const loginResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.literal('Bearer'),
  expires_in: z.number().int().positive(),
  user: z.object({
    user_id: z.string().uuid(),
    role: roleSchema,
    email: z.string().email(),
    email_verified: z.boolean(),
  }),
});

export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const verifyEmailResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.literal('Bearer'),
  expires_in: z.number().int().positive(),
  user: z.object({
    user_id: z.string().uuid(),
    role: publicRegistrationRoleSchema,
    email: z.string().email(),
    email_verified: z.literal(true),
    account_status: z.literal('active'),
  }),
  next: z.enum(['/onboarding/teacher', '/onboarding/school']),
});

export type VerifyEmailResponse = z.infer<typeof verifyEmailResponseSchema>;

export const refreshResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.literal('Bearer'),
  expires_in: z.number().int().positive(),
});

export type RefreshResponse = z.infer<typeof refreshResponseSchema>;

export const resendVerificationResponseSchema = z.object({
  sent: z.literal(true),
});

export type ResendVerificationResponse = z.infer<typeof resendVerificationResponseSchema>;

export const verifyMobileRequestSchema = z.object({
  mobile: mobileSchema,
  otp: z.string().regex(/^\d{6}$/, 'must be a six-digit code'),
});

export type VerifyMobileRequest = z.infer<typeof verifyMobileRequestSchema>;

export const verifyMobileResponseSchema = z.object({
  whatsapp_verified: z.literal(true),
});

export type VerifyMobileResponse = z.infer<typeof verifyMobileResponseSchema>;

export const changeMobileRequestSchema = z.object({
  mobile: mobileSchema,
});

export type ChangeMobileRequest = z.infer<typeof changeMobileRequestSchema>;

export const changeMobileResponseSchema = z.object({
  pending_mobile: z.string(),
  otp_sent: z.literal(true),
  expires_in: z.literal(600),
});

export type ChangeMobileResponse = z.infer<typeof changeMobileResponseSchema>;

export const resendOtpRequestSchema = z.object({
  channel: z.literal('whatsapp'),
  mobile: mobileSchema,
});

export type ResendOtpRequest = z.infer<typeof resendOtpRequestSchema>;

export const resendOtpResponseSchema = z.object({
  channel: z.literal('whatsapp'),
  sent: z.literal(true),
  expires_in: z.literal(600),
});

export type ResendOtpResponse = z.infer<typeof resendOtpResponseSchema>;

export const emailTokenRequestSchema = z.object({
  token: z.string().min(1),
});

export type EmailTokenRequest = z.infer<typeof emailTokenRequestSchema>;

export const resendVerificationRequestSchema = z.object({
  email: emailSchema,
});

export type ResendVerificationRequest = z.infer<typeof resendVerificationRequestSchema>;

export const forgotPasswordRequestSchema = z.object({
  email: emailSchema,
});

export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const forgotPasswordResponseSchema = z.object({
  sent: z.literal(true),
});

export type ForgotPasswordResponse = z.infer<typeof forgotPasswordResponseSchema>;

export const resetPasswordRequestSchema = z.object({
  token: z.string().min(1),
  new_password: passwordSchema,
});

export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

export const changePasswordRequestSchema = z.object({
  current_password: z.string().min(1).max(128),
  new_password: passwordSchema,
});

export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const passwordChangedResponseSchema = z.object({
  password_changed: z.literal(true),
});

export type PasswordChangedResponse = z.infer<typeof passwordChangedResponseSchema>;

export const acceptInviteRequestSchema = z.object({
  token: z.string().min(1),
  password: passwordSchema,
});

export type AcceptInviteRequest = z.infer<typeof acceptInviteRequestSchema>;

export const adminInviteRequestSchema = z.object({
  email: emailSchema,
});

export type AdminInviteRequest = z.infer<typeof adminInviteRequestSchema>;

export const adminInviteResponseSchema = z.object({
  user_id: z.string().uuid(),
  email: z.string().email(),
  role: z.literal('admin'),
  account_status: z.literal('inactive'),
  invite_expires_at: z.iso.datetime({ offset: true }),
});

export type AdminInviteResponse = z.infer<typeof adminInviteResponseSchema>;

export const acceptInviteResponseSchema = z.object({
  user_id: z.string().uuid(),
  email: z.string().email(),
  role: z.literal('admin'),
  account_status: z.literal('active'),
});

export type AcceptInviteResponse = z.infer<typeof acceptInviteResponseSchema>;

export const banUserResponseSchema = z.object({
  user_id: z.string().uuid(),
  role: z.literal('teacher'),
  account_status: accountStatusSchema,
  is_banned: z.boolean(),
});

export type BanUserResponse = z.infer<typeof banUserResponseSchema>;

export const banUserRequestSchema = z
  .object({
    ban: z.boolean(),
    reason: z.string().trim().min(1).optional(),
  })
  .superRefine((value, context) => {
    if (value.ban && value.reason === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'reason is required when ban is true',
      });
    }
  });

export type BanUserRequest = z.infer<typeof banUserRequestSchema>;
