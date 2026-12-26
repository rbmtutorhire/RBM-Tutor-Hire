import { requestListQuerySchema } from '@rbm/contracts';
import { Router } from 'express';

import { parseQuery } from '../lib/validation.js';
import { requireAdmin, requireAuth, requirePagePermission } from '../middleware/auth.js';
import {
  listAdminRequests,
  sendSourcedRequest,
  sendTeacherRequest,
  sourceTeacherRequest,
} from '../services/request.js';

export const adminRequestsRouter: ReturnType<typeof Router> = Router();

adminRequestsRouter.use(
  requireAuth,
  requireAdmin,
  requirePagePermission('requirements', 'pipeline'),
);

adminRequestsRouter.post('/', async (request, response) => {
  const result = await sendTeacherRequest(request.body);

  response.status(result.created ? 201 : 200).json({ success: true, data: result.data });
});

adminRequestsRouter.post('/source', async (request, response) => {
  const result = await sourceTeacherRequest(request.body);

  response.status(result.created ? 201 : 200).json({ success: true, data: result.data });
});

adminRequestsRouter.post('/:id/send', async (request, response) => {
  const result = await sendSourcedRequest(request.params.id);

  response.status(result.created ? 201 : 200).json({ success: true, data: result.data });
});

adminRequestsRouter.get('/', async (request, response) => {
  const query = parseQuery(requestListQuerySchema, request);
  const data = await listAdminRequests(query);

  response.status(200).json({ success: true, data });
});