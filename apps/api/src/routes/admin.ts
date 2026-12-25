import {
  adminPipelineResyncRequestSchema,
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
  type AdminAccess,
  type AdminInviteResponse,
} from '@rbm/contracts';
import { Router } from 'express';
import type { Request } from 'express';
import { z } from 'zod';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { markRequestAudited } from '../lib/request-context.js';
import { parseBody, parseQuery } from '../lib/validation.js';
import {
  requireAdmin,
  requireAuth,
  requireCapability,
  requirePagePermission,
} from '../middleware/auth.js';
import { setTeacherBan } from '../services/admin.js';
import { createAdminTeamMember } from '../services/admin-rbac.js';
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
import { recordAdminAudit } from '../services/audit.js';
import { getOnboardingFunnel } from '../services/onboarding.js';
import { resyncPipelineStatus, sendPipelineToSchool } from '../services/pipeline-actions.js';
import {
  blockAdminSchool,
  getAdminSchool,
  listAdminSchools,
  unblockAdminSchool,
  verifyAdminSchool,
} from '../services/school.js';

export const adminRouter: ReturnType<typeof Router> = Router();

adminRouter.use(requireAuth, requireAdmin);

function adminAccess(response: { locals: Record<string, unknown> }): AdminAccess {
  return response.locals.adminAccess as AdminAccess;
}

function pendingOnlyScope(response: { locals: Record<string, unknown> }): boolean {
  return !adminAccess(response).permissions.includes('teachers');
}

adminRouter.post('/invites', requireCapability('team_access'), async (request, response) => {
  const input = parseBody(adminInviteRequestSchema, request);
  const result = await createAdminTeamMember(
    adminAccess(response),
    response.locals.userId as string,
    { ...input, mode: 'invite' },
  );

  if ('temporary_password' in result) {
    throw new ApiError('INTERNAL_ERROR', 'Unexpected invite response.');
  }

  const data: AdminInviteResponse = {
    user_id: result.member.user_id,
    email: result.member.email,
    role: 'admin',
    account_status: 'inactive',
    full_name: result.member.full_name as string,
    mobile: result.member.mobile as string,
    admin_role_id: result.member.role.id,
    invite_expires_at: result.invite_expires_at,
  };

  response.status(201).json({ success: true, data });
});

const userIdSchema = z.string().uuid();

adminRouter.post('/users/:id/ban', requirePagePermission('teachers'), async (request, response) => {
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

function teacherId(request: Request): string {
  const parsed = teacherIdSchema.safeParse(request.params.id);

  if (!parsed.success) {
    throw ApiError.notFound('Teacher not found.');
  }

  return parsed.data;
}

adminRouter.get(
  '/teachers',
  requirePagePermission('teachers', 'teachers_pending'),
  async (request, response) => {
    const query = parseQuery(adminTeacherListQuerySchema, request);
    const data = await listAdminTeachers(query, { pendingOnly: pendingOnlyScope(response) });

    response.status(200).json({ success: true, data });
  },
);

adminRouter.post(
  '/teachers/bulk',
  requirePagePermission('teachers', 'teachers_pending'),
  async (request, response) => {
    const input = parseBody(adminTeacherBulkRequestSchema, request);
    const data = await bulkAdminTeachers(response.locals.userId as string, input, {
      pendingOnly: pendingOnlyScope(response),
    });

    response.status(200).json({ success: true, data });
  },
);

adminRouter.get(
  '/teachers/:id',
  requirePagePermission('teachers', 'teachers_pending'),
  async (request, response) => {
    const data = await getAdminTeacher(teacherId(request), {
      pendingOnly: pendingOnlyScope(response),
    });

    response.status(200).json({ success: true, data });
  },
);

adminRouter.post(
  '/teachers/:id/documents/:documentId/preview-url',
  requirePagePermission('teachers', 'teachers_pending'),
  async (request, response) => {
    const documentId = z.string().uuid().safeParse(request.params.documentId);

    if (!documentId.success) {
      throw ApiError.notFound('Document not found.');
    }

    const id = teacherId(request);
    const data = await previewAdminTeacherDocument(id, documentId.data, {
      pendingOnly: pendingOnlyScope(response),
    });

    await recordAdminAudit(getDb(), {
      action: 'teachers.document_previewed',
      category: 'teachers',
      entityType: 'teacher_document',
      entityId: documentId.data,
      summary: 'Viewed teacher document preview',
      after: { teacher_id: id },
    });
    markRequestAudited();

    response.status(200).json({ success: true, data });
  },
);

adminRouter.post(
  '/teachers/:id/approve',
  requirePagePermission('teachers', 'teachers_pending'),
  async (request, response) => {
    const data = await approveAdminTeacher(
      teacherId(request),
      response.locals.userId as string,
      { pendingOnly: pendingOnlyScope(response) },
    );

    response.status(200).json({ success: true, data });
  },
);

adminRouter.post(
  '/teachers/:id/reject',
  requirePagePermission('teachers', 'teachers_pending'),
  async (request, response) => {
    const input = parseBody(adminTeacherRejectRequestSchema, request);
    const data = await rejectAdminTeacher(
      teacherId(request),
      response.locals.userId as string,
      input.reason,
      { pendingOnly: pendingOnlyScope(response) },
    );

    response.status(200).json({ success: true, data });
  },
);

adminRouter.post(
  '/teachers/:id/strike',
  requirePagePermission('teachers'),
  async (request, response) => {
    const input = parseBody(adminTeacherStrikeRequestSchema, request);
    const data = await strikeAdminTeacher(
      teacherId(request),
      response.locals.userId as string,
      input,
    );

    response.status(200).json({ success: true, data });
  },
);

adminRouter.patch(
  '/teachers/:id',
  requirePagePermission('teachers'),
  async (request, response) => {
    const input = parseBody(adminTeacherCorrectionRequestSchema, request);
    const data = await correctAdminTeacher(
      teacherId(request),
      response.locals.userId as string,
      input,
    );

    response.status(200).json({ success: true, data });
  },
);

adminRouter.get(
  '/onboarding/funnel',
  requirePagePermission('onboarding_funnel'),
  async (request, response) => {
    const data = await getOnboardingFunnel(parseQuery(onboardingFunnelQuerySchema, request));

    response.status(200).json({ success: true, data });
  },
);

const schoolIdSchema = z.uuid();

function schoolId(request: Request): string {
  const parsed = schoolIdSchema.safeParse(request.params.id);

  if (!parsed.success) {
    throw ApiError.notFound('School not found.');
  }

  return parsed.data;
}

adminRouter.get('/schools', requirePagePermission('schools'), async (request, response) => {
  const query = parseQuery(adminSchoolListQuerySchema, request);
  const data = await listAdminSchools(query);

  response.status(200).json({ success: true, data });
});

adminRouter.get('/schools/:id', requirePagePermission('schools'), async (request, response) => {
  const data = await getAdminSchool(schoolId(request));

  response.status(200).json({ success: true, data });
});

adminRouter.post(
  '/schools/:id/verify',
  requirePagePermission('schools'),
  async (request, response) => {
    const input = parseBody(adminSchoolVerifyRequestSchema, request);
    const data = await verifyAdminSchool(schoolId(request), response.locals.userId as string, input);

    response.status(200).json({ success: true, data });
  },
);

adminRouter.post(
  '/schools/:id/block',
  requirePagePermission('schools'),
  async (request, response) => {
    const input = parseBody(adminSchoolBlockRequestSchema, request);
    const data = await blockAdminSchool(schoolId(request), input);

    response.status(200).json({ success: true, data });
  },
);

adminRouter.post(
  '/schools/:id/unblock',
  requirePagePermission('schools'),
  async (request, response) => {
    const data = await unblockAdminSchool(schoolId(request));

    response.status(200).json({ success: true, data });
  },
);

function pipelineId(request: Request): string {
  const parsed = z.uuid().safeParse(request.params.id);

  if (!parsed.success) {
    throw ApiError.notFound('Request not found.');
  }

  return parsed.data;
}

adminRouter.post(
  '/pipeline/:id/send_to_school',
  requirePagePermission('pipeline'),
  async (request, response) => {
    const data = await sendPipelineToSchool(pipelineId(request));

    response.status(200).json({ success: true, data });
  },
);

adminRouter.post(
  '/pipeline/:id/resync-status',
  requirePagePermission('pipeline'),
  async (request, response) => {
    const id = pipelineId(request);
    const input = parseBody(adminPipelineResyncRequestSchema, request);
    const result = await resyncPipelineStatus(response.locals.userId, id, input);

    request.log.info(
      {
        pipeline_id: id,
        admin_id: response.locals.userId,
        previous_status: result.previousStatus,
        status: input.status,
      },
      'Admin resynced pipeline status',
    );

    response.status(200).json({ success: true, data: result.card });
  },
);
