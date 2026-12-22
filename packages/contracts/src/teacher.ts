import { z } from 'zod';

import { sessionUserSchema } from './auth.js';

export const teacherApprovalStatusSchema = z.enum(['draft', 'pending', 'approved', 'rejected']);
export const teacherAccountStatusSchema = z.enum(['inactive', 'active', 'suspended']);
export const genderSchema = z.enum(['male', 'female', 'other']);
export const maritalStatusSchema = z.enum(['single', 'married', 'divorced', 'widowed']);
export const englishLevelSchema = z.enum(['basic', 'intermediate', 'advanced', 'fluent']);
export const salaryTypeSchema = z.enum(['hourly', 'monthly', 'both']);
export const schoolTypeSchema = z.enum(['government', 'private', 'semi_private', 'international']);

export const masterReferenceSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
});

export const qualificationReferenceSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  category: z.string(),
});

export const districtReferenceSchema = z.object({
  id: z.string().uuid(),
  state_id: z.string().uuid(),
  name: z.string(),
  is_launched: z.boolean().optional(),
});

export const teacherQualificationSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  category: z.string(),
  specialization: z.string().nullable(),
  institute_name: z.string().nullable(),
  passing_year: z.number().int(),
  percentage: z.number(),
});

export const teacherDocumentTypeSchema = z.enum(['photo', 'qualification_certificate', 'resume']);

export const teacherDocumentSchema = z.object({
  id: z.string().uuid(),
  document_type: z.string(),
  original_filename: z.string(),
  mime_type: z.string(),
  size_bytes: z.number().int().nonnegative(),
  verification_status: z.enum(['pending', 'verified', 'rejected']),
  is_current: z.boolean(),
  uploaded_at: z.iso.datetime({ offset: true }),
});

export type TeacherDocument = z.infer<typeof teacherDocumentSchema>;

export const teacherDocumentListResponseSchema = z.object({
  items: z.array(teacherDocumentSchema),
});

export type TeacherDocumentListResponse = z.infer<typeof teacherDocumentListResponseSchema>;

export const teacherDocumentUploadUrlRequestSchema = z.object({
  doc_type: z.string().trim().min(1),
  original_filename: z.string().trim().min(1).max(255),
  mime_type: z.string().trim().min(1),
  size_bytes: z.number().int().positive(),
});

export type TeacherDocumentUploadUrlRequest = z.infer<typeof teacherDocumentUploadUrlRequestSchema>;

export const teacherDocumentUploadUrlResponseSchema = z.object({
  upload_url: z.url(),
  storage_key: z.string().min(1),
  expires_in: z.number().int().positive(),
});

export type TeacherDocumentUploadUrlResponse = z.infer<
  typeof teacherDocumentUploadUrlResponseSchema
>;

export const teacherDocumentRegisterRequestSchema = z.object({
  doc_type: z.string().trim().min(1),
  storage_key: z.string().trim().min(1),
  original_filename: z.string().trim().min(1).max(255),
  mime_type: z.string().trim().min(1),
  size_bytes: z.number().int().positive(),
});

export type TeacherDocumentRegisterRequest = z.infer<typeof teacherDocumentRegisterRequestSchema>;

export const teacherDocumentPreviewResponseSchema = z.object({
  preview_url: z.url(),
  expires_in: z.number().int().positive(),
});

export type TeacherDocumentPreviewResponse = z.infer<typeof teacherDocumentPreviewResponseSchema>;

export const onboardingEventNameSchema = z.enum([
  'onboarding_started',
  'step_viewed',
  'step_saved',
  'validation_error',
  'document_upload_started',
  'document_upload_failed',
  'document_uploaded',
  'agreement_accepted',
  'submitted',
  'approved',
  'rejected',
  'resubmitted',
  'abandoned',
]);

export type OnboardingEventName = z.infer<typeof onboardingEventNameSchema>;

export const onboardingStepSchema = z.enum([
  'mobile_verification',
  'personal_details',
  'subjects_classes',
  'qualifications',
  'locations',
  'documents',
  'agreement',
  'review',
  'status',
]);

export type OnboardingStep = z.infer<typeof onboardingStepSchema>;

export const onboardingEventRequestSchema = z.object({
  event_name: onboardingEventNameSchema,
  step: onboardingStepSchema,
  properties: z.object({}).strict().optional(),
});

export type OnboardingEventRequest = z.infer<typeof onboardingEventRequestSchema>;

export const onboardingFunnelQuerySchema = z.object({
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
  step: onboardingStepSchema.optional(),
});

export type OnboardingFunnelQuery = z.infer<typeof onboardingFunnelQuerySchema>;

export const onboardingFunnelStepSchema = z.object({
  step: onboardingStepSchema,
  started: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  dropped: z.number().int().nonnegative(),
  conversion_rate: z.number().min(0).max(1).nullable(),
});

export type OnboardingFunnelStep = z.infer<typeof onboardingFunnelStepSchema>;

export const onboardingFunnelResponseSchema = z.object({
  steps: z.array(onboardingFunnelStepSchema),
  totals: z.object({
    started: z.number().int().nonnegative(),
    submitted: z.number().int().nonnegative(),
    approved: z.number().int().nonnegative(),
    rejected: z.number().int().nonnegative(),
    resubmitted: z.number().int().nonnegative(),
  }),
});

export type OnboardingFunnelResponse = z.infer<typeof onboardingFunnelResponseSchema>;

export const teacherClassSubjectSchema = z.object({
  class_id: z.string().uuid(),
  subject_id: z.string().uuid(),
});

export type TeacherClassSubject = z.infer<typeof teacherClassSubjectSchema>;

export const teacherSummarySchema = z.object({
  teacher_id: z.string().uuid(),
  teacher_code: z.string(),
  full_name: z.string(),
  gender: genderSchema.nullable(),
  date_of_birth: z.iso.date().nullable(),
  marital_status: maritalStatusSchema.nullable(),
  english_level: englishLevelSchema.nullable(),
  has_conveyance: z.boolean(),
  experience_months: z.number().int(),
  expected_salary: z.number(),
  salary_type: salaryTypeSchema.nullable(),
  about: z.string().nullable(),
  current_step: z.number().int(),
  approval_status: teacherApprovalStatusSchema,
  submitted_for_review_at: z.iso.datetime({ offset: true }).nullable(),
  rejection_reason: z.string().nullable(),
  account_status: teacherAccountStatusSchema,
  contact: z.object({
    email: z.string().email(),
    mobile: z.string().nullable(),
  }),
  strike_count: z.number().int(),
  is_banned: z.boolean(),
  is_deleted: z.boolean(),
  address: z.string().nullable(),
  home_pincode: z.string().nullable(),
  subjects: z.array(masterReferenceSchema),
  classes: z.array(masterReferenceSchema),
  class_subjects: z.array(teacherClassSubjectSchema),
  districts: z.array(districtReferenceSchema),
  qualifications: z.array(teacherQualificationSchema),
});

export type TeacherSummary = z.infer<typeof teacherSummarySchema>;

export const schoolSummarySchema = z.object({
  school_id: z.string().uuid(),
  school_code: z.string(),
  name: z.string(),
  contact_person: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  address: z.string().nullable(),
  pincode: z.string().nullable(),
  district_id: z.string().uuid().nullable(),
  school_type_id: z.string().uuid().nullable(),
  school_type: z.string().nullable(),
  board_id: z.string().uuid().nullable(),
  board: z.string().nullable(),
  website: z.string().nullable(),
  established_year: z.number().int(),
  profile_completed: z.boolean(),
  approval_status: teacherApprovalStatusSchema,
  onboarding_version: z.number().int().min(1).max(2),
  verification_required: z.boolean(),
  contact_phone_verified: z.boolean(),
  contact_email_verified: z.boolean(),
  submitted_at: z.iso.datetime({ offset: true }).nullable(),
  updated_at: z.iso.datetime({ offset: true }).nullable(),
  rejection_reason: z.string().nullable(),
  is_active: z.boolean(),
  blocked_at: z.iso.datetime({ offset: true }).nullable(),
  block_reason: z.string().nullable(),
});

export type SchoolSummary = z.infer<typeof schoolSummarySchema>;

export const meResponseSchema = z.object({
  user: sessionUserSchema,
  teacher: teacherSummarySchema.optional(),
  school: schoolSummarySchema.optional(),
});

export type MeResponse = z.infer<typeof meResponseSchema>;

export const teacherBaseRequestSchema = z.object({
  full_name: z.string().trim().min(1).max(200),
  gender: genderSchema.optional(),
  date_of_birth: z.iso
    .date()
    .refine(
      (value) => new Date(`${value}T00:00:00.000Z`) <= new Date(),
      'must not be in the future',
    )
    .optional(),
  marital_status: maritalStatusSchema.optional(),
  english_level: englishLevelSchema.optional(),
  has_conveyance: z.boolean().optional(),
  experience_months: z.number().int().min(0).optional(),
  expected_salary: z.number().positive().optional(),
  salary_type: salaryTypeSchema.optional(),
  about: z.string().trim().max(2000).optional(),
});

export type TeacherBaseRequest = z.infer<typeof teacherBaseRequestSchema>;

export const teacherQualificationInputSchema = z.object({
  qualification_id: z.string().uuid(),
  specialization: z.string().trim().max(200).nullable().optional(),
  institute_name: z.string().trim().max(200).nullable().optional(),
  board_university: z.string().trim().max(200).nullable().optional(),
  passing_year: z.number().int().min(1900).max(2100).optional(),
  percentage: z.number().min(0).max(100).optional(),
});

export const teacherDomainRequestSchema = z.object({
  class_subjects: z.array(teacherClassSubjectSchema).min(1),
  qualifications: z.array(teacherQualificationInputSchema).optional(),
});

export type TeacherDomainRequest = z.infer<typeof teacherDomainRequestSchema>;

export const teacherLocationsRequestSchema = z.object({
  district_ids: z
    .array(z.string().uuid())
    .min(1)
    .max(10)
    .refine((values) => new Set(values).size === values.length, 'must not contain duplicates'),
  home_pincode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'must be a 6-digit PIN'),
  address: z.string().trim().min(1, 'is required').max(1000),
});

export type TeacherLocationsRequest = z.infer<typeof teacherLocationsRequestSchema>;

export const teacherCompleteResponseSchema = z.object({
  profile_completed: z.literal(true),
  approval_status: z.literal('pending'),
});

export type TeacherCompleteResponse = z.infer<typeof teacherCompleteResponseSchema>;

export const teacherAgreementCurrentSchema = z.object({
  terms_version: z.string(),
  commission_rate_min: z.number(),
  commission_rate_max: z.number(),
  commission_rate_applicable: z.number(),
  min_commission: z.number(),
  terms_text: z.string(),
  accepted: z.boolean(),
});

export type TeacherAgreementCurrent = z.infer<typeof teacherAgreementCurrentSchema>;

export const teacherAgreementAcceptRequestSchema = z.object({
  terms_version: z.string().trim().min(1).max(100),
  commission_rate: z.number().positive(),
});

export type TeacherAgreementAcceptRequest = z.infer<typeof teacherAgreementAcceptRequestSchema>;

export const teacherAgreementAcceptanceSchema = z.object({
  id: z.string().uuid(),
  teacher_id: z.string().uuid(),
  terms_version: z.string(),
  commission_rate_shown: z.number(),
  min_commission_shown: z.number(),
  terms_text_snapshot: z.string().nullable(),
  accepted_at: z.iso.datetime({ offset: true }),
  is_current: z.boolean(),
});

export type TeacherAgreementAcceptance = z.infer<typeof teacherAgreementAcceptanceSchema>;

export const masterStatesResponseSchema = z.object({
  items: z.array(masterReferenceSchema),
});

export const masterDistrictsResponseSchema = z.object({
  items: z.array(districtReferenceSchema),
});

export const masterSubjectsResponseSchema = z.object({
  items: z.array(masterReferenceSchema),
});

export const masterClassesResponseSchema = z.object({
  items: z.array(masterReferenceSchema),
});

export const classSubjectMappingSchema = z.object({
  class_id: z.string().uuid(),
  subject_id: z.string().uuid(),
});

export type ClassSubjectMapping = z.infer<typeof classSubjectMappingSchema>;

export const masterClassSubjectsResponseSchema = z.object({
  items: z.array(classSubjectMappingSchema),
});

export const masterQualificationsResponseSchema = z.object({
  items: z.array(qualificationReferenceSchema),
});

export const masterPincodeResponseSchema = z.object({
  pincode: z.string().regex(/^\d{6}$/),
  state: z.object({ id: z.string().uuid(), name: z.string() }),
  district: z.object({ id: z.string().uuid(), name: z.string(), state_id: z.string().uuid() }),
  locality_name: z.string().nullable(),
  is_launched: z.boolean(),
});

export type MasterPincodeResponse = z.infer<typeof masterPincodeResponseSchema>;

export const masterPincodeListItemSchema = z.object({
  pincode: z.string().regex(/^\d{6}$/),
  locality_name: z.string().nullable(),
  is_launched: z.boolean(),
});

export const masterPincodesResponseSchema = z.object({
  items: z.array(masterPincodeListItemSchema),
});

export type MasterPincodeListItem = z.infer<typeof masterPincodeListItemSchema>;
export type MasterPincodesResponse = z.infer<typeof masterPincodesResponseSchema>;

export type MasterStatesResponse = z.infer<typeof masterStatesResponseSchema>;
export type MasterDistrictsResponse = z.infer<typeof masterDistrictsResponseSchema>;
export type MasterSubjectsResponse = z.infer<typeof masterSubjectsResponseSchema>;
export type MasterClassesResponse = z.infer<typeof masterClassesResponseSchema>;
export type MasterClassSubjectsResponse = z.infer<typeof masterClassSubjectsResponseSchema>;
export type MasterQualificationsResponse = z.infer<typeof masterQualificationsResponseSchema>;
