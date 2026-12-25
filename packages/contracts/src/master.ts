import { z } from 'zod';

export const boardReferenceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});

export const schoolTypeReferenceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});

export const masterBoardsResponseSchema = z.object({
  items: z.array(boardReferenceSchema),
});

export const masterSchoolTypesResponseSchema = z.object({
  items: z.array(schoolTypeReferenceSchema),
});

export const hiringTypeReferenceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});

export const experienceLevelReferenceSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});

export const masterHiringTypesResponseSchema = z.object({
  items: z.array(hiringTypeReferenceSchema),
});

export const masterExperienceLevelsResponseSchema = z.object({
  items: z.array(experienceLevelReferenceSchema),
});

export type BoardReference = z.infer<typeof boardReferenceSchema>;
export type SchoolTypeReference = z.infer<typeof schoolTypeReferenceSchema>;
export type HiringTypeReference = z.infer<typeof hiringTypeReferenceSchema>;
export type ExperienceLevelReference = z.infer<typeof experienceLevelReferenceSchema>;
export type MasterBoardsResponse = z.infer<typeof masterBoardsResponseSchema>;
export type MasterSchoolTypesResponse = z.infer<typeof masterSchoolTypesResponseSchema>;
export type MasterHiringTypesResponse = z.infer<typeof masterHiringTypesResponseSchema>;
export type MasterExperienceLevelsResponse = z.infer<typeof masterExperienceLevelsResponseSchema>;

export const adminMasterTypeSchema = z.enum([
  'board',
  'school_type',
  'state',
  'district',
  'subject',
  'class',
  'qualification',
  'hiring_type',
  'experience_level',
]);

export type AdminMasterType = z.infer<typeof adminMasterTypeSchema>;

export const adminMasterItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  min_months: z.number().int().min(0).nullable().optional(),
  is_active: z.boolean(),
  display_order: z.number().int(),
  state_id: z.uuid().optional(),
  category: z.string().optional(),
  is_launched: z.boolean().optional(),
});

export type AdminMasterItem = z.infer<typeof adminMasterItemSchema>;

export const adminMasterClassSubjectSchema = z.object({
  class_id: z.uuid(),
  subject_id: z.uuid(),
});

export type AdminMasterClassSubject = z.infer<typeof adminMasterClassSubjectSchema>;

export const adminMasterListResponseSchema = z.object({
  boards: z.array(adminMasterItemSchema),
  school_types: z.array(adminMasterItemSchema),
  states: z.array(adminMasterItemSchema),
  districts: z.array(adminMasterItemSchema),
  subjects: z.array(adminMasterItemSchema),
  classes: z.array(adminMasterItemSchema),
  qualifications: z.array(adminMasterItemSchema),
  hiring_types: z.array(adminMasterItemSchema),
  experience_levels: z.array(adminMasterItemSchema),
  class_subjects: z.array(adminMasterClassSubjectSchema),
});

export type AdminMasterListResponse = z.infer<typeof adminMasterListResponseSchema>;

export const adminMasterWriteRequestSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  state_id: z.uuid().optional(),
  category: z.string().trim().min(1).max(100).optional(),
  min_months: z.number().int().min(0).max(1200).optional(),
  is_active: z.boolean().optional(),
  is_launched: z.boolean().optional(),
  display_order: z.number().int().min(0).max(10000).optional(),
});

export type AdminMasterWriteRequest = z.infer<typeof adminMasterWriteRequestSchema>;

export const adminMasterClassSubjectCreateRequestSchema = adminMasterClassSubjectSchema;

export type AdminMasterClassSubjectCreateRequest = z.infer<
  typeof adminMasterClassSubjectCreateRequestSchema
>;

export const adminMasterStatusSchema = z.enum(['all', 'active', 'inactive']);

export type AdminMasterStatus = z.infer<typeof adminMasterStatusSchema>;

const pageSchema = z.coerce.number().int().min(1).default(1);
const pageSizeSchema = z.coerce.number().int().min(1).max(100).default(50);

export const adminMasterListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: adminMasterStatusSchema.default('all'),
  state_id: z.uuid().optional(),
  category: z.string().trim().min(1).max(100).optional(),
  page: pageSchema,
  page_size: pageSizeSchema,
});

export type AdminMasterListQuery = z.infer<typeof adminMasterListQuerySchema>;

export const adminMasterPageMetaSchema = z.object({
  page: z.number().int().min(1),
  page_size: z.number().int().min(1).max(100),
  total: z.number().int().min(0),
  has_next: z.boolean(),
  has_previous: z.boolean(),
});

export const adminMasterFacetsSchema = z.object({
  states: z.array(adminMasterItemSchema).optional(),
  categories: z.array(z.string()).optional(),
});

export type AdminMasterFacets = z.infer<typeof adminMasterFacetsSchema>;

export const adminMasterPageResponseSchema = z.object({
  items: z.array(adminMasterItemSchema),
  ...adminMasterPageMetaSchema.shape,
  facets: adminMasterFacetsSchema.optional(),
});

export type AdminMasterPageResponse = z.infer<typeof adminMasterPageResponseSchema>;

export const adminMasterClassSubjectQuerySchema = z.object({
  class_id: z.uuid().optional(),
  subject_id: z.uuid().optional(),
  page: pageSchema,
  page_size: pageSizeSchema,
});

export type AdminMasterClassSubjectQuery = z.infer<typeof adminMasterClassSubjectQuerySchema>;

export const adminMasterClassSubjectPageResponseSchema = z.object({
  items: z.array(adminMasterClassSubjectSchema),
  ...adminMasterPageMetaSchema.shape,
});

export type AdminMasterClassSubjectPageResponse = z.infer<
  typeof adminMasterClassSubjectPageResponseSchema
>;

export const adminMasterClassSubjectGroupSchema = adminMasterItemSchema.extend({
  subjects: z.array(adminMasterItemSchema),
});

export type AdminMasterClassSubjectGroup = z.infer<typeof adminMasterClassSubjectGroupSchema>;

export const adminMasterClassSubjectGroupPageResponseSchema = z.object({
  classes: z.array(adminMasterClassSubjectGroupSchema),
  ...adminMasterPageMetaSchema.shape,
});

export type AdminMasterClassSubjectGroupPageResponse = z.infer<
  typeof adminMasterClassSubjectGroupPageResponseSchema
>;
