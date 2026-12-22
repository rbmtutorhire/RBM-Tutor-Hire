import { requestRespondRequestSchema } from '@rbm/contracts';
import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { parseBody } from '../lib/validation.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  getTeacherRequest,
  listTeacherRequests,
  respondToTeacherRequest,
} from '../services/request.js';

export const teacherRequestsRouter: ReturnType<typeof Router> = Router();

teacherRequestsRouter.use(requireAuth, requireRole('teacher'));

function requestId(request: Request): string {
  const parsed = z.uuid().safeParse(request.params.id);

  if (!parsed.success) {
    throw ApiError.notFound('Request not found.');
  }

  return parsed.data;
}

teacherRequestsRouter.get('/', async (_request, response) => {
  const data = await listTeacherRequests(response.locals.userId as string);

  response.status(200).json({ success: true, data });
});

teacherRequestsRouter.get('/:id', async (request, response) => {
  const data = await getTeacherRequest(response.locals.userId as string, requestId(request));

  response.status(200).json({ success: true, data });
});

teacherRequestsRouter.post('/:id/respond', async (request, response) => {
  const input = parseBody(requestRespondRequestSchema, request);
  const data = await respondToTeacherRequest(
    response.locals.userId as string,
    requestId(request),
    input,
  );

  response.status(200).json({ success: true, data });
});