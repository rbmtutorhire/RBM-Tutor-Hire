import { z } from 'zod';

import { ERROR_STATUS, type ErrorCode } from './error-codes.js';

export const errorFieldSchema = z.object({
  field: z.string().min(1),
  issue: z.string().min(1),
});

export type ErrorField = z.infer<typeof errorFieldSchema>;

const errorBodyBaseSchema = z.object({
  code: z.enum(Object.keys(ERROR_STATUS) as [ErrorCode, ...ErrorCode[]]),
  message: z.string().min(1),
  fields: z.array(errorFieldSchema).min(1).optional(),
  details: z.record(z.string(), z.unknown()).optional(),
  request_id: z.string().uuid().optional(),
});

export const errorBodySchema = errorBodyBaseSchema.superRefine((error, context) => {
  const status = ERROR_STATUS[error.code];

  if (status === 400) {
    if (error.fields === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['fields'],
        message: '400 responses must include fields[]',
      });
    }
  } else if (error.fields !== undefined) {
    context.addIssue({
      code: 'custom',
      path: ['fields'],
      message: 'fields[] is allowed only on 400 responses',
    });
  }

  if (error.code === 'INVOICE_EXISTS' || error.code === 'CONTACT_EXISTS') {
    if (error.details === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['details'],
        message: `${error.code} must include details`,
      });
    }
  } else if (error.details !== undefined) {
    context.addIssue({
      code: 'custom',
      path: ['details'],
      message: 'details is allowed only on INVOICE_EXISTS or CONTACT_EXISTS',
    });
  }

  if (status === 500) {
    if (error.request_id === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['request_id'],
        message: '500 responses must include request_id',
      });
    }
  } else if (error.request_id !== undefined) {
    context.addIssue({
      code: 'custom',
      path: ['request_id'],
      message: 'request_id is allowed only on 500 responses',
    });
  }
});

export type ErrorBody = z.infer<typeof errorBodyBaseSchema>;

export const errorEnvelopeSchema = z.object({
  success: z.literal(false),
  error: errorBodySchema,
});

export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;

export function successEnvelopeSchema<T extends z.ZodType>(data: T) {
  return z.object({
    success: z.literal(true),
    data,
  });
}

export interface SuccessEnvelope<T> {
  success: true;
  data: T;
}

export interface ErrorEnvelopeType {
  success: false;
  error: ErrorBody;
}

export type ApiEnvelope<T> = SuccessEnvelope<T> | ErrorEnvelopeType;

export const paginationSchema = z.object({
  page: z.number().int().positive(),
  limit: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  total_pages: z.number().int().nonnegative(),
});

export type Pagination = z.infer<typeof paginationSchema>;

export function listEnvelopeSchema<T extends z.ZodType>(item: T) {
  return successEnvelopeSchema(
    z.object({
      items: z.array(item),
      pagination: paginationSchema,
    }),
  );
}
