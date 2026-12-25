import {
  requirementCreateRequestSchema,
  requirementListQuerySchema,
  requirementStatusRequestSchema,
  requirementUpdateRequestSchema,
} from '@rbm/contracts';
import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { parseBody, parseQuery } from '../lib/validation.js';
import { requireAuth, requireSchoolOrAdminPage, requireRole } from '../middleware/auth.js';
import { requireOnboardingComplete } from '../middleware/onboarding.js';
import {
  changeRequirementStatus,
  createRequirement,
  getRequirement,
  listRequirements,
  updateRequirement,
} from '../services/requirement.js';

export const requirementsRouter: ReturnType<typeof Router> = Router();

requirementsRouter.use(requireAuth);

const schoolOnly = requireRole('school');

function requirementId(request: Request): string {
  const parsed = z.uuid().safeParse(request.params.id);

  if (!parsed.success) {
    throw ApiError.notFound('Requirement not found.');
  }

  return parsed.data;
}

function callerRole(response: { locals: Record<string, unknown> }): 'school' | 'admin' {
  return response.locals.role === 'admin' ? 'admin' : 'school';
}

requirementsRouter.get(
  '/',
  requireSchoolOrAdminPage('requirements'),
  requireOnboardingComplete,
  async (request, response) => {
    const query = parseQuery(requirementListQuerySchema, request);
    const data = await listRequirements(
      callerRole(response),
      response.locals.userId as string,
      query,
    );

    response.status(200).json({ success: true, data });
  },
);

requirementsRouter.post('/', schoolOnly, requireOnboardingComplete, async (request, response) => {
  const input = parseBody(requirementCreateRequestSchema, request);
  const data = await createRequirement(response.locals.userId as string, input);

  response.status(201).json({ success: true, data });
});

requirementsRouter.get(
  '/:id',
  requireSchoolOrAdminPage('requirements'),
  requireOnboardingComplete,
  async (request, response) => {
    const data = await getRequirement(
      callerRole(response),
      response.locals.userId as string,
      requirementId(request),
    );

    response.status(200).json({ success: true, data });
  },
);

requirementsRouter.put(
  '/:id',
  requireSchoolOrAdminPage('requirements'),
  requireOnboardingComplete,
  async (request, response) => {
    const input = parseBody(requirementUpdateRequestSchema, request);
    const data = await updateRequirement(
      callerRole(response),
      response.locals.userId as string,
      requirementId(request),
      input,
    );

    response.status(200).json({ success: true, data });
  },
);

requirementsRouter.patch(
  '/:id/status',
  requireSchoolOrAdminPage('requirements'),
  requireOnboardingComplete,
  async (request, response) => {
    const input = parseBody(requirementStatusRequestSchema, request);
    const data = await changeRequirementStatus(
      callerRole(response),
      response.locals.userId as string,
      requirementId(request),
      input,
    );

    response.status(200).json({ success: true, data });
  },
);
