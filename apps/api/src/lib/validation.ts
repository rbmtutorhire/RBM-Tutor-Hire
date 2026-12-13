import type { ErrorField } from '@rbm/contracts';
import type { Request } from 'express';
import type { z } from 'zod';

import { ApiError } from './errors.js';

export function parseQuery<Schema extends z.ZodType>(
  schema: Schema,
  request: Request,
): z.infer<Schema> {
  const result = schema.safeParse(request.query);

  if (result.success) {
    return result.data;
  }

  const fields: ErrorField[] = result.error.issues.map((issue) => ({
    field: issue.path.length === 0 ? 'query' : issue.path.join('.'),
    issue: issue.message,
  }));

  throw ApiError.validation(fields);
}

export function parseBody<Schema extends z.ZodType>(
  schema: Schema,
  request: Request,
): z.infer<Schema> {
  const result = schema.safeParse(request.body);

  if (result.success) {
    return result.data;
  }

  const fields: ErrorField[] = result.error.issues.map((issue) => ({
    field: issue.path.length === 0 ? 'body' : issue.path.join('.'),
    issue: issue.message,
  }));

  throw ApiError.validation(fields);
}
