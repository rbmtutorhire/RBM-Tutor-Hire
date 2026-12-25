import { z } from 'zod';

import { paginationSchema } from './envelope.js';

export const notificationRoleSchema = z.enum(['admin', 'teacher', 'school']);
export type NotificationRole = z.infer<typeof notificationRoleSchema>;

export const notificationChannelSchema = z.enum(['email', 'in_app', 'whatsapp']);
export type NotificationChannel = z.infer<typeof notificationChannelSchema>;

export const notificationTypeCatalog = [
  {
    key: 'admin_new_requirement',
    label: 'New requirement created',
    roles: ['admin'],
    is_protected: false,
  },
  {
    key: 'admin_school_submitted',
    label: 'School onboarding submitted',
    roles: ['admin'],
    is_protected: false,
  },
  {
    key: 'admin_teacher_response',
    label: 'Teacher response received',
    roles: ['admin'],
    is_protected: false,
  },
  {
    key: 'admin_interview_no_show',
    label: 'Interview no-show reported',
    roles: ['admin'],
    is_protected: false,
  },
  {
    key: 'teacher_joined',
    label: 'Teacher marked as joined',
    roles: ['admin'],
    is_protected: false,
  },
  {
    key: 'auth_admin_invite',
    label: 'Admin invite',
    roles: ['admin'],
    is_protected: true,
  },
  {
    key: 'school_candidate_sent',
    label: 'Candidate shared',
    roles: ['school'],
    is_protected: false,
  },
  {
    key: 'school_interview_response',
    label: 'Teacher interview response',
    roles: ['school'],
    is_protected: false,
  },
  {
    key: 'school_verification_result',
    label: 'School verification result',
    roles: ['school'],
    is_protected: false,
  },
  {
    key: 'school_contact_verify',
    label: 'Contact email verification',
    roles: ['school'],
    is_protected: true,
  },
  {
    key: 'otp_verification',
    label: 'OTP verification',
    roles: ['teacher', 'school'],
    is_protected: true,
  },
  {
    key: 'auth_verify_email',
    label: 'Email verification',
    roles: ['teacher', 'school'],
    is_protected: true,
  },
  {
    key: 'teacher_new_request',
    label: 'New teaching request',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'teacher_interview_scheduled',
    label: 'Interview scheduled',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'teacher_selected',
    label: 'Application selected by school',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'teacher_interview_result',
    label: 'Interview result',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'teacher_joined_reveal',
    label: 'Joined school details',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'teacher_approved',
    label: 'Profile approved',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'teacher_rejected',
    label: 'Profile rejected',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'teacher_commission_confirmed',
    label: 'Commission confirmed',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'teacher_invoice_issued',
    label: 'Invoice issued',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'teacher_payment_received',
    label: 'Payment received',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'teacher_commission_reminder',
    label: 'Commission reminder',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'strike_warning',
    label: 'Strike warning',
    roles: ['teacher'],
    is_protected: false,
  },
  {
    key: 'auth_reset_password',
    label: 'Password reset',
    roles: ['admin', 'teacher', 'school'],
    is_protected: true,
  },
] as const satisfies readonly {
  key: string;
  label: string;
  roles: readonly NotificationRole[];
  is_protected: boolean;
}[];

export type NotificationTypeKey = (typeof notificationTypeCatalog)[number]['key'];

export const notificationStatusSchema = z.enum([
  'pending',
  'sent',
  'delivered',
  'failed',
  'cancelled',
]);
export type NotificationStatus = z.infer<typeof notificationStatusSchema>;

export const notificationHistoryStatusSchema = z.enum(['sent', 'delivered']);
export type NotificationHistoryStatus = z.infer<typeof notificationHistoryStatusSchema>;

export const notificationHistoryItemSchema = z.object({
  id: z.uuid(),
  channel: z.literal('in_app'),
  template_key: z.string(),
  title: z.string(),
  body: z.string(),
  deep_link: z
    .string()
    .regex(/^\/(?!\/)/, 'must be a relative path')
    .nullable(),
  status: notificationHistoryStatusSchema,
  sent_at: z.iso.datetime({ offset: true }).nullable(),
  created_at: z.iso.datetime({ offset: true }),
  read_at: z.iso.datetime({ offset: true }).nullable(),
});

export type NotificationHistoryItem = z.infer<typeof notificationHistoryItemSchema>;

export const notificationHistoryListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type NotificationHistoryListQuery = z.infer<typeof notificationHistoryListQuerySchema>;

export const notificationHistoryListResponseSchema = z.object({
  items: z.array(notificationHistoryItemSchema),
  pagination: paginationSchema,
  unread_count: z.number().int().nonnegative(),
});

export type NotificationHistoryListResponse = z.infer<typeof notificationHistoryListResponseSchema>;

export const notificationReadAllResponseSchema = z.object({
  updated_count: z.number().int().nonnegative(),
  unread_count: z.number().int().nonnegative(),
});

export type NotificationReadAllResponse = z.infer<typeof notificationReadAllResponseSchema>;

export const notificationChannelSettingSchema = z.object({
  channel: notificationChannelSchema,
  is_enabled: z.boolean(),
  is_available: z.boolean(),
  is_template_approved: z.boolean(),
  updated_at: z.iso.datetime({ offset: true }),
});

export type NotificationChannelSetting = z.infer<typeof notificationChannelSettingSchema>;

export const notificationTypeSettingSchema = z.object({
  template_key: z.string(),
  is_protected: z.boolean(),
  channels: z.array(notificationChannelSettingSchema),
});

export type NotificationTypeSetting = z.infer<typeof notificationTypeSettingSchema>;

export const notificationRoleSettingSchema = z.object({
  role: notificationRoleSchema,
  channels: z.array(notificationChannelSettingSchema),
  types: z.array(notificationTypeSettingSchema),
});

export type NotificationRoleSetting = z.infer<typeof notificationRoleSettingSchema>;

export const notificationSettingsResponseSchema = z.object({
  items: z.array(notificationRoleSettingSchema),
});

export type NotificationSettingsResponse = z.infer<typeof notificationSettingsResponseSchema>;

const notificationChannelUpdateSchema = z.object({
  channel: notificationChannelSchema,
  is_enabled: z.boolean(),
});

const notificationChannelUpdateListSchema = z
  .array(notificationChannelUpdateSchema)
  .length(3)
  .superRefine((channels, context) => {
    const values = channels.map((channel) => channel.channel);

    if (new Set(values).size !== values.length) {
      context.addIssue({
        code: 'custom',
        message: 'must contain email, in_app and whatsapp once each',
      });
    }
  });

export const notificationTypeUpdateSchema = z.object({
  template_key: z.string().trim().min(1).max(200),
  channels: notificationChannelUpdateListSchema,
});

const notificationSettingsItemsUpdateRequestSchema = z.object({
  items: z
    .array(notificationTypeUpdateSchema)
    .min(1)
    .max(50)
    .superRefine((items, context) => {
      const keys = items.map((item) => item.template_key);

      if (new Set(keys).size !== keys.length) {
        context.addIssue({
          code: 'custom',
          message: 'must not contain duplicate notification types',
        });
      }
    }),
});

const notificationSettingsLegacyUpdateRequestSchema = z.object({
  channels: notificationChannelUpdateListSchema,
});

export const notificationSettingsUpdateRequestSchema = z.union([
  notificationSettingsItemsUpdateRequestSchema,
  notificationSettingsLegacyUpdateRequestSchema,
]);

export type NotificationSettingsUpdateRequest = z.infer<
  typeof notificationSettingsUpdateRequestSchema
>;

export const notificationApprovalStatusSchema = z.enum([
  'draft',
  'pending',
  'approved',
  'rejected',
  'not_required',
]);
export type NotificationApprovalStatus = z.infer<typeof notificationApprovalStatusSchema>;

export const notificationTemplateProviderSchema = z.enum(['meta', 'resend', 'internal']);
export type NotificationTemplateProvider = z.infer<typeof notificationTemplateProviderSchema>;

export const adminNotificationTemplateListQuerySchema = z.object({
  key: z.string().trim().min(1).max(200).optional(),
  channel: notificationChannelSchema.optional(),
  approval_status: notificationApprovalStatusSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type AdminNotificationTemplateListQuery = z.infer<
  typeof adminNotificationTemplateListQuerySchema
>;

export const adminNotificationTemplateSchema = z.object({
  id: z.uuid(),
  key: z.string(),
  channel: notificationChannelSchema,
  subject: z.string().nullable(),
  body: z.string(),
  is_active: z.boolean(),
  provider: notificationTemplateProviderSchema,
  provider_ref: z.string().nullable(),
  approval_status: notificationApprovalStatusSchema,
  rejection_reason: z.string().nullable(),
  reviewed_at: z.iso.datetime({ offset: true }).nullable(),
});

export type AdminNotificationTemplate = z.infer<typeof adminNotificationTemplateSchema>;

const notificationTemplateKeySchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine(
    (key) => notificationTypeCatalog.some((entry) => entry.key === key),
    'must be a supported notification type key',
  );

const adminNotificationTemplateFields = {
  subject: z.string().trim().nullable().optional(),
  body: z.string().trim().min(1).optional(),
  provider: notificationTemplateProviderSchema.optional(),
  provider_ref: z.string().trim().nullable().optional(),
  approval_status: notificationApprovalStatusSchema.optional(),
  rejection_reason: z.string().trim().nullable().optional(),
};

export const adminNotificationTemplateCreateRequestSchema = z
  .object({
    key: notificationTemplateKeySchema,
    channel: notificationChannelSchema,
    subject: adminNotificationTemplateFields.subject,
    body: z.string().trim().min(1),
    provider: adminNotificationTemplateFields.provider,
    provider_ref: adminNotificationTemplateFields.provider_ref,
    approval_status: adminNotificationTemplateFields.approval_status,
    rejection_reason: adminNotificationTemplateFields.rejection_reason,
  })
  .superRefine((value, context) => {
    if (value.channel === 'email') {
      if (value.subject === undefined || value.subject === null || value.subject.trim() === '') {
        context.addIssue({
          code: 'custom',
          path: ['subject'],
          message: 'is required for email templates',
        });
      }
    } else if (value.subject !== undefined && value.subject !== null) {
      context.addIssue({
        code: 'custom',
        path: ['subject'],
        message: 'must be null for WhatsApp and in-app templates',
      });
    }

    if (value.channel === 'whatsapp' && value.approval_status === 'not_required') {
      context.addIssue({
        code: 'custom',
        path: ['approval_status'],
        message: 'is not allowed for WhatsApp templates',
      });
    }

    if (
      value.channel !== 'whatsapp' &&
      value.approval_status !== undefined &&
      value.approval_status !== 'not_required'
    ) {
      context.addIssue({
        code: 'custom',
        path: ['approval_status'],
        message: 'must be not_required for email and in-app templates',
      });
    }

    if (
      value.approval_status === 'rejected' &&
      (value.rejection_reason === undefined ||
        value.rejection_reason === null ||
        value.rejection_reason.trim() === '')
    ) {
      context.addIssue({
        code: 'custom',
        path: ['rejection_reason'],
        message: 'is required when approval status is rejected',
      });
    }
  });

export type AdminNotificationTemplateCreateRequest = z.infer<
  typeof adminNotificationTemplateCreateRequestSchema
>;

export const adminNotificationTemplateUpdateRequestSchema = z.object({
  subject: z.string().trim().nullable().optional(),
  body: z.string().trim().min(1).optional(),
  is_active: z.boolean().optional(),
  provider: notificationTemplateProviderSchema.optional(),
  provider_ref: z.string().trim().nullable().optional(),
  approval_status: notificationApprovalStatusSchema.optional(),
  rejection_reason: z.string().trim().nullable().optional(),
});

export type AdminNotificationTemplateUpdateRequest = z.infer<
  typeof adminNotificationTemplateUpdateRequestSchema
>;

export const adminNotificationTemplateListResponseSchema = z.object({
  items: z.array(adminNotificationTemplateSchema),
  pagination: paginationSchema,
});

export type AdminNotificationTemplateListResponse = z.infer<
  typeof adminNotificationTemplateListResponseSchema
>;

export const emailProviderSchema = z.enum(['resend', 'ses']);
export type EmailProvider = z.infer<typeof emailProviderSchema>;

export const emailDeliverySettingSourceSchema = z.enum(['settings', 'env', 'default']);
export type EmailDeliverySettingSource = z.infer<typeof emailDeliverySettingSourceSchema>;

export const emailDeliveryCredentialSchema = z.object({
  configured: z.boolean(),
  masked: z.string().nullable(),
});

export type EmailDeliveryCredential = z.infer<typeof emailDeliveryCredentialSchema>;

export const emailDeliverySettingsSchema = z.object({
  provider: emailProviderSchema,
  from_address: z.string().nullable(),
  resend_api_key: emailDeliveryCredentialSchema,
  ses_region: z.string().nullable(),
  ses_access_key_id: emailDeliveryCredentialSchema,
  ses_secret_access_key: emailDeliveryCredentialSchema,
  is_configured: z.boolean(),
  sources: z.record(z.string(), emailDeliverySettingSourceSchema),
  updated_at: z.iso.datetime({ offset: true }).nullable(),
});

export type EmailDeliverySettings = z.infer<typeof emailDeliverySettingsSchema>;

export const emailDeliverySettingsUpdateSchema = z.object({
  provider: emailProviderSchema,
  from_address: z.string().trim().min(3).max(320).nullable().optional(),
  resend_api_key: z.string().trim().min(1).max(500).nullable().optional(),
  ses_region: z
    .string()
    .trim()
    .min(3)
    .max(32)
    .regex(/^[a-z0-9-]+$/, 'must be a valid AWS region such as ap-south-1')
    .nullable()
    .optional(),
  ses_access_key_id: z.string().trim().min(1).max(256).nullable().optional(),
  ses_secret_access_key: z.string().trim().min(1).max(500).nullable().optional(),
});

export type EmailDeliverySettingsUpdate = z.infer<typeof emailDeliverySettingsUpdateSchema>;

export const adminNotificationListQuerySchema = z.object({
  status: notificationStatusSchema.optional(),
  channel: notificationChannelSchema.optional(),
  template_key: z.string().trim().min(1).max(200).optional(),
  role: notificationRoleSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type AdminNotificationListQuery = z.infer<typeof adminNotificationListQuerySchema>;

export const adminNotificationSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid().nullable(),
  role: notificationRoleSchema.nullable(),
  template_key: z.string().nullable(),
  channel: notificationChannelSchema,
  status: notificationStatusSchema,
  attempts: z.number().int().nonnegative(),
  error_message: z.string().nullable(),
  created_at: z.iso.datetime({ offset: true }),
  sent_at: z.iso.datetime({ offset: true }).nullable(),
  can_retry: z.boolean(),
});

export type AdminNotification = z.infer<typeof adminNotificationSchema>;

export const adminNotificationListResponseSchema = z.object({
  items: z.array(adminNotificationSchema),
  pagination: paginationSchema,
});

export type AdminNotificationListResponse = z.infer<typeof adminNotificationListResponseSchema>;
