import {
  adminInviteRequestSchema,
  adminSchoolBlockRequestSchema,
  adminSchoolListQuerySchema,
  adminSchoolVerifyRequestSchema,
  adminTeacherBulkRequestSchema,
  adminTeacherCorrectionRequestSchema,
  adminTeacherListQuerySchema,
  adminTeacherRejectRequestSchema,
  adminTeacherStrikeRequestSchema,
  banUserRequestSchema,
  onboardingFunnelQuerySchema,
} from '@rbm/contracts';
import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { parseBody, parseQuery } from '../lib/validation.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { setTeacherBan } from '../services/admin.js';
import {
  approveAdminTeacher,
  bulkAdminTeachers,
  correctAdminTeacher,
  getAdminTeacher,
  listAdminTeachers,
  previewAdminTeacherDocument,
  rejectAdminTeacher,
  strikeAdminTeacher,
} from '../services/admin-teacher.js';
import { createAdminInvite } from '../services/auth.js';
import { getOnboardingFunnel } from '../services/onboarding.js';
import {
  blockAdminSchool,
  getAdminSchool,
  listAdminSchools,
  unblockAdminSchool,
  verifyAdminSchool,
} from '../services/school.js';

export const adminRouter: ReturnType<typeof Router> = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.post('/invites', async (request, response) => {
  const input = parseBody(adminInviteRequestSchema, request);
  const result = await createAdminInvite(input.email);

  response.status(201).json({
    success: true,
    data: {
      user_id: result.user_id,
      email: result.email,
      role: 'admin',
      account_status: 'inactive',
      invite_expires_at: result.invite_expires_at.toISOString(),
    },
  });
});

const userIdSchema = z.string().uuid();

adminRouter.post('/users/:id/ban', async (request, response) => {
  const userId = userIdSchema.safeParse(request.params.id);

  if (!userId.success) {
    throw ApiError.notFound('Teacher not found.');
  }

  const input = parseBody(banUserRequestSchema, request);
  const result = await setTeacherBan(userId.data, input.ban);

  response.status(200).json({
    success: true,
    data: result,
  });
});

const teacherIdSchema = z.string().uuid();

function teacherId(request: { params: Record<string, string> }): string {
  const parsed = teacherIdSchema.safeParse(request.params.id);

  if (!parsed.success) {
    throw ApiError.notFound('Teacher not found.');
  }

  return parsed.data;
}

adminRouter.get('/teachers', async (request, response) => {
  const query = parseQuery(adminTeacherListQuerySchema, request);
  const data = await listAdminTeachers(query);

  response.status(200).json({ success: true, data });
});

adminRouter.post('/teachers/bulk', async (request, response) => {
  const input = parseBody(adminTeacherBulkRequestSchema, request);
  const data = await bulkAdminTeachers(response.locals.userId as string, input);

  response.status(200).json({ success: true, data });
});

adminRouter.get('/teachers/:id', async (request, response) => {
  const data = await getAdminTeacher(teacherId(request));

  response.status(200).json({ success: true, data });
});

adminRouter.post('/teachers/:id/documents/:documentId/preview-url', async (request, response) => {
  const documentId = z.string().uuid().safeParse(request.params.documentId);

  if (!documentId.success) {
    throw ApiError.notFound('Document not found.');
  }

  const data = await previewAdminTeacherDocument(teacherId(request), documentId.data);

  response.status(200).json({ success: true, data });
});

adminRouter.post('/teachers/:id/approve', async (request, response) => {
  const data = await approveAdminTeacher(teacherId(request), response.locals.userId as string);

  response.status(200).json({ success: true, data });
});

adminRouter.post('/teachers/:id/reject', async (request, response) => {
  const input = parseBody(adminTeacherRejectRequestSchema, request);
  const data = await rejectAdminTeacher(
    teacherId(request),
    response.locals.userId as string,
    input.reason,
  );

  response.status(200).json({ success: true, data });
});

adminRouter.post('/teachers/:id/strike', async (request, response) => {
  const input = parseBody(adminTeacherStrikeRequestSchema, request);
  const data = await strikeAdminTeacher(
    teacherId(request),
    response.locals.userId as string,
    input,
  );

  response.status(200).json({ success: true, data });
});

adminRouter.patch('/teachers/:id', async (request, response) => {
  const input = parseBody(adminTeacherCorrectionRequestSchema, request);
  const data = await correctAdminTeacher(
    teacherId(request),
    response.locals.userId as string,
    input,
  );

  response.status(200).json({ success: true, data });
});

adminRouter.get('/onboarding/funnel', async (request, response) => {
  const data = await getOnboardingFunnel(parseQuery(onboardingFunnelQuerySchema, request));

  response.status(200).json({ success: true, data });
});

const schoolIdSchema = z.uuid();

function schoolId(request: Request): string {
  const parsed = schoolIdSchema.safeParse(request.params.id);

  if (!parsed.success) {
    throw ApiError.notFound('School not found.');
  }

  return parsed.data;
}

adminRouter.get('/schools', async (request, response) => {
  const query = parseQuery(adminSchoolListQuerySchema, request);
  const data = await listAdminSchools(query);

  response.status(200).json({ success: true, data });
});

adminRouter.get('/schools/:id', async (request, response) => {
  const data = await getAdminSchool(schoolId(request));

  response.status(200).json({ success: true, data });
});

adminRouter.post('/schools/:id/verify', async (request, response) => {
  const input = parseBody(adminSchoolVerifyRequestSchema, request);
  const data = await verifyAdminSchool(schoolId(request), response.locals.userId as string, input);

  response.status(200).json({ success: true, data });
});

adminRouter.post('/schools/:id/block', async (request, response) => {
  const input = parseBody(adminSchoolBlockRequestSchema, request);
  const data = await blockAdminSchool(schoolId(request), input);

  response.status(200).json({ success: true, data });
});

adminRouter.post('/schools/:id/unblock', async (request, response) => {
  const data = await unblockAdminSchool(schoolId(request));

  response.status(200).json({ success: true, data });
});
