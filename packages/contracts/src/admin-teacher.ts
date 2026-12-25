import { z } from 'zod';

import { paginationSchema } from './envelope.js';
import {
  teacherBaseRequestSchema,
  teacherClassSubjectSchema,
  teacherDocumentPreviewResponseSchema,
  teacherDocumentSchema,
  teacherQualificationInputSchema,
  teacherSummarySchema,
} from './teacher.js';

export const adminTeacherListQuerySchema = z.object({
  name: z.string().trim().min(1).optional(),
  mobile: z.string().trim().min(1).optional(),
  state_id: z.uuid().optional(),
  district_id: z.uuid().optional(),
  district_ids: z.preprocess(
    (value) => (value === undefined ? undefined : Array.isArray(value) ? value : [value]),
    z
      .array(z.uuid())
      .min(1)
      .max(100)
      .refine((values) => new Set(values).size === values.length, 'must not contain duplicates')
      .optional(),
  ),
  home_pincode: z
    .string()
    .regex(/^\d{6}$/, 'must be a 6-digit PIN')
    .optional(),
  subject_id: z.uuid().optional(),
  class_id: z.uuid().optional(),
  experience_level_id: z.uuid().optional(),
  status: z.enum(['inactive', 'active', 'suspended']).optional(),
  approved: z.enum(['true', 'false']).optional(),
  approval_status: z.enum(['draft', 'pending', 'approved', 'rejected']).optional(),
  submitted_before: z.iso.datetime({ offset: true }).optional(),
  sort: z.enum(['submitted_for_review_at:asc', 'created_at:desc']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type AdminTeacherListQuery = z.infer<typeof adminTeacherListQuerySchema>;

export const adminTeacherListResponseSchema = z.object({
  items: z.array(teacherSummarySchema),
  pagination: paginationSchema,
});

export type AdminTeacherListResponse = z.infer<typeof adminTeacherListResponseSchema>;

export const teacherStrikeSchema = z.object({
  id: z.uuid(),
  strike_type: z.string().nullable(),
  reason: z.string().nullable(),
  added_by: z.uuid().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});

export type TeacherStrike = z.infer<typeof teacherStrikeSchema>;

export const teacherVerificationHistorySchema = z.object({
  id: z.uuid(),
  admin_id: z.uuid().nullable(),
  previous_status: z.string().nullable(),
  new_status: z.string().nullable(),
  remarks: z.string().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});

export type TeacherVerificationHistory = z.infer<typeof teacherVerificationHistorySchema>;

export const adminTeacherUserSchema = z.object({
  user_id: z.uuid(),
  email: z.string().email(),
  mobile: z.string().nullable(),
  whatsapp_verified: z.boolean(),
  account_status: z.enum(['draft', 'inactive', 'active', 'suspended']),
});

export type AdminTeacherUser = z.infer<typeof adminTeacherUserSchema>;

export const adminTeacherDetailSchema = z.object({
  teacher: teacherSummarySchema,
  documents: z.array(teacherDocumentSchema),
  strikes: z.array(teacherStrikeSchema),
  verification_history: z.array(teacherVerificationHistorySchema),
  user: adminTeacherUserSchema.nullable(),
});

export type AdminTeacherDetail = z.infer<typeof adminTeacherDetailSchema>;

export const adminTeacherRejectRequestSchema = z.object({
  reason: z.string().trim().min(1),
});

export type AdminTeacherRejectRequest = z.infer<typeof adminTeacherRejectRequestSchema>;

export const adminTeacherBulkRequestSchema = z
  .object({
    action: z.enum(['approve', 'reject']),
    teacher_ids: z
      .array(z.uuid())
      .min(1)
      .max(100)
      .refine((values) => new Set(values).size === values.length, 'must not contain duplicates'),
    reason: z.string().trim().min(1).max(2000).optional(),
  })
  .superRefine((input, context) => {
    if (input.action === 'reject' && input.reason === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'is required when action is reject',
      });
    }
  });

export type AdminTeacherBulkRequest = z.infer<typeof adminTeacherBulkRequestSchema>;

export const adminTeacherBulkResultSchema = z.object({
  teacher_id: z.uuid(),
  status: z.enum(['approved', 'rejected', 'failed']),
  error_code: z.string().optional(),
});

export type AdminTeacherBulkResult = z.infer<typeof adminTeacherBulkResultSchema>;

export const adminTeacherBulkResponseSchema = z.object({
  results: z.array(adminTeacherBulkResultSchema),
});

export type AdminTeacherBulkResponse = z.infer<typeof adminTeacherBulkResponseSchema>;

export const adminTeacherDocumentPreviewResponseSchema = teacherDocumentPreviewResponseSchema;

export type AdminTeacherDocumentPreviewResponse = z.infer<
  typeof adminTeacherDocumentPreviewResponseSchema
>;

export const adminTeacherStrikeTypeSchema = z.enum([
  'no_show',
  'direct_to_school',
  'fake_documents',
  'left_within_30_days',
]);

export const adminTeacherStrikeRequestSchema = z.object({
  reason: z.string().trim().min(1),
  strike_type: adminTeacherStrikeTypeSchema,
});

export type AdminTeacherStrikeRequest = z.infer<typeof adminTeacherStrikeRequestSchema>;

export const adminTeacherStrikeResponseSchema = z.object({
  strike_id: z.uuid(),
  strike_count: z.number().int().nonnegative(),
  auto_banned: z.boolean(),
});

export type AdminTeacherStrikeResponse = z.infer<typeof adminTeacherStrikeResponseSchema>;

export const adminTeacherCorrectionRequestSchema = teacherBaseRequestSchema.partial().extend({
  class_subjects: z.array(teacherClassSubjectSchema).min(1).optional(),
  qualifications: z.array(teacherQualificationInputSchema).optional(),
  district_ids: z
    .array(z.uuid())
    .min(1)
    .max(10)
    .refine((values) => new Set(values).size === values.length, 'must not contain duplicates')
    .optional(),
});

export type AdminTeacherCorrectionRequest = z.infer<typeof adminTeacherCorrectionRequestSchema>;
