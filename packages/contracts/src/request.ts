import { z } from 'zod';

import { pipelineStageHistorySchema } from './school.js';

export const pipelineStatusSchema = z.enum([
  'sourced',
  'sent',
  'interested',
  'sent_to_school',
  'selected',
  'interview_scheduled',
  'interview_completed',
  'final_selected',
  'joined',
  'rejected',
  'expired',
]);

export type PipelineStatus = z.infer<typeof pipelineStatusSchema>;

export const pipelineStatusHistorySchema = z.object({
  previous_status: pipelineStatusSchema.nullable(),
  new_status: pipelineStatusSchema,
  changed_by: z.uuid().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});

export type PipelineStatusHistory = z.infer<typeof pipelineStatusHistorySchema>;

export const requestResponseSchema = z.enum(['yes', 'no']);
export type RequestResponse = z.infer<typeof requestResponseSchema>;

export const requestCreateRequestSchema = z.object({
  requirement_id: z.uuid(),
  teacher_id: z.uuid(),
  personal_note: z.string().trim().max(1000).optional(),
});

export type RequestCreateRequest = z.infer<typeof requestCreateRequestSchema>;

export const requestSourceRequestSchema = z.object({
  requirement_id: z.uuid(),
  teacher_id: z.uuid(),
});

export type RequestSourceRequest = z.infer<typeof requestSourceRequestSchema>;

export const requestSourceResponseSchema = z.object({
  id: z.uuid(),
  status: z.literal('sourced'),
});

export type RequestSourceResponse = z.infer<typeof requestSourceResponseSchema>;

export const requestCreateResponseSchema = z.object({
  id: z.uuid(),
  status: z.literal('sent'),
  short_code: z.string().length(6),
  expires_at: z.iso.datetime({ offset: true }),
});

export type RequestCreateResponse = z.infer<typeof requestCreateResponseSchema>;

export const requestListQuerySchema = z.object({
  status: pipelineStatusSchema.optional(),
  requirement_id: z.uuid().optional(),
  teacher_id: z.uuid().optional(),
  date_from: z.iso.datetime({ offset: true }).optional(),
  date_to: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type RequestListQuery = z.infer<typeof requestListQuerySchema>;

export const requestRespondRequestSchema = z.object({
  response: requestResponseSchema,
});

export type RequestRespondRequest = z.infer<typeof requestRespondRequestSchema>;

export const teacherInterviewResponseRequestSchema = z.object({
  accept: z.boolean(),
});

export type TeacherInterviewResponseRequest = z.infer<
  typeof teacherInterviewResponseRequestSchema
>;

export const teacherRequestRequirementSchema = z.object({
  title: z.string().nullable(),
  subject: z.object({ id: z.uuid(), name: z.string() }),
  class: z.object({ id: z.uuid(), name: z.string() }),
  district: z.object({ id: z.uuid(), name: z.string() }),
  salary_min: z.number().nullable(),
  salary_max: z.number().nullable(),
  hiring_type: z.string().nullable(),
});

export const teacherRequestInterviewSchema = z.object({
  date: z.iso.date(),
  time: z.string(),
  mode: z.enum(['online', 'offline']).nullable(),
  status: z.enum(['scheduled', 'completed', 'no_show']).nullable(),
});

export const teacherRequestRejectionSchema = z.object({
  reason: z.string().nullable(),
  reason_source: z.enum(['teacher', 'school', 'admin']).nullable(),
  rejected_at: z.iso.datetime({ offset: true }).nullable(),
});

export const teacherRequestSchema = z.object({
  id: z.uuid(),
  status: pipelineStatusSchema,
  response: requestResponseSchema.nullable(),
  responded_at: z.iso.datetime({ offset: true }).nullable(),
  expires_at: z.iso.datetime({ offset: true }).nullable(),
  short_code: z.string().nullable(),
  requirement: teacherRequestRequirementSchema,
  interview: teacherRequestInterviewSchema.nullable(),
  school: z.object({ name: z.string() }).nullable(),
  rejection: teacherRequestRejectionSchema,
});

export type TeacherRequest = z.infer<typeof teacherRequestSchema>;

export const teacherRequestListResponseSchema = z.object({
  items: z.array(teacherRequestSchema),
  pagination: z.object({
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    total_pages: z.number().int().nonnegative(),
  }),
});

export type TeacherRequestListResponse = z.infer<typeof teacherRequestListResponseSchema>;

export const adminRequestCardSchema = z.object({
  id: z.uuid(),
  status: pipelineStatusSchema,
  response: requestResponseSchema.nullable(),
  responded_at: z.iso.datetime({ offset: true }).nullable(),
  expires_at: z.iso.datetime({ offset: true }).nullable(),
  created_at: z.iso.datetime({ offset: true }),
  short_code: z.string().nullable(),
  reason: z.string().nullable(),
  reason_source: z.enum(['teacher', 'school', 'admin']).nullable(),
  rejected_at: z.iso.datetime({ offset: true }).nullable(),
  stage_history: z.array(pipelineStageHistorySchema),
  status_history: z.array(pipelineStatusHistorySchema),
  interview: teacherRequestInterviewSchema.nullable(),
  interview_notes: z.string().nullable(),
  interview_feedback: z.string().nullable(),
  joined_on: z.iso.date().nullable(),
  salary_confirmed: z.boolean(),
  salary_amount: z.number().nullable(),
  requirement: z.object({
    id: z.uuid(),
    title: z.string().nullable(),
    status: z.string(),
    subject: z.object({ id: z.uuid(), name: z.string() }),
    class: z.object({ id: z.uuid(), name: z.string() }),
    district: z.object({ id: z.uuid(), name: z.string() }),
    salary_min: z.number().nullable(),
    salary_max: z.number().nullable(),
    hiring_type: z.string().nullable(),
    school_id: z.uuid().nullable(),
  }),
  teacher: z.object({
    id: z.uuid(),
    teacher_code: z.string(),
    full_name: z.string(),
    email: z.string().nullable(),
    mobile: z.string().nullable(),
  }),
  school: z.object({ id: z.uuid(), name: z.string() }).nullable(),
});

export type AdminRequestCard = z.infer<typeof adminRequestCardSchema>;

export const adminRequestCardListResponseSchema = z.object({
  items: z.array(adminRequestCardSchema),
  pagination: z.object({
    page: z.number().int().positive(),
    limit: z.number().int().positive(),
    total: z.number().int().nonnegative(),
    total_pages: z.number().int().nonnegative(),
  }),
  status_counts: z.record(pipelineStatusSchema, z.number().int().nonnegative()),
});

export type AdminRequestCardListResponse = z.infer<typeof adminRequestCardListResponseSchema>;

export const adminPipelineResyncRequestSchema = z.object({
  status: pipelineStatusSchema,
});

export type AdminPipelineResyncRequest = z.infer<typeof adminPipelineResyncRequestSchema>;
