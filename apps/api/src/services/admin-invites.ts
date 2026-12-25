import type { AcceptInviteRequest, AdminInviteRequest } from '@rbm/contracts';

import type { Prisma } from '../generated/prisma/client.js';
import { adminInviteUrl, hashPassword, hashToken, newOpaqueToken } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { consumeRateLimit } from '../lib/rate-limit.js';
import { markRequestAudited } from '../lib/request-context.js';
import { recordAdminAudit } from './audit.js';

const adminInviteLifetimeMs = 7 * 24 * 60 * 60 * 1000;
const inviteAcceptWindowMs = 60 * 60 * 1000;

type InviteUser = {
  id: string;
  email: string;
  full_name: string | null;
  mobile: string | null;
  account_status: string | null;
  member_status: string | null;
  admin_role_id: string | null;
};

export type AdminInviteCreation = {
  user_id: string;
  email: string;
  full_name: string | null;
  mobile: string | null;
  admin_role_id: string;
  invite_expires_at: Date;
  invite_url: string;
};

export type CreateAdminInviteInput = Pick<
  AdminInviteRequest,
  'email' | 'full_name' | 'mobile' | 'admin_role_id'
> & {
  allowExistingInactiveAdmin?: boolean;
};

type UniqueConstraintError = { code: 'P2002' };

function isUniqueConstraintError(error: unknown): error is UniqueConstraintError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

async function limitInviteAcceptIp(context: { ip: string | null } | undefined): Promise<void> {
  await consumeRateLimit({
    scope: 'auth.invite-accept.ip',
    key: context?.ip ?? 'unknown',
    limit: 10,
    windowMs: inviteAcceptWindowMs,
  });
}

export async function issueAdminInviteEmail(
  tx: Prisma.TransactionClient,
  user: { id: string; email: string },
  now: Date = new Date(),
): Promise<{ token: string; expiresAt: Date; inviteUrl: string }> {
  await tx.auth_tokens.updateMany({
    where: { user_id: user.id, kind: 'admin_invite', used_at: null },
    data: { used_at: now },
  });

  await tx.notification_logs.updateMany({
    where: {
      user_id: user.id,
      channel: 'email',
      template_key: 'auth_admin_invite',
      status: 'pending',
    },
    data: { status: 'cancelled' },
  });

  const token = newOpaqueToken();
  const expiresAt = new Date(now.getTime() + adminInviteLifetimeMs);
  const inviteUrl = adminInviteUrl(token);
  const authToken = await tx.auth_tokens.create({
    data: {
      user_id: user.id,
      kind: 'admin_invite',
      token_hash: hashToken(token),
      expires_at: expiresAt,
    },
  });

  await tx.notification_logs.create({
    data: {
      user_id: user.id,
      channel: 'email',
      template_key: 'auth_admin_invite',
      to_address: user.email,
      payload: { invite_url: inviteUrl },
      status: 'pending',
      attempts: 0,
      entity_ref: `${user.id}:${authToken.id}`,
    },
  });

  return { token, expiresAt, inviteUrl };
}

async function requireInvitableRole(
  tx: Prisma.TransactionClient,
  roleId: string,
): Promise<{ id: string }> {
  const role = await tx.admin_roles.findUnique({
    where: { id: roleId },
    select: { id: true, is_archived: true },
  });

  if (role === null) {
    throw ApiError.validation([{ field: 'admin_role_id', issue: 'Choose an existing role.' }]);
  }

  if (role.is_archived) {
    throw new ApiError('ROLE_ARCHIVED', 'This role is archived. Choose another role.');
  }

  return role;
}

export async function createAdminInvite(
  input: CreateAdminInviteInput,
): Promise<AdminInviteCreation> {
  const db = getDb();
  const now = new Date();
  const existing = await db.users.findFirst({
    where: { email: input.email },
    select: {
      id: true,
      email: true,
      full_name: true,
      mobile: true,
      role: true,
      account_status: true,
      member_status: true,
      admin_role_id: true,
    },
  });

  if (existing !== null) {
    const canReissue =
      input.allowExistingInactiveAdmin === true &&
      existing.role === 'admin' &&
      existing.account_status === 'inactive' &&
      existing.member_status === 'invited';

    if (!canReissue) {
      throw new ApiError('ALREADY_EXISTS', 'An account with this email already exists.');
    }
  }

  const mobileOwner = await db.users.findFirst({
    where: {
      mobile: input.mobile,
      ...(existing === null ? {} : { NOT: { id: existing.id } }),
    },
    select: { id: true },
  });

  if (mobileOwner !== null) {
    throw new ApiError('ALREADY_EXISTS', 'An account with this mobile number already exists.');
  }

  try {
    return await db.$transaction(async (tx) => {
      const role = await requireInvitableRole(tx, input.admin_role_id);
      const user: InviteUser =
        existing === null
          ? await tx.users.create({
              data: {
                email: input.email,
                full_name: input.full_name,
                mobile: input.mobile,
                role: 'admin',
                admin_role_id: role.id,
                member_status: 'invited',
                account_status: 'inactive',
                password_hash: null,
                whatsapp_verified: false,
                must_change_password: false,
              },
              select: {
                id: true,
                email: true,
                full_name: true,
                mobile: true,
                account_status: true,
                member_status: true,
                admin_role_id: true,
              },
            })
          : await tx.users.update({
              where: { id: existing.id },
              data: {
                full_name: input.full_name,
                mobile: input.mobile,
                admin_role_id: role.id,
                member_status: 'invited',
                account_status: 'inactive',
                revoked_at: null,
                must_change_password: false,
              },
              select: {
                id: true,
                email: true,
                full_name: true,
                mobile: true,
                account_status: true,
                member_status: true,
                admin_role_id: true,
              },
            });

      const issued = await issueAdminInviteEmail(tx, user, now);

      return {
        user_id: user.id,
        email: user.email,
        full_name: user.full_name,
        mobile: user.mobile,
        admin_role_id: role.id,
        invite_expires_at: issued.expiresAt,
        invite_url: issued.inviteUrl,
      };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('ALREADY_EXISTS', 'An account with this email or mobile already exists.');
    }
    throw error;
  }
}

export async function bootstrapFirstAdmin(email: string): Promise<AdminInviteCreation> {
  const db = getDb();
  const activeAdmin = await db.users.findFirst({
    where: { role: 'admin', account_status: 'active' },
    select: { id: true },
  });

  if (activeAdmin !== null) {
    throw new ApiError('ALREADY_EXISTS', 'An active admin already exists.');
  }

  const ownerRole = await db.admin_roles.findUnique({
    where: { builtin_key: 'owner' },
    select: { id: true, is_archived: true },
  });

  if (ownerRole === null || ownerRole.is_archived) {
    throw new ApiError('INTERNAL_ERROR', 'The Owner role is not configured.');
  }

  const existing = await db.users.findFirst({
    where: { email },
    select: {
      id: true,
      email: true,
      role: true,
      account_status: true,
      member_status: true,
    },
  });

  if (
    existing !== null &&
    !(
      existing.role === 'admin' &&
      existing.account_status === 'inactive' &&
      existing.member_status === 'invited'
    )
  ) {
    throw new ApiError('ALREADY_EXISTS', 'An account with this email already exists.');
  }

  const now = new Date();

  try {
    return await db.$transaction(async (tx) => {
      const user =
        existing === null
          ? await tx.users.create({
              data: {
                email,
                role: 'admin',
                admin_role_id: ownerRole.id,
                member_status: 'invited',
                account_status: 'inactive',
                password_hash: null,
                whatsapp_verified: false,
              },
              select: {
                id: true,
                email: true,
                full_name: true,
                mobile: true,
              },
            })
          : await tx.users.update({
              where: { id: existing.id },
              data: {
                admin_role_id: ownerRole.id,
                member_status: 'invited',
                account_status: 'inactive',
                revoked_at: null,
                must_change_password: false,
              },
              select: {
                id: true,
                email: true,
                full_name: true,
                mobile: true,
              },
            });

      const issued = await issueAdminInviteEmail(tx, user, now);

      return {
        user_id: user.id,
        email: user.email,
        full_name: user.full_name,
        mobile: user.mobile,
        admin_role_id: ownerRole.id,
        invite_expires_at: issued.expiresAt,
        invite_url: issued.inviteUrl,
      };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('ALREADY_EXISTS', 'An account with this email already exists.');
    }
    throw error;
  }
}

export type AcceptAdminInviteResult = {
  user_id: string;
  email: string;
  role: 'admin';
  account_status: 'active';
};

export async function acceptAdminInvite(
  input: AcceptInviteRequest,
  context?: { ip: string | null; userAgent: string | null },
): Promise<AcceptAdminInviteResult> {
  await limitInviteAcceptIp(context);

  const db = getDb();
  const tokenHash = hashToken(input.token);
  const now = new Date();
  const existing = await db.auth_tokens.findUnique({
    where: { token_hash: tokenHash },
    include: { users: true },
  });

  if (
    existing === null ||
    existing.kind !== 'admin_invite' ||
    existing.used_at !== null ||
    existing.users.role !== 'admin' ||
    existing.users.account_status !== 'inactive' ||
    existing.users.member_status !== 'invited' ||
    existing.users.admin_role_id === null
  ) {
    throw new ApiError('AUTH_TOKEN_INVALID', 'This invite link is not valid.');
  }

  if (existing.expires_at.getTime() <= now.getTime()) {
    throw new ApiError('AUTH_TOKEN_EXPIRED', 'This invite link has expired.');
  }

  const fullName = input.full_name ?? existing.users.full_name;
  const mobile = input.mobile ?? existing.users.mobile;
  const missingFields: { field: string; issue: string }[] = [];

  if (fullName === null || fullName.trim().length === 0) {
    missingFields.push({ field: 'full_name', issue: 'is required to accept this invite' });
  }

  if (mobile === null) {
    missingFields.push({ field: 'mobile', issue: 'is required to accept this invite' });
  }

  if (missingFields.length > 0) {
    throw ApiError.validation(missingFields);
  }

  const passwordHash = await hashPassword(input.password);

  try {
    const accepted = await db.$transaction(async (tx) => {
      const authToken = await tx.auth_tokens.findUnique({
        where: { token_hash: tokenHash },
        include: { users: true },
      });

      if (
        authToken === null ||
        authToken.kind !== 'admin_invite' ||
        authToken.used_at !== null ||
        authToken.users.role !== 'admin' ||
        authToken.users.account_status !== 'inactive' ||
        authToken.users.member_status !== 'invited' ||
        authToken.users.admin_role_id === null
      ) {
        throw new ApiError('AUTH_TOKEN_INVALID', 'This invite link is not valid.');
      }

      if (authToken.expires_at.getTime() <= now.getTime()) {
        throw new ApiError('AUTH_TOKEN_EXPIRED', 'This invite link has expired.');
      }

      const role = await tx.admin_roles.findUnique({
        where: { id: authToken.users.admin_role_id },
        select: { id: true, is_archived: true },
      });

      if (role === null || role.is_archived) {
        throw new ApiError('ROLE_ARCHIVED', 'This role is archived. Contact an administrator.');
      }

      const mobileOwner = await tx.users.findFirst({
        where: { mobile: mobile as string, NOT: { id: authToken.user_id } },
        select: { id: true },
      });

      if (mobileOwner !== null) {
        throw ApiError.validation([{ field: 'mobile', issue: 'is already in use' }]);
      }

      const consumed = await tx.auth_tokens.updateMany({
        where: { id: authToken.id, used_at: null },
        data: { used_at: now },
      });

      if (consumed.count !== 1) {
        throw new ApiError('AUTH_TOKEN_INVALID', 'This invite link is not valid.');
      }

      await tx.users.update({
        where: { id: authToken.user_id },
        data: {
          password_hash: passwordHash,
          password_changed_at: now,
          email_verified_at: now,
          account_status: 'active',
          member_status: 'active',
          revoked_at: null,
          full_name: fullName as string,
          mobile: mobile as string,
          must_change_password: false,
          access_version: { increment: 1 },
        },
      });

      await tx.notification_logs.updateMany({
        where: {
          entity_ref: `${authToken.user_id}:${authToken.id}`,
          status: 'pending',
        },
        data: { status: 'cancelled' },
      });

      return {
        user_id: authToken.user_id,
        email: authToken.users.email,
        full_name: fullName as string,
      };
    });

    await recordAdminAudit(db, {
      action: 'team.invite_accepted',
      category: 'team',
      entityType: 'admin_user',
      entityId: accepted.user_id,
      summary: 'Admin invitation accepted',
      actor: {
        userId: accepted.user_id,
        email: accepted.email,
        full_name: accepted.full_name,
      },
    });
    markRequestAudited();

    return {
      user_id: accepted.user_id,
      email: accepted.email,
      role: 'admin',
      account_status: 'active',
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('ALREADY_EXISTS', 'An account with this mobile number already exists.');
    }
    throw error;
  }
}


