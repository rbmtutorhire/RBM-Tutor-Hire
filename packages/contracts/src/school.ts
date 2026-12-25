import { z } from 'zod';

import { paginationSchema } from './envelope.js';
import {
  masterReferenceSchema,
  schoolSummarySchema,
  schoolTypeSchema,
  salaryTypeSchema,
} from './teacher.js';

export const schoolProfileUpdateRequestSchema = z.object({
  name: z.string().trim().min(1).max(200),
  contact_person: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.email().optional(),
  address: z.string().trim().max(1000).optional(),
  pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'must be a 6-digit PIN')
    .optional(),
  district_id: z.uuid().optional(),
  school_type_id: z.uuid().optional(),
  school_type: schoolTypeSchema.optional(),
  board_id: z.uuid().optional(),
  board: z.string().trim().max(100).optional(),
  website: z.string().trim().max(255).optional(),
  established_year: z.number().int().min(1800).max(2100).optional(),
});

export type SchoolProfileUpdateRequest = z.infer<typeof schoolProfileUpdateRequestSchema>;

export const schoolCompleteResponseSchema = z.object({
  profile_completed: z.literal(true),
  approval_status: z.literal('pending'),
  account_status: z.literal('active'),
  submitted_at: z.iso.datetime({ offset: true }),
  onboarding_version: z.union([z.literal(1), z.literal(2)]),
});

export type SchoolCompleteResponse = z.infer<typeof schoolCompleteResponseSchema>;

export const requirementStatusSchema = z.enum(['draft', 'open', 'on_hold', 'closed']);

export const requirementCreateStatusSchema = z.enum(['draft', 'open']);

export const schoolDocumentTypeSchema = z.enum([
  'registration_certificate',
  'board_recognition',
  'address_proof',
  'signatory_id',
]);

export const schoolDocumentMimeTypeSchema = z.enum(['image/jpeg', 'image/png', 'application/pdf']);

export const schoolDocumentSchema = z.object({
  id: z.uuid(),
  document_type: schoolDocumentTypeSchema,
  original_filename: z.string(),
  mime_type: schoolDocumentMimeTypeSchema,
  size_bytes: z.number().int().nonnegative(),
  verification_status: z.enum(['pending', 'verified', 'rejected']),
  is_current: z.boolean(),
  uploaded_at: z.iso.datetime({ offset: true }),
});

export type SchoolDocument = z.infer<typeof schoolDocumentSchema>;

export const schoolContactPhoneOtpRequestResponseSchema = z.object({
  channel: z.literal('whatsapp'),
  sent: z.literal(true),
  expires_in: z.literal(600),
});

export type SchoolContactPhoneOtpRequestResponse = z.infer<
  typeof schoolContactPhoneOtpRequestResponseSchema
>;

export const schoolContactPhoneVerifyRequestSchema = z.object({
  otp: z.string().regex(/^\d{6}$/),
});

export type SchoolContactPhoneVerifyRequest = z.infer<typeof schoolContactPhoneVerifyRequestSchema>;

export const schoolContactPhoneVerifyResponseSchema = z.object({
  contact_phone_verified: z.literal(true),
});

export type SchoolContactPhoneVerifyResponse = z.infer<
  typeof schoolContactPhoneVerifyResponseSchema
>;

export const schoolContactEmailRequestResponseSchema = z.object({
  sent: z.literal(true),
  expires_in: z.literal(86400),
});

export type SchoolContactEmailRequestResponse = z.infer<
  typeof schoolContactEmailRequestResponseSchema
>;

export const schoolContactEmailVerifyRequestSchema = z.object({
  token: z.string().min(1),
});

export type SchoolContactEmailVerifyRequest = z.infer<typeof schoolContactEmailVerifyRequestSchema>;

export const schoolContactEmailVerifyResponseSchema = z.object({
  contact_email_verified: z.literal(true),
});

export type SchoolContactEmailVerifyResponse = z.infer<
  typeof schoolContactEmailVerifyResponseSchema
>;

export const schoolDocumentUploadUrlRequestSchema = z.object({
  doc_type: schoolDocumentTypeSchema,
  original_filename: z.string().min(1).max(255),
  mime_type: schoolDocumentMimeTypeSchema,
  size_bytes: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024),
});

export type SchoolDocumentUploadUrlRequest = z.infer<typeof schoolDocumentUploadUrlRequestSchema>;

export const schoolDocumentUploadUrlResponseSchema = z.object({
  upload_url: z.url(),
  storage_key: z.string().min(1),
  expires_in: z.number().int().positive(),
});

export type SchoolDocumentUploadUrlResponse = z.infer<typeof schoolDocumentUploadUrlResponseSchema>;

export const schoolDocumentRecordRequestSchema = z.object({
  doc_type: schoolDocumentTypeSchema,
  storage_key: z.string().min(1),
  original_filename: z.string().min(1).max(255),
  mime_type: schoolDocumentMimeTypeSchema,
  size_bytes: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024),
});

export type SchoolDocumentRecordRequest = z.infer<typeof schoolDocumentRecordRequestSchema>;

export const schoolDocumentListResponseSchema = z.object({
  items: z.array(schoolDocumentSchema),
});

export type SchoolDocumentListResponse = z.infer<typeof schoolDocumentListResponseSchema>;

export const schoolDocumentPreviewResponseSchema = z.object({
  preview_url: z.url(),
  expires_in: z.number().int().positive(),
});

export type SchoolDocumentPreviewResponse = z.infer<typeof schoolDocumentPreviewResponseSchema>;

export const schoolVerificationHistorySchema = z.object({
  id: z.uuid(),
  admin_id: z.uuid().nullable(),
  previous_status: z.enum(['draft', 'pending', 'approved', 'rejected']).nullable(),
  new_status: z.enum(['draft', 'pending', 'approved', 'rejected']),
  remarks: z.string().nullable(),
  created_at: z.iso.datetime({ offset: true }),
});

export type SchoolVerificationHistory = z.infer<typeof schoolVerificationHistorySchema>;

export type RequirementStatus = z.infer<typeof requirementStatusSchema>;

export const requirementDistrictSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  state_id: z.uuid(),
});

export const requirementSummarySchema = z.object({
  id: z.uuid(),
  school_id: z.uuid(),
  title: z.string().nullable(),
  subject: masterReferenceSchema,
  class: masterReferenceSchema,
  district: requirementDistrictSchema,
  pincode: z.string().nullable(),
  address: z.string().nullable(),
  experience_required: z.string().nullable(),
  salary_min: z.number(),
  salary_max: z.number(),
  hiring_type: z.string().nullable(),
  extra_notes: z.string().nullable(),
  number_of_teachers: z.number().int(),
  status: requirementStatusSchema,
  source_count: z.number().int(),
  created_at: z.iso.datetime({ offset: true }),
  updated_at: z.iso.datetime({ offset: true }).nullable(),
});

export type RequirementSummary = z.infer<typeof requirementSummarySchema>;

export const requirementCreateRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    subject_id: z.uuid(),
    class_id: z.uuid(),
    pincode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'must be a 6-digit PIN'),
    district_id: z.uuid().optional(),
    address: z.string().trim().max(255).optional(),
    number_of_teachers: z.number().int().positive(),
    salary_min: z.number().positive(),
    salary_max: z.number().positive().optional(),
    experience_required: z
      .string({ error: 'Choose an experience level.' })
      .trim()
      .min(1, 'Choose an experience level.')
      .max(200),
    hiring_type: z
      .string({ error: 'Choose a hiring type.' })
      .trim()
      .min(1, 'Choose a hiring type.')
      .max(100),
    extra_notes: z.string().trim().max(2000).optional(),
    status: requirementCreateStatusSchema.optional(),
  })
  .superRefine((input, context) => {
    if (input.salary_max !== undefined && input.salary_max < input.salary_min) {
      context.addIssue({
        code: 'custom',
        path: ['salary_max'],
        message: 'must be greater than or equal to salary_min',
      });
    }
  });

export type RequirementCreateRequest = z.infer<typeof requirementCreateRequestSchema>;

export const requirementUpdateRequestSchema = requirementCreateRequestSchema;

export type RequirementUpdateRequest = z.infer<typeof requirementUpdateRequestSchema>;

export const requirementStatusRequestSchema = z.object({
  status: requirementStatusSchema,
});

export type RequirementStatusRequest = z.infer<typeof requirementStatusRequestSchema>;

export const requirementListQuerySchema = z.object({
  status: requirementStatusSchema.optional(),
  subject_id: z.uuid().optional(),
  state_id: z.uuid().optional(),
  district_id: z.uuid().optional(),
  pincode: z
    .string()
    .regex(/^\d{6}$/, 'must be a 6-digit PIN')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type RequirementListQuery = z.infer<typeof requirementListQuerySchema>;

export const requirementListResponseSchema = z.object({
  items: z.array(requirementSummarySchema),
  pagination: paginationSchema,
});

export type RequirementListResponse = z.infer<typeof requirementListResponseSchema>;

export const adminSchoolListQuerySchema = z.object({
  status: z.enum(['active', 'blocked']).optional(),
  state_id: z.uuid().optional(),
  district_id: z.uuid().optional(),
  pincode: z
    .string()
    .regex(/^\d{6}$/, 'must be a 6-digit PIN')
    .optional(),
  board: z.string().trim().min(1).optional(),
  name: z.string().trim().min(1).optional(),
  approval_status: z.enum(['draft', 'pending', 'approved', 'rejected']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export type AdminSchoolListQuery = z.infer<typeof adminSchoolListQuerySchema>;

export const adminSchoolListResponseSchema = z.object({
  items: z.array(schoolSummarySchema),
  pagination: paginationSchema,
});

export type AdminSchoolListResponse = z.infer<typeof adminSchoolListResponseSchema>;

export const pipelineTeacherSchema = z.object({
  full_name: z.string(),
  photo_url: z.url().nullable(),
  subjects: z.array(masterReferenceSchema),
  classes: z.array(masterReferenceSchema),
  districts: z.array(masterReferenceSchema),
  experience_months: z.number().int(),
  expected_salary: z.number(),
  salary_type: salaryTypeSchema.nullable(),
  verification_status: z.literal('verified'),
});

export type PipelineTeacher = z.infer<typeof pipelineTeacherSchema>;

export const pipelineInterviewSchema = z.object({
  date: z.iso.date().nullable(),
  time: z.string().nullable(),
  mode: z.enum(['online', 'offline']).nullable(),
  status: z.enum(['scheduled', 'completed', 'no_show']).nullable(),
});

export type PipelineInterview = z.infer<typeof pipelineInterviewSchema>;

export const pipelineStageHistorySchema = z.object({
  status: z.string(),
  at: z.iso.datetime({ offset: true }).nullable(),
});

export type PipelineStageHistory = z.infer<typeof pipelineStageHistorySchema>;

export const pipelineMessageSchema = z.object({
  id: z.uuid(),
  sent_by_role: z.enum(['teacher', 'school', 'admin']),
  message_body: z.string(),
  sent_at: z.iso.datetime({ offset: true }),
  seen_at: z.iso.datetime({ offset: true }).nullable(),
});

export type PipelineMessage = z.infer<typeof pipelineMessageSchema>;

export const pipelineCardSchema = z.object({
  id: z.uuid(),
  status: z.enum([
    'sent_to_school',
    'selected',
    'interview_scheduled',
    'interview_completed',
    'final_selected',
    'joined',
    'rejected',
  ]),
  teacher: pipelineTeacherSchema,
  interview: pipelineInterviewSchema,
  interview_notes: z.string().nullable(),
  interview_feedback: z.string().nullable(),
  stage_history: z.array(pipelineStageHistorySchema),
  messages: z.array(pipelineMessageSchema),
});

export type PipelineCard = z.infer<typeof pipelineCardSchema>;

export const pipelineCardListResponseSchema = z.object({
  items: z.array(pipelineCardSchema),
});

export type PipelineCardListResponse = z.infer<typeof pipelineCardListResponseSchema>;

export const schoolCandidateDetailSchema = z.object({
  candidate: pipelineTeacherSchema,
  stage_history: z.array(pipelineStageHistorySchema),
  interview: pipelineInterviewSchema.nullable(),
  interview_notes: z.string().nullable(),
  interview_feedback: z.string().nullable(),
  messages: z.array(pipelineMessageSchema),
});

export type SchoolCandidateDetail = z.infer<typeof schoolCandidateDetailSchema>;

export const adminSchoolDetailSchema = z.object({
  school: schoolSummarySchema,
  documents: z.array(schoolDocumentSchema),
  verification_history: z.array(schoolVerificationHistorySchema),
  requirements: z.array(requirementSummarySchema),
  backlog: z.array(pipelineCardSchema),
});

export type AdminSchoolDetail = z.infer<typeof adminSchoolDetailSchema>;

export const adminSchoolVerifyRequestSchema = z
  .object({
    approval_status: z.enum(['approved', 'rejected']),
    reason: z.string().trim().min(1).max(2000).optional(),
  })
  .superRefine((input, context) => {
    if (input.approval_status === 'rejected' && input.reason === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'is required when rejecting a school',
      });
    }
  });

export type AdminSchoolVerifyRequest = z.infer<typeof adminSchoolVerifyRequestSchema>;

export const adminSchoolBlockRequestSchema = z.object({
  reason: z.string().trim().min(1).max(2000),
});

export type AdminSchoolBlockRequest = z.infer<typeof adminSchoolBlockRequestSchema>;

export const adminRequirementListResponseSchema = requirementListResponseSchema;

export type AdminRequirementListResponse = z.infer<typeof adminRequirementListResponseSchema>;

export const schoolPipelineRejectRequestSchema = z.object({
  reason: z.string().trim().min(1),
});

export type SchoolPipelineRejectRequest = z.infer<typeof schoolPipelineRejectRequestSchema>;

export const schoolPipelineScheduleInterviewRequestSchema = z.object({
  scheduled_at: z.iso.datetime({ offset: true }),
  mode: z.enum(['online', 'offline']),
  notes: z.string().optional(),
});

export type SchoolPipelineScheduleInterviewRequest = z.infer<
  typeof schoolPipelineScheduleInterviewRequestSchema
>;

export const schoolPipelineInterviewCompleteRequestSchema = z.object({
  result: z.enum(['selected', 'rejected']),
  feedback: z.string().optional(),
});

export type SchoolPipelineInterviewCompleteRequest = z.infer<
  typeof schoolPipelineInterviewCompleteRequestSchema
>;

export const schoolPipelineNoShowResponseSchema = z.object({
  pipeline_id: z.uuid(),
  status: z.literal('rejected'),
  strike_id: z.uuid(),
  strike_count: z.number().int(),
  auto_banned: z.boolean(),
});

export type SchoolPipelineNoShowResponse = z.infer<typeof schoolPipelineNoShowResponseSchema>;

export const schoolPipelineMarkJoinedRequestSchema = z
  .object({
    joined_on: z.iso.date(),
    salary_confirmed: z.boolean(),
    salary_amount: z.number().finite().positive(),
  })
  .superRefine((input, context) => {
    if (input.salary_confirmed !== true) {
      context.addIssue({
        code: 'custom',
        path: ['salary_confirmed'],
        message: 'Salary must be confirmed to mark joined.',
      });
    }
  });

export type SchoolPipelineMarkJoinedRequest = z.infer<typeof schoolPipelineMarkJoinedRequestSchema>;

export const schoolPipelineMarkJoinedResponseSchema = pipelineCardSchema.extend({
  commission_created: z.boolean(),
  commission_status: z.literal('pending'),
});

export type SchoolPipelineMarkJoinedResponse = z.infer<
  typeof schoolPipelineMarkJoinedResponseSchema
>;
