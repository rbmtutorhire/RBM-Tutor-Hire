import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { requireAuth, requirePagePermissionIfAdmin } from '../middleware/auth.js';
import { requireOnboardingComplete } from '../middleware/onboarding.js';
import { markMessageSeen } from '../services/message.js';

export const messagesRouter: ReturnType<typeof Router> = Router();

messagesRouter.use(requireAuth);

function messageId(request: Request): string {
  const parsed = z.uuid().safeParse(request.params.id);

  if (!parsed.success) {
    throw ApiError.notFound('Message not found.');
  }

  return parsed.data;
}

function callerRole(locals: Record<string, unknown>): 'teacher' | 'school' | 'admin' {
  return locals.role === 'teacher' || locals.role === 'school' || locals.role === 'admin'
    ? locals.role
    : 'teacher';
}

messagesRouter.patch(
  '/:id/seen',
  requirePagePermissionIfAdmin('admin_messages'),
  requireOnboardingComplete,
  async (request, response) => {
    const data = await markMessageSeen(
      response.locals.userId as string,
      callerRole(response.locals),
      messageId(request),
    );

    response.status(200).json({ success: true, data });
  },
);
