import {
  schoolMessageCreateRequestSchema,
  schoolPipelineInterviewCompleteRequestSchema,
  schoolPipelineMarkJoinedRequestSchema,
  schoolPipelineRejectRequestSchema,
  schoolPipelineScheduleInterviewRequestSchema,
} from '@rbm/contracts';
import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { parseBody } from '../lib/validation.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { requireOnboardingComplete } from '../middleware/onboarding.js';
import { createSchoolMessage, listSchoolRequirementMessages } from '../services/message.js';
import {
  assertSchoolActionAccess,
  completeSchoolInterview,
  finalSelectSchoolCandidate,
  markSchoolCandidateJoined,
  rejectSchoolCandidate,
  reportSchoolInterviewNoShow,
  scheduleSchoolInterview,
  selectSchoolCandidate,
} from '../services/pipeline-actions.js';
import { getSchoolCandidate, getSchoolRequirementPipeline } from '../services/school-pipeline.js';

export const schoolPipelineRouter: ReturnType<typeof Router> = Router();

schoolPipelineRouter.use(requireAuth, requireRole('school'), requireOnboardingComplete);

function requirementId(request: Request): string {
  const parsed = z.uuid().safeParse(request.params.requirementId);

  if (!parsed.success) {
    throw ApiError.notFound('Requirement not found.');
  }

  return parsed.data;
}

function pipelineId(request: Request): string {
  const parsed = z.uuid().safeParse(request.params.id);

  if (!parsed.success) {
    throw ApiError.notFound('Candidate not found.');
  }

  return parsed.data;
}

schoolPipelineRouter.get('/requirements/:requirementId/pipeline', async (request, response) => {
  const data = await getSchoolRequirementPipeline(
    response.locals.userId as string,
    requirementId(request),
  );

  response.status(200).json({ success: true, data });
});

schoolPipelineRouter.get('/requirements/:requirementId/messages', async (request, response) => {
  const data = await listSchoolRequirementMessages(
    response.locals.userId as string,
    requirementId(request),
  );

  response.status(200).json({ success: true, data });
});

schoolPipelineRouter.post('/requirements/:requirementId/messages', async (request, response) => {
  const input = parseBody(schoolMessageCreateRequestSchema, request);
  const data = await createSchoolMessage(
    response.locals.userId as string,
    requirementId(request),
    input,
  );

  response.status(201).json({ success: true, data });
});

schoolPipelineRouter.get('/pipeline/:id', async (request, response) => {
  const data = await getSchoolCandidate(response.locals.userId as string, pipelineId(request));

  response.status(200).json({ success: true, data });
});

schoolPipelineRouter.post('/pipeline/:id/select', async (request, response) => {
  const data = await selectSchoolCandidate(response.locals.userId as string, pipelineId(request));

  response.status(200).json({ success: true, data });
});

schoolPipelineRouter.post('/pipeline/:id/reject', async (request, response) => {
  const userId = response.locals.userId as string;
  const id = pipelineId(request);
  await assertSchoolActionAccess(userId, id);
  const input = parseBody(schoolPipelineRejectRequestSchema, request);
  const data = await rejectSchoolCandidate(userId, id, input);

  response.status(200).json({ success: true, data });
});

schoolPipelineRouter.post('/pipeline/:id/schedule-interview', async (request, response) => {
  const userId = response.locals.userId as string;
  const id = pipelineId(request);
  await assertSchoolActionAccess(userId, id);
  const input = parseBody(schoolPipelineScheduleInterviewRequestSchema, request);
  const data = await scheduleSchoolInterview(userId, id, input);

  if (input.notes !== undefined) {
    request.log.info({ pipeline_id: id, notes: input.notes }, 'School interview notes recorded');
  }

  response.status(200).json({ success: true, data });
});

schoolPipelineRouter.post('/pipeline/:id/interview-complete', async (request, response) => {
  const userId = response.locals.userId as string;
  const id = pipelineId(request);
  await assertSchoolActionAccess(userId, id);
  const input = parseBody(schoolPipelineInterviewCompleteRequestSchema, request);
  const data = await completeSchoolInterview(userId, id, input);

  if (input.result === 'selected' && input.feedback !== undefined) {
    request.log.info(
      { pipeline_id: id, feedback: input.feedback },
      'School interview feedback recorded without a persistence column',
    );
  }

  response.status(200).json({ success: true, data });
});

schoolPipelineRouter.post('/pipeline/:id/interview-no-show', async (request, response) => {
  const data = await reportSchoolInterviewNoShow(
    response.locals.userId as string,
    pipelineId(request),
  );

  response.status(200).json({ success: true, data });
});

schoolPipelineRouter.post('/pipeline/:id/final-select', async (request, response) => {
  const data = await finalSelectSchoolCandidate(
    response.locals.userId as string,
    pipelineId(request),
  );

  response.status(200).json({ success: true, data });
});

schoolPipelineRouter.post('/pipeline/:id/mark-joined', async (request, response) => {
  const userId = response.locals.userId as string;
  const id = pipelineId(request);
  await assertSchoolActionAccess(userId, id);
  const input = parseBody(schoolPipelineMarkJoinedRequestSchema, request);
  const result = await markSchoolCandidateJoined(userId, id, input);

  response.status(result.created ? 201 : 200).json({ success: true, data: result.data });
});
