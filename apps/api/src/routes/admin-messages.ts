import {
  adminMessageCreateRequestSchema,
  adminMessageInboxQuerySchema,
  adminMessageListQuerySchema,
  adminMessageThreadSeenRequestSchema,
} from '@rbm/contracts';
import { Router } from 'express';

import { getDb } from '../lib/db.js';
import { markRequestAudited } from '../lib/request-context.js';
import { parseBody, parseQuery } from '../lib/validation.js';
import { requireAdmin, requireAuth, requirePagePermission } from '../middleware/auth.js';
import { recordAdminAudit } from '../services/audit.js';
import {
  createAdminMessage,
  listAdminMessageThreads,
  listAdminMessages,
  markAdminMessageThreadSeen,
} from '../services/message.js';

export const adminMessagesRouter: ReturnType<typeof Router> = Router();

adminMessagesRouter.use(requireAuth, requireAdmin, requirePagePermission('admin_messages'));

adminMessagesRouter.post('/', async (request, response) => {
  const input = parseBody(adminMessageCreateRequestSchema, request);
  const data = await createAdminMessage(response.locals.userId as string, input);

  response.status(201).json({ success: true, data });
});

adminMessagesRouter.get('/threads', async (request, response) => {
  const query = parseQuery(adminMessageInboxQuerySchema, request);
  const data = await listAdminMessageThreads(query);

  response.status(200).json({ success: true, data });
});

adminMessagesRouter.post('/threads/seen', async (request, response) => {
  const input = parseBody(adminMessageThreadSeenRequestSchema, request);
  const data = await markAdminMessageThreadSeen(input);

  response.status(200).json({ success: true, data });
});

adminMessagesRouter.get('/', async (request, response) => {
  const query = parseQuery(adminMessageListQuerySchema, request);
  const data = await listAdminMessages(query);

  await recordAdminAudit(getDb(), {
    action: 'messages.thread_viewed',
    category: 'messages',
    entityType: 'message_thread',
    entityId: `${query.requirement_id}:${query.requirement_teacher_id ?? 'requirement'}`,
    summary: 'Viewed an admin message thread',
    after: {
      requirement_id: query.requirement_id,
      requirement_teacher_id: query.requirement_teacher_id ?? null,
    },
  });
  markRequestAudited();

  response.status(200).json({ success: true, data });
});
