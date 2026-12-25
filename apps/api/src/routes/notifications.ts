import { notificationHistoryListQuerySchema } from '@rbm/contracts';
import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { parseQuery } from '../lib/validation.js';
import { requireAuth, requirePagePermissionIfAdmin } from '../middleware/auth.js';
import {
  listNotificationHistory,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notification-history.js';

export const notificationsRouter: ReturnType<typeof Router> = Router();

notificationsRouter.use(requireAuth, requirePagePermissionIfAdmin('admin_notifications'));

function notificationId(request: Request): string {
  const parsed = z.uuid().safeParse(request.params.id);

  if (!parsed.success) {
    throw ApiError.notFound('Notification not found.');
  }

  return parsed.data;
}

function callerRole(locals: Record<string, unknown>): string {
  return typeof locals.role === 'string' ? locals.role : '';
}

notificationsRouter.get('/', async (request, response) => {
  const query = parseQuery(notificationHistoryListQuerySchema, request);
  const data = await listNotificationHistory(
    response.locals.userId as string,
    callerRole(response.locals),
    query,
  );

  response.status(200).json({ success: true, data });
});

notificationsRouter.post('/read-all', async (_request, response) => {
  const data = await markAllNotificationsRead(response.locals.userId as string);

  response.status(200).json({ success: true, data });
});

notificationsRouter.patch('/:id/read', async (request, response) => {
  const data = await markNotificationRead(
    response.locals.userId as string,
    callerRole(response.locals),
    notificationId(request),
  );

  response.status(200).json({ success: true, data });
});
