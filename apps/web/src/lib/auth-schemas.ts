import { emailSchema, mobileSchema, passwordSchema } from '@rbm/contracts';
import { z } from 'zod';

export const loginFormSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password').max(128),
});

export const registerFormSchema = z
  .object({
    role: z.enum(['teacher', 'school']),
    full_name: z.string().trim().max(200).optional(),
    school_name: z.string().trim().max(300).optional(),
    contact_person: z.string().trim().max(200).optional(),
    email: emailSchema,
    mobile: mobileSchema,
    password: passwordSchema,
    confirm_password: z.string().min(1, 'Confirm your password'),
    agree: z.boolean().refine((value) => value, 'Accept the terms and privacy policy'),
  })
  .superRefine((value, context) => {
    if (
      value.role === 'teacher' &&
      (value.full_name === undefined || value.full_name.length === 0)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['full_name'],
        message: 'Enter your full name',
      });
    }

    if (value.role === 'school') {
      if (value.school_name === undefined || value.school_name.length === 0) {
        context.addIssue({
          code: 'custom',
          path: ['school_name'],
          message: 'Enter the school name',
        });
      }

      if (value.contact_person === undefined || value.contact_person.length === 0) {
        context.addIssue({
          code: 'custom',
          path: ['contact_person'],
          message: 'Enter the contact person',
        });
      }
    }

    if (value.password !== value.confirm_password) {
      context.addIssue({
        code: 'custom',
        path: ['confirm_password'],
        message: 'Passwords do not match',
      });
    }
  });

export const forgotPasswordFormSchema = z.object({
  email: emailSchema,
});

export const resetPasswordFormSchema = z
  .object({
    new_password: passwordSchema,
    confirm_password: z.string().min(1, 'Confirm your new password'),
  })
  .superRefine((value, context) => {
    if (value.new_password !== value.confirm_password) {
      context.addIssue({
        code: 'custom',
        path: ['confirm_password'],
        message: 'Passwords do not match',
      });
    }
  });

export const changePasswordFormSchema = z
  .object({
    current_password: z.string().min(1, 'Enter your current password').max(128),
    new_password: passwordSchema,
    confirm_password: z.string().min(1, 'Confirm your new password'),
  })
  .superRefine((value, context) => {
    if (value.new_password !== value.confirm_password) {
      context.addIssue({
        code: 'custom',
        path: ['confirm_password'],
        message: 'Passwords do not match',
      });
    }
  });

export const inviteFormSchema = z
  .object({
    full_name: z.string().trim().min(1, 'Enter your full name').max(200),
    mobile: mobileSchema,
    password: passwordSchema,
    confirm_password: z.string().min(1, 'Confirm your password'),
  })
  .superRefine((value, context) => {
    if (value.password !== value.confirm_password) {
      context.addIssue({
        code: 'custom',
        path: ['confirm_password'],
        message: 'Passwords do not match',
      });
    }
  });

export const verifyMobileFormSchema = z.object({
  otp: z.string().regex(/^\d{6}$/, 'Enter the six-digit code'),
});

export const resendVerificationFormSchema = z.object({
  email: emailSchema,
});

export type LoginFormValues = z.infer<typeof loginFormSchema>;
export type RegisterFormValues = z.infer<typeof registerFormSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordFormSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;
export type ChangePasswordFormValues = z.infer<typeof changePasswordFormSchema>;
export type InviteFormValues = z.infer<typeof inviteFormSchema>;
export type VerifyMobileFormValues = z.infer<typeof verifyMobileFormSchema>;
export type ResendVerificationFormValues = z.infer<typeof resendVerificationFormSchema>;
