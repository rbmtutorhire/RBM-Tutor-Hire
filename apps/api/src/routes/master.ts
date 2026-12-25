import type { ErrorField } from '@rbm/contracts';
import { Router } from 'express';
import { z } from 'zod';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { requireAuth } from '../middleware/auth.js';

export const masterRouter: ReturnType<typeof Router> = Router();

masterRouter.use(requireAuth);

const masterOrder = [{ display_order: 'asc' as const }, { name: 'asc' as const }];

masterRouter.get('/boards', async (_request, response) => {
  const items = await getDb().boards.findMany({
    where: { is_active: true },
    select: { id: true, name: true },
    orderBy: masterOrder,
  });

  response.status(200).json({ success: true, data: { items } });
});

masterRouter.get('/school-types', async (_request, response) => {
  const items = await getDb().school_types.findMany({
    where: { is_active: true },
    select: { id: true, name: true },
    orderBy: masterOrder,
  });

  response.status(200).json({ success: true, data: { items } });
});

masterRouter.get('/hiring-types', async (_request, response) => {
  const items = await getDb().hiring_types.findMany({
    where: { is_active: true },
    select: { id: true, name: true },
    orderBy: masterOrder,
  });

  response.status(200).json({ success: true, data: { items } });
});

masterRouter.get('/experience-levels', async (_request, response) => {
  const items = await getDb().experience_levels.findMany({
    where: { is_active: true },
    select: { id: true, name: true },
    orderBy: masterOrder,
  });

  response.status(200).json({ success: true, data: { items } });
});

masterRouter.get('/states', async (_request, response) => {
  const items = await getDb().states.findMany({
    where: { is_active: true },
    select: { id: true, name: true },
    orderBy: masterOrder,
  });

  response.status(200).json({ success: true, data: { items } });
});

const districtsQuerySchema = z.object({
  state_id: z.string().uuid().optional(),
  launched_only: z.enum(['true', 'false']).optional(),
});

masterRouter.get('/districts', async (request, response) => {
  const query = districtsQuerySchema.safeParse(request.query);

  if (!query.success) {
    const fields: ErrorField[] = query.error.issues.map((issue) => ({
      field: issue.path.length === 0 ? 'query' : issue.path.join('.'),
      issue: issue.message,
    }));

    throw ApiError.validation(fields);
  }

  const items = await getDb().districts.findMany({
    where: {
      is_active: true,
      ...(query.data.state_id === undefined ? {} : { state_id: query.data.state_id }),
      ...(query.data.launched_only === 'true' ? { is_launched: true } : {}),
    },
    select: { id: true, state_id: true, name: true, is_launched: true },
    orderBy: masterOrder,
  });

  response.status(200).json({ success: true, data: { items } });
});

const pincodesQuerySchema = z.object({
  district_id: z.string().uuid(),
});

masterRouter.get('/pincodes', async (request, response) => {
  const query = pincodesQuerySchema.safeParse(request.query);

  if (!query.success) {
    const fields: ErrorField[] = query.error.issues.map((issue) => ({
      field: issue.path.length === 0 ? 'district_id' : issue.path.join('.'),
      issue: issue.message,
    }));
    throw ApiError.validation(fields);
  }

  const rows = await getDb().pincodes.findMany({
    where: { district_id: query.data.district_id, is_active: true },
    select: {
      pincode: true,
      locality: true,
      districts: { select: { is_launched: true } },
    },
    orderBy: { pincode: 'asc' },
  });

  const items = rows.map((row) => ({
    pincode: row.pincode,
    locality_name: row.locality,
    is_launched: row.districts.is_launched,
  }));

  response.status(200).json({ success: true, data: { items } });
});

const pincodeParamSchema = z.object({
  pincode: z.string().regex(/^\d{6}$/, 'must be a 6-digit PIN'),
});

masterRouter.get('/pincodes/:pincode', async (request, response) => {
  const params = pincodeParamSchema.safeParse(request.params);

  if (!params.success) {
    const fields: ErrorField[] = params.error.issues.map((issue) => ({
      field: issue.path.length === 0 ? 'pincode' : issue.path.join('.'),
      issue: issue.message,
    }));
    throw ApiError.validation(fields);
  }

  const row = await getDb().pincodes.findFirst({
    where: { pincode: params.data.pincode, is_active: true },
    select: {
      pincode: true,
      state_id: true,
      district_id: true,
      locality: true,
      districts: { select: { name: true, state_id: true, is_launched: true } },
      states: { select: { name: true } },
    },
  });

  if (!row) {
    throw new ApiError(
      'NOT_FOUND',
      `We couldn't find PIN code ${params.data.pincode}. Check the 6 digits and try again.`,
    );
  }

  response.status(200).json({
    success: true,
    data: {
      pincode: row.pincode,
      state: { id: row.state_id, name: row.states.name },
      district: {
        id: row.district_id,
        name: row.districts.name,
        state_id: row.districts.state_id,
      },
      locality_name: row.locality,
      is_launched: row.districts.is_launched,
    },
  });
});

masterRouter.get('/subjects', async (_request, response) => {
  const items = await getDb().subjects.findMany({
    where: { is_active: true },
    select: { id: true, name: true },
    orderBy: masterOrder,
  });

  response.status(200).json({ success: true, data: { items } });
});

masterRouter.get('/classes', async (_request, response) => {
  const items = await getDb().classes.findMany({
    where: { is_active: true },
    select: { id: true, name: true },
    orderBy: masterOrder,
  });

  response.status(200).json({ success: true, data: { items } });
});

masterRouter.get('/class-subjects', async (_request, response) => {
  const items = await getDb().class_subjects.findMany({
    where: { classes: { is_active: true }, subjects: { is_active: true } },
    select: { class_id: true, subject_id: true },
    orderBy: [{ class_id: 'asc' }, { subject_id: 'asc' }],
  });

  response.status(200).json({ success: true, data: { items } });
});

masterRouter.get('/qualifications', async (_request, response) => {
  const items = await getDb().qualifications.findMany({
    where: { is_active: true },
    select: { id: true, name: true, category: true },
    orderBy: masterOrder,
  });

  response.status(200).json({ success: true, data: { items } });
});
