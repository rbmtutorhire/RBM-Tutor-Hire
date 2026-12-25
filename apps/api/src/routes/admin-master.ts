import {
  adminMasterClassSubjectCreateRequestSchema,
  adminMasterClassSubjectQuerySchema,
  adminMasterListQuerySchema,
  adminMasterTypeSchema,
  adminMasterWriteRequestSchema,
} from '@rbm/contracts';
import { Router } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { parseBody, parseQuery } from '../lib/validation.js';
import { requireAdmin, requireAuth, requirePagePermission } from '../middleware/auth.js';
import {
  addAdminClassSubject,
  createAdminMaster,
  listAdminClassSubjectGroupsPage,
  listAdminClassSubjectsPage,
  listAdminMaster,
  listAdminMasterPage,
  removeAdminClassSubject,
  updateAdminMaster,
} from '../services/master.js';

export const adminMasterRouter: ReturnType<typeof Router> = Router();

adminMasterRouter.use(requireAuth, requireAdmin, requirePagePermission('master_data'));

function masterType(value: string) {
  const result = adminMasterTypeSchema.safeParse(value);

  if (!result.success) {
    throw ApiError.notFound('Master data type not found.');
  }

  return result.data;
}

function masterId(value: string): string {
  const result = z.uuid().safeParse(value);

  if (!result.success) {
    throw ApiError.notFound('Master data item not found.');
  }

  return result.data;
}

adminMasterRouter.get('/', async (_request, response) => {
  const data = await listAdminMaster();

  response.status(200).json({ success: true, data });
});

adminMasterRouter.get('/class-subjects/grouped', async (request, response) => {
  const query = parseQuery(adminMasterClassSubjectQuerySchema, request);
  const data = await listAdminClassSubjectGroupsPage(query);

  response.status(200).json({ success: true, data });
});

adminMasterRouter.get('/class-subjects', async (request, response) => {
  const query = parseQuery(adminMasterClassSubjectQuerySchema, request);
  const data = await listAdminClassSubjectsPage(query);

  response.status(200).json({ success: true, data });
});

adminMasterRouter.post('/class-subjects', async (request, response) => {
  const input = parseBody(adminMasterClassSubjectCreateRequestSchema, request);
  const data = await addAdminClassSubject(input);

  response.status(201).json({ success: true, data });
});

adminMasterRouter.delete('/class-subjects/:classId/:subjectId', async (request, response) => {
  await removeAdminClassSubject(
    masterId(request.params.classId),
    masterId(request.params.subjectId),
  );

  response.status(204).send();
});

adminMasterRouter.get('/:type', async (request, response) => {
  const query = parseQuery(adminMasterListQuerySchema, request);
  const data = await listAdminMasterPage(masterType(request.params.type), query);

  response.status(200).json({ success: true, data });
});

adminMasterRouter.post('/:type', async (request, response) => {
  const input = parseBody(adminMasterWriteRequestSchema, request);
  const data = await createAdminMaster(masterType(request.params.type), input);

  response.status(201).json({ success: true, data });
});

adminMasterRouter.put('/:type/:id', async (request, response) => {
  const input = parseBody(adminMasterWriteRequestSchema, request);
  const data = await updateAdminMaster(
    masterType(request.params.type),
    masterId(request.params.id),
    input,
  );

  response.status(200).json({ success: true, data });
});
