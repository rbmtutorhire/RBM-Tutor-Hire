import { z } from 'zod';

import { paginationSchema } from './envelope.js';

const messageBodySchema = z
  .string()
  .min(1)
  .max(2000)
  .refine((value) => value.trim().length > 0, {
    message: 'must not be empty',
  });

export const messageSchema = z.object({
  id: z.uuid(),
  requirement_id: z.uuid(),
  requirement_teacher_id: z.uuid().nullable(),
  to_role: z.enum(['teacher', 'school', 'admin']),
  sent_by: z.uuid(),
  message_body: z.string(),
  sent_at: z.iso.datetime({ offset: true }),
  seen_at: z.iso.datetime({ offset: true }).nullable(),
});

export type Message = z.infer<typeof messageSchema>;

export const messageListResponseSchema = z.object({
  items: z.array(messageSchema),
});

export type MessageListResponse = z.infer<typeof messageListResponseSchema>;

export const adminMessageCreateRequestSchema = z
  .object({
    requirement_id: z.uuid(),
    requirement_teacher_id: z.uuid().optional(),
    to_role: z.enum(['teacher', 'school']),
    message: messageBodySchema,
  })
  .superRefine((input, context) => {
    if (input.to_role === 'teacher' && input.requirement_teacher_id === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['requirement_teacher_id'],
        message: 'is required when to_role is teacher',
      });
    }
  });

export type AdminMessageCreateRequest = z.infer<typeof adminMessageCreateRequestSchema>;

export const adminMessageListQuerySchema = z.object({
  requirement_id: z.uuid(),
  requirement_teacher_id: z.uuid().optional(),
});

export type AdminMessageListQuery = z.infer<typeof adminMessageListQuerySchema>;

export const schoolMessageCreateRequestSchema = z.object({
  requirement_teacher_id: z.uuid().optional(),
  to_role: z.enum(['teacher', 'admin']),
  message: messageBodySchema,
});

export type SchoolMessageCreateRequest = z.infer<typeof schoolMessageCreateRequestSchema>;

export const adminMessageThreadKindSchema = z.enum(['requirement', 'candidate']);

export type AdminMessageThreadKind = z.infer<typeof adminMessageThreadKindSchema>;

export const adminMessageInboxQuerySchema = z.object({
  q: z.string().trim().min(1).max(200).optional(),
  kind: adminMessageThreadKindSchema.optional(),
  unread: z.enum(['true', 'false']).optional(),
  requirement_id: z.uuid().optional(),
  teacher_id: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type AdminMessageInboxQuery = z.infer<typeof adminMessageInboxQuerySchema>;

export const adminMessageInboxItemSchema = z.object({
  requirement_teacher_id: z.uuid().nullable(),
  thread_kind: adminMessageThreadKindSchema,
  requirement: z.object({
    id: z.uuid(),
    title: z.string().nullable(),
    status: z.string(),
  }),
  school: z.object({
    id: z.uuid().nullable(),
    name: z.string().nullable(),
  }),
  teacher: z
    .object({
      id: z.uuid(),
      teacher_code: z.string(),
      full_name: z.string(),
    })
    .nullable(),
  last_message_preview: z.string(),
  last_message_at: z.iso.datetime({ offset: true }),
  last_message_to_role: z.enum(['teacher', 'school', 'admin']),
  unread_count: z.number().int().nonnegative(),
});

export type AdminMessageInboxItem = z.infer<typeof adminMessageInboxItemSchema>;

export const adminMessageInboxResponseSchema = z.object({
  items: z.array(adminMessageInboxItemSchema),
  pagination: paginationSchema,
});

export type AdminMessageInboxResponse = z.infer<typeof adminMessageInboxResponseSchema>;

export const adminMessageThreadSeenRequestSchema = z.object({
  requirement_id: z.uuid(),
  requirement_teacher_id: z.uuid().optional(),
});

export type AdminMessageThreadSeenRequest = z.infer<typeof adminMessageThreadSeenRequestSchema>;

export const adminMessageThreadSeenResponseSchema = z.object({
  requirement_id: z.uuid(),
  requirement_teacher_id: z.uuid().nullable(),
  marked_count: z.number().int().nonnegative(),
  seen_at: z.iso.datetime({ offset: true }).nullable(),
});

export type AdminMessageThreadSeenResponse = z.infer<typeof adminMessageThreadSeenResponseSchema>;
