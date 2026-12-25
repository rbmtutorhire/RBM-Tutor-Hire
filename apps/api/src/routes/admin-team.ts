import {
  adminRoleCreateRequestSchema,
  adminRoleUpdateRequestSchema,
  adminTeamListQuerySchema,
  adminTeamMemberCreateRequestSchema,
  adminTeamMemberUpdateRequestSchema,
  adminTeamResetPasswordRequestSchema,
  adminTeamRevokeRequestSchema,
  type AdminAccess,
} from '@rbm/contracts';
import { Router } from 'express';
import { z } from 'zod';

import { ApiError } from '../lib/errors.js';
import { parseBody, parseQuery } from '../lib/validation.js';
import { requireAuth, requireCapability, requireAdmin } from '../middleware/auth.js';
import {
  archiveAdminRole,
  cancelAdminTeamInvite,
  createAdminRole,
  createAdminTeamMember,
  getAdminTeamMember,
  listAdminRoles,
  listAdminTeam,
  reactivateAdminTeamMember,
  resendAdminTeamInvite,
  resetAdminTeamPassword,
  restoreAdminRole,
  revokeAdminTeamMember,
  suspendAdminTeamMember,
  updateAdminRole,
  updateAdminTeamMember,
} from '../services/admin-rbac.js';

export const adminTeamRouter: ReturnType<typeof Router> = Router();

adminTeamRouter.use('/team', requireAuth, requireAdmin, requireCapability('team_access'));
adminTeamRouter.use('/roles', requireAuth, requireAdmin, requireCapability('team_access'));

function actor(response: { locals: Record<string, unknown> }): AdminAccess {
  return response.locals.adminAccess as AdminAccess;
}

function actorUserId(response: { locals: Record<string, unknown> }): string {
  return response.locals.userId as string;
}

function memberId(value: string | undefined): string {
  const parsed = z.uuid().safeParse(value);

  if (!parsed.success) {
    throw ApiError.notFound('Team member not found.');
  }

  return parsed.data;
}

function roleId(value: string | undefined): string {
  const parsed = z.uuid().safeParse(value);

  if (!parsed.success) {
    throw ApiError.notFound('Role not found.');
  }

  return parsed.data;
}

adminTeamRouter.get('/team/members', async (request, response) => {
  const query = parseQuery(adminTeamListQuerySchema, request);
  const data = await listAdminTeam(query);

  response.status(200).json({ success: true, data });
});

adminTeamRouter.post('/team/members', async (request, response) => {
  const input = parseBody(adminTeamMemberCreateRequestSchema, request);
  const data = await createAdminTeamMember(actor(response), actorUserId(response), input);

  response.status(201).json({ success: true, data });
});

adminTeamRouter.get('/team/members/:id', async (request, response) => {
  const data = await getAdminTeamMember(memberId(request.params.id));

  response.status(200).json({ success: true, data });
});

adminTeamRouter.patch('/team/members/:id', async (request, response) => {
  const input = parseBody(adminTeamMemberUpdateRequestSchema, request);
  const data = await updateAdminTeamMember(
    actor(response),
    actorUserId(response),
    memberId(request.params.id),
    input,
  );

  response.status(200).json({ success: true, data });
});

adminTeamRouter.post('/team/members/:id/suspend', async (request, response) => {
  const data = await suspendAdminTeamMember(
    actor(response),
    actorUserId(response),
    memberId(request.params.id),
  );

  response.status(200).json({ success: true, data });
});

adminTeamRouter.post('/team/members/:id/reactivate', async (request, response) => {
  const data = await reactivateAdminTeamMember(
    actor(response),
    actorUserId(response),
    memberId(request.params.id),
  );

  response.status(200).json({ success: true, data });
});

adminTeamRouter.post('/team/members/:id/revoke', async (request, response) => {
  const input = parseBody(adminTeamRevokeRequestSchema, request);
  const data = await revokeAdminTeamMember(
    actor(response),
    actorUserId(response),
    memberId(request.params.id),
    input,
  );

  response.status(200).json({ success: true, data });
});

adminTeamRouter.post('/team/members/:id/reset-password', async (request, response) => {
  const input = parseBody(adminTeamResetPasswordRequestSchema, request);
  const data = await resetAdminTeamPassword(
    actor(response),
    actorUserId(response),
    memberId(request.params.id),
    input.temporary_password,
  );

  response.status(200).json({ success: true, data });
});

adminTeamRouter.post('/team/members/:id/resend-invite', async (request, response) => {
  const data = await resendAdminTeamInvite(
    actor(response),
    actorUserId(response),
    memberId(request.params.id),
  );

  response.status(200).json({ success: true, data });
});

adminTeamRouter.delete('/team/members/:id/invite', async (request, response) => {
  await cancelAdminTeamInvite(actor(response), actorUserId(response), memberId(request.params.id));

  response.status(204).send();
});

adminTeamRouter.get('/roles', async (_request, response) => {
  const data = await listAdminRoles(actor(response));

  response.status(200).json({ success: true, data });
});

adminTeamRouter.post('/roles', async (request, response) => {
  const input = parseBody(adminRoleCreateRequestSchema, request);
  const data = await createAdminRole(actor(response), input);

  response.status(201).json({ success: true, data });
});

adminTeamRouter.patch('/roles/:id', async (request, response) => {
  const input = parseBody(adminRoleUpdateRequestSchema, request);
  const data = await updateAdminRole(actor(response), roleId(request.params.id), input);

  response.status(200).json({ success: true, data });
});

adminTeamRouter.post('/roles/:id/archive', async (request, response) => {
  const data = await archiveAdminRole(actor(response), roleId(request.params.id));

  response.status(200).json({ success: true, data });
});

adminTeamRouter.post('/roles/:id/restore', async (request, response) => {
  const data = await restoreAdminRole(actor(response), roleId(request.params.id));

  response.status(200).json({ success: true, data });
});
