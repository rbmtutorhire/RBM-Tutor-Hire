import { adminAuditLogListQuerySchema } from '@rbm/contracts';
import { Router } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { parseQuery } from '../lib/validation.js';
import { requireAuth, requireCapability, requireAdmin } from '../middleware/auth.js';
import { getAdminAuditLog, listAdminAuditLogs } from '../services/audit.js';

export const adminAuditRouter: ReturnType<typeof Router> = Router();

adminAuditRouter.use('/audit-logs', requireAuth, requireAdmin, requireCapability('audit_log'));

adminAuditRouter.get('/audit-logs', async (request, response) => {
  const query = parseQuery(adminAuditLogListQuerySchema, request);
  const data = await listAdminAuditLogs(query);

  response.status(200).json({ success: true, data });
});

adminAuditRouter.get('/audit-logs/:id', async (request, response) => {
  const id = z.uuid().safeParse(request.params.id);

  if (!id.success) {
    throw ApiError.notFound('Audit log entry not found.');
  }

  const data = await getAdminAuditLog(id.data);

  response.status(200).json({ success: true, data });
});
