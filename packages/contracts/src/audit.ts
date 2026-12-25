import { z } from 'zod';

import { paginationSchema } from './envelope.js';

export const adminAuditCategorySchema = z.enum([
  'team',
  'roles',
  'security',
  'teachers',
  'schools',
  'requirements',
  'pipeline',
  'commissions',
  'invoices',
  'master_data',
  'terms',
  'templates',
  'notifications',
  'messages',
  'whatsapp',
  'other',
]);

export type AdminAuditCategory = z.infer<typeof adminAuditCategorySchema>;

export const adminAuditActorSchema = z.object({
  user_id: z.uuid().nullable(),
  full_name: z.string().nullable(),
  email: z.string().nullable(),
});

export type AdminAuditActor = z.infer<typeof adminAuditActorSchema>;

export const adminAuditLogSummarySchema = z.object({
  id: z.uuid(),
  actor: adminAuditActorSchema,
  action: z.string(),
  category: adminAuditCategorySchema,
  entity_type: z.string().nullable(),
  entity_id: z.string().nullable(),
  summary: z.string(),
  created_at: z.iso.datetime({ offset: true }),
});

export type AdminAuditLogSummary = z.infer<typeof adminAuditLogSummarySchema>;

export const adminAuditLogDetailSchema = adminAuditLogSummarySchema.extend({
  before_data: z.unknown().nullable(),
  after_data: z.unknown().nullable(),
  ip_address: z.string().nullable(),
  user_agent: z.string().nullable(),
  request_id: z.string().nullable(),
});

export type AdminAuditLogDetail = z.infer<typeof adminAuditLogDetailSchema>;

export const adminAuditLogListQuerySchema = z.object({
  q: z.string().trim().min(1).max(200).optional(),
  category: adminAuditCategorySchema.optional(),
  action: z.string().trim().min(1).max(120).optional(),
  actor_user_id: z.uuid().optional(),
  entity_type: z.string().trim().min(1).max(80).optional(),
  entity_id: z.string().trim().min(1).max(120).optional(),
  date_from: z.iso.datetime({ offset: true }).optional(),
  date_to: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type AdminAuditLogListQuery = z.infer<typeof adminAuditLogListQuerySchema>;

export const adminAuditLogListResponseSchema = z.object({
  items: z.array(adminAuditLogSummarySchema),
  pagination: paginationSchema,
});

export type AdminAuditLogListResponse = z.infer<typeof adminAuditLogListResponseSchema>;
