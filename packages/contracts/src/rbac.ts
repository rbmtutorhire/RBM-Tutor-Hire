import { z } from 'zod';

import { paginationSchema } from './envelope.js';
import { emailSchema, mobileSchema, passwordSchema } from './primitives.js';

export const ADMIN_PAGE_PERMISSIONS = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'teachers_pending', label: 'Pending teachers' },
  { key: 'teachers', label: 'Teachers' },
  { key: 'onboarding_funnel', label: 'Onboarding funnel' },
  { key: 'schools', label: 'Schools' },
  { key: 'requirements', label: 'Requirements' },
  { key: 'pipeline', label: 'Pipeline' },
  { key: 'commissions', label: 'Commissions' },
  { key: 'invoices', label: 'Invoices' },
  { key: 'master_data', label: 'Master data' },
  { key: 'terms', label: 'Terms' },
  { key: 'templates', label: 'Templates' },
  { key: 'channel_settings', label: 'Channel settings' },
  { key: 'delivery_failures', label: 'Delivery failures' },
  { key: 'email_delivery', label: 'Email delivery' },
  { key: 'admin_notifications', label: 'Admin notifications' },
  { key: 'admin_messages', label: 'Admin messages' },
  { key: 'whatsapp_marketing', label: 'WhatsApp Marketing' },
] as const;

export const adminPagePermissionSchema = z.enum(
  ADMIN_PAGE_PERMISSIONS.map((permission) => permission.key) as [
    (typeof ADMIN_PAGE_PERMISSIONS)[number]['key'],
    ...(typeof ADMIN_PAGE_PERMISSIONS)[number]['key'][],
  ],
);

export type AdminPagePermission = z.infer<typeof adminPagePermissionSchema>;

export const ADMIN_FIXED_CAPABILITIES = [
  { key: 'team_access', label: 'Team & Access' },
  { key: 'audit_log', label: 'Audit Log' },
] as const;

export const adminFixedCapabilitySchema = z.enum(['team_access', 'audit_log']);

export type AdminFixedCapability = z.infer<typeof adminFixedCapabilitySchema>;

export const adminBuiltinRoleKeySchema = z.enum(['owner', 'admin']);

export type AdminBuiltinRoleKey = z.infer<typeof adminBuiltinRoleKeySchema>;

export const adminMemberStatusSchema = z.enum(['invited', 'active', 'suspended', 'revoked']);

export type AdminMemberStatus = z.infer<typeof adminMemberStatusSchema>;

export const adminRoleSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  builtin_key: adminBuiltinRoleKeySchema.nullable(),
  is_archived: z.boolean(),
  permissions: z.array(adminPagePermissionSchema),
  capabilities: z.array(adminFixedCapabilitySchema),
  member_count: z.number().int().nonnegative(),
  can_edit: z.boolean(),
  can_archive: z.boolean(),
});

export type AdminRole = z.infer<typeof adminRoleSchema>;

export const adminPermissionCatalogSchema = z.object({
  pages: z.array(
    z.object({
      key: adminPagePermissionSchema,
      label: z.string(),
    }),
  ),
  fixed_capabilities: z.array(
    z.object({
      key: adminFixedCapabilitySchema,
      label: z.string(),
    }),
  ),
});

export type AdminPermissionCatalog = z.infer<typeof adminPermissionCatalogSchema>;

export const adminRoleListResponseSchema = z.object({
  items: z.array(adminRoleSchema),
  permission_catalog: adminPermissionCatalogSchema,
});

export type AdminRoleListResponse = z.infer<typeof adminRoleListResponseSchema>;

const adminRoleNameSchema = z.string().trim().min(2).max(80);
const adminRoleDescriptionSchema = z.string().trim().max(500).nullable();

export const adminRoleCreateRequestSchema = z.object({
  name: adminRoleNameSchema,
  description: adminRoleDescriptionSchema.optional(),
  permissions: z
    .array(adminPagePermissionSchema)
    .min(1)
    .max(ADMIN_PAGE_PERMISSIONS.length)
    .refine((values) => new Set(values).size === values.length, 'must not contain duplicates'),
});

export type AdminRoleCreateRequest = z.infer<typeof adminRoleCreateRequestSchema>;

export const adminRoleUpdateRequestSchema = z
  .object({
    name: adminRoleNameSchema.optional(),
    description: adminRoleDescriptionSchema.optional(),
    permissions: z
      .array(adminPagePermissionSchema)
      .min(1)
      .max(ADMIN_PAGE_PERMISSIONS.length)
      .refine((values) => new Set(values).size === values.length, 'must not contain duplicates')
      .optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined || value.description !== undefined || value.permissions !== undefined,
    'At least one of name, description or permissions is required.',
  );

export type AdminRoleUpdateRequest = z.infer<typeof adminRoleUpdateRequestSchema>;

export const adminRoleAssignmentSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  builtin_key: adminBuiltinRoleKeySchema.nullable(),
});

export type AdminRoleAssignment = z.infer<typeof adminRoleAssignmentSchema>;

export const adminTeamMemberSchema = z.object({
  user_id: z.uuid(),
  email: z.string().email(),
  full_name: z.string().nullable(),
  mobile: z.string().nullable(),
  whatsapp_verified: z.boolean(),
  member_status: adminMemberStatusSchema,
  profile_complete: z.boolean(),
  must_change_password: z.boolean(),
  role: adminRoleAssignmentSchema,
  invite_expires_at: z.iso.datetime({ offset: true }).nullable(),
  last_login_at: z.iso.datetime({ offset: true }).nullable(),
  created_at: z.iso.datetime({ offset: true }),
});

export type AdminTeamMember = z.infer<typeof adminTeamMemberSchema>;

export const adminTeamListQuerySchema = z.object({
  q: z.string().trim().min(1).max(200).optional(),
  status: adminMemberStatusSchema.optional(),
  role_id: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type AdminTeamListQuery = z.infer<typeof adminTeamListQuerySchema>;

export const adminTeamListResponseSchema = z.object({
  items: z.array(adminTeamMemberSchema),
  pagination: paginationSchema,
});

export type AdminTeamListResponse = z.infer<typeof adminTeamListResponseSchema>;

export const adminTeamMemberCreateRequestSchema = z.object({
  mode: z.enum(['invite', 'direct']),
  email: emailSchema,
  full_name: z.string().trim().min(1).max(200),
  mobile: mobileSchema,
  admin_role_id: z.uuid(),
  temporary_password: passwordSchema.optional(),
});

export type AdminTeamMemberCreateRequest = z.infer<typeof adminTeamMemberCreateRequestSchema>;

export const adminTeamInviteResponseSchema = z.object({
  member: adminTeamMemberSchema,
  invite_expires_at: z.iso.datetime({ offset: true }),
});

export type AdminTeamInviteResponse = z.infer<typeof adminTeamInviteResponseSchema>;

export const adminTeamDirectCreateResponseSchema = z.object({
  member: adminTeamMemberSchema,
  temporary_password: z.string().min(8),
});

export type AdminTeamDirectCreateResponse = z.infer<typeof adminTeamDirectCreateResponseSchema>;

export const adminTeamMemberCreateResponseSchema = z.union([
  adminTeamInviteResponseSchema,
  adminTeamDirectCreateResponseSchema,
]);

export type AdminTeamMemberCreateResponse = z.infer<typeof adminTeamMemberCreateResponseSchema>;

export const adminTeamMemberUpdateRequestSchema = z
  .object({
    full_name: z.string().trim().min(1).max(200).optional(),
    mobile: mobileSchema.optional(),
    admin_role_id: z.uuid().optional(),
  })
  .refine(
    (value) =>
      value.full_name !== undefined || value.mobile !== undefined || value.admin_role_id !== undefined,
    'At least one of full_name, mobile or admin_role_id is required.',
  );

export type AdminTeamMemberUpdateRequest = z.infer<typeof adminTeamMemberUpdateRequestSchema>;

export const adminTeamResetPasswordRequestSchema = z.object({
  temporary_password: passwordSchema,
});

export type AdminTeamResetPasswordRequest = z.infer<typeof adminTeamResetPasswordRequestSchema>;

export const adminTeamResetPasswordResponseSchema = z.object({
  user_id: z.uuid(),
  password_reset: z.literal(true),
});

export type AdminTeamResetPasswordResponse = z.infer<typeof adminTeamResetPasswordResponseSchema>;

export const adminTeamRevokeRequestSchema = z.object({
  admin_role_id: z.uuid(),
  temporary_password: passwordSchema,
});

export type AdminTeamRevokeRequest = z.infer<typeof adminTeamRevokeRequestSchema>;

export const adminTeamResendInviteResponseSchema = z.object({
  member: adminTeamMemberSchema,
  invite_sent: z.literal(true),
  invite_expires_at: z.iso.datetime({ offset: true }),
});

export type AdminTeamResendInviteResponse = z.infer<typeof adminTeamResendInviteResponseSchema>;

export const adminAccessSchema = z.object({
  role_id: z.uuid(),
  role_name: z.string(),
  role_key: adminBuiltinRoleKeySchema.nullable(),
  is_owner: z.boolean(),
  permissions: z.array(adminPagePermissionSchema),
  capabilities: z.array(adminFixedCapabilitySchema),
  must_change_password: z.boolean(),
});

export type AdminAccess = z.infer<typeof adminAccessSchema>;
