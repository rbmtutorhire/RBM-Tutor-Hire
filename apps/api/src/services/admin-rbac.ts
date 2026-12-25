import {
  ADMIN_FIXED_CAPABILITIES,
  ADMIN_PAGE_PERMISSIONS,
  type AdminAccess,
  type AdminPagePermission,
  type AdminRole,
  type AdminRoleCreateRequest,
  type AdminRoleListResponse,
  type AdminRoleUpdateRequest,
  type AdminTeamInviteResponse,
  type AdminTeamListQuery,
  type AdminTeamListResponse,
  type AdminTeamMember,
  type AdminTeamMemberCreateRequest,
  type AdminTeamMemberCreateResponse,
  type AdminTeamMemberUpdateRequest,
  type AdminTeamResetPasswordResponse,
  type AdminTeamResendInviteResponse,
  type AdminTeamRevokeRequest,
} from '@rbm/contracts';

import type { Prisma } from '../generated/prisma/client.js';
import { hashPassword } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { markRequestAudited } from '../lib/request-context.js';
import { effectiveRolePermissions, roleCapabilities } from './admin-access.js';
import { createAdminInvite, issueAdminInviteEmail } from './admin-invites.js';
import { recordAdminAudit } from './audit.js';

type TeamMemberRow = {
  id: string;
  email: string;
  full_name: string | null;
  mobile: string | null;
  whatsapp_verified: boolean | null;
  account_status: string | null;
  member_status: string | null;
  admin_role_id: string | null;
  must_change_password: boolean;
  created_at: Date | null;
  last_login_at: Date | null;
  admin_role: {
    id: string;
    name: string;
    builtin_key: string | null;
  } | null;
};

const teamMemberInclude = {
  admin_role: {
    select: {
      id: true,
      name: true,
      builtin_key: true,
    },
  },
} satisfies Prisma.usersInclude;

const roleInclude = {
  permissions: { select: { permission: true } },
} satisfies Prisma.admin_rolesInclude;

type UniqueConstraintError = { code: 'P2002' };

function isUniqueConstraintError(error: unknown): error is UniqueConstraintError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function normalizeMemberStatus(value: string | null): AdminTeamMember['member_status'] {
  if (value === 'invited' || value === 'active' || value === 'suspended' || value === 'revoked') {
    return value;
  }

  return 'revoked';
}

function serializeMember(
  row: TeamMemberRow,
  inviteExpiresAt: Date | null = null,
): AdminTeamMember {
  if (row.admin_role === null || row.admin_role_id === null) {
    throw new ApiError('INTERNAL_ERROR', 'Admin member role is missing.');
  }

  return {
    user_id: row.id,
    email: row.email,
    full_name: row.full_name,
    mobile: row.mobile,
    whatsapp_verified: row.whatsapp_verified ?? false,
    member_status: normalizeMemberStatus(row.member_status),
    profile_complete:
      row.full_name !== null &&
      row.full_name.trim().length > 0 &&
      row.mobile !== null &&
      row.mobile.length > 0,
    must_change_password: row.must_change_password,
    role: {
      id: row.admin_role.id,
      name: row.admin_role.name,
      builtin_key:
        row.admin_role.builtin_key === 'owner' || row.admin_role.builtin_key === 'admin'
          ? row.admin_role.builtin_key
          : null,
    },
    invite_expires_at: inviteExpiresAt === null ? null : inviteExpiresAt.toISOString(),
    last_login_at: row.last_login_at === null ? null : row.last_login_at.toISOString(),
    created_at: (row.created_at ?? new Date()).toISOString(),
  };
}

function serializeRole(
  role: {
    id: string;
    name: string;
    description: string | null;
    builtin_key: string | null;
    is_archived: boolean;
    permissions: { permission: string }[];
  },
  memberCount: number,
  actor: AdminAccess,
): AdminRole {
  const builtinKey =
    role.builtin_key === 'owner' || role.builtin_key === 'admin' ? role.builtin_key : null;

  const isOwnerRole = builtinKey === 'owner';
  const isBuiltinAdmin = builtinKey === 'admin';
  const canEdit = !role.is_archived && !isOwnerRole && (!isBuiltinAdmin || actor.is_owner);
  const canArchive = !role.is_archived && builtinKey === null;

  return {
    id: role.id,
    name: role.name,
    description: role.description,
    builtin_key: builtinKey,
    is_archived: role.is_archived,
    permissions: effectiveRolePermissions(role),
    capabilities: roleCapabilities(builtinKey),
    member_count: memberCount,
    can_edit: canEdit,
    can_archive: canArchive,
  };
}

async function roleMemberCounts(
  tx: Prisma.TransactionClient | ReturnType<typeof getDb>,
): Promise<Map<string, number>> {
  const counts = await tx.users.groupBy({
    by: ['admin_role_id'],
    where: { role: 'admin', admin_role_id: { not: null } },
    _count: { _all: true },
  });

  return new Map(
    counts.map((entry) => [entry.admin_role_id as string, entry._count._all] as const),
  );
}

export async function listAdminRoles(actor: AdminAccess): Promise<AdminRoleListResponse> {
  const db = getDb();
  const [roles, counts] = await Promise.all([
    db.admin_roles.findMany({ include: roleInclude }),
    roleMemberCounts(db),
  ]);

  const priority = (builtinKey: string | null): number =>
    builtinKey === 'owner' ? 0 : builtinKey === 'admin' ? 1 : builtinKey === null ? 2 : 3;

  const items = roles
    .map((role) => serializeRole(role, counts.get(role.id) ?? 0, actor))
    .sort((left, right) => {
      if (left.is_archived !== right.is_archived) {
        return left.is_archived ? 1 : -1;
      }
      const byPriority =
        priority(left.builtin_key) - priority(right.builtin_key);
      return byPriority !== 0 ? byPriority : left.name.localeCompare(right.name);
    });

  return {
    items,
    permission_catalog: {
      pages: ADMIN_PAGE_PERMISSIONS.map((permission) => ({ ...permission })),
      fixed_capabilities: ADMIN_FIXED_CAPABILITIES.map((capability) => ({ ...capability })),
    },
  };
}

async function roleRow(db: Prisma.TransactionClient | ReturnType<typeof getDb>, id: string) {
  const role = await db.admin_roles.findUnique({ where: { id }, include: roleInclude });

  if (role === null) {
    throw ApiError.notFound('Role not found.');
  }

  return role;
}

function assertRoleNameAvailable(
  existing: { id: string; name: string; builtin_key?: string | null } | null,
): void {
  if (existing !== null) {
    throw new ApiError('ROLE_NAME_EXISTS', 'A role with this name already exists.');
  }
}

export async function createAdminRole(
  actor: AdminAccess,
  input: AdminRoleCreateRequest,
): Promise<AdminRole> {
  const db = getDb();
  const duplicate = await db.admin_roles.findFirst({
    where: { name: { equals: input.name, mode: 'insensitive' } },
    select: { id: true, name: true },
  });
  assertRoleNameAvailable(duplicate);

  try {
    const created = await db.$transaction(async (tx) => {
      const role = await tx.admin_roles.create({
        data: {
          name: input.name,
          description: input.description ?? null,
          permissions: {
            createMany: {
              data: input.permissions.map((permission) => ({ permission })),
            },
          },
        },
        include: roleInclude,
      });

      await recordAdminAudit(tx, {
        action: 'roles.created',
        category: 'roles',
        entityType: 'admin_role',
        entityId: role.id,
        summary: `Created role "${role.name}"`,
        after: {
          name: role.name,
          description: role.description,
          permissions: input.permissions,
        },
      });

      return role;
    });

    markRequestAudited();
    return serializeRole(created, 0, actor);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('ROLE_NAME_EXISTS', 'A role with this name already exists.');
    }
    throw error;
  }
}

export async function updateAdminRole(
  actor: AdminAccess,
  roleId: string,
  input: AdminRoleUpdateRequest,
): Promise<AdminRole> {
  const db = getDb();

  const updated = await db.$transaction(async (tx) => {
    const role = await roleRow(tx, roleId);

    if (role.builtin_key === 'owner') {
      throw ApiError.forbidden('The Owner role cannot be edited.');
    }

    if (role.builtin_key === 'admin') {
      if (!actor.is_owner) {
        throw ApiError.forbidden('Only an Owner can edit the built-in Admin role.');
      }

      if (input.name !== undefined || input.description !== undefined) {
        throw ApiError.forbidden('Only permissions can be changed for the built-in Admin role.');
      }
    }

    if (role.is_archived) {
      throw new ApiError('ROLE_ARCHIVED', 'Restore this role before editing it.');
    }

    if (input.name !== undefined) {
      const duplicate = await tx.admin_roles.findFirst({
        where: {
          id: { not: role.id },
          name: { equals: input.name, mode: 'insensitive' },
        },
        select: { id: true, name: true },
      });
      assertRoleNameAvailable(duplicate);
    }

    const before = {
      name: role.name,
      description: role.description,
      permissions: effectiveRolePermissions(role),
    };

    await tx.admin_roles.update({
      where: { id: role.id },
      data: {
        ...(input.name === undefined ? {} : { name: input.name }),
        ...(input.description === undefined ? {} : { description: input.description }),
        updated_at: new Date(),
      },
    });

    const permissionsChanged = input.permissions !== undefined;

    if (permissionsChanged) {
      await tx.admin_role_permissions.deleteMany({ where: { role_id: role.id } });
      await tx.admin_role_permissions.createMany({
        data: (input.permissions ?? []).map((permission) => ({
          role_id: role.id,
          permission,
        })),
      });
    }

    if (permissionsChanged) {
      const memberIds = (
        await tx.users.findMany({
          where: { role: 'admin', admin_role_id: role.id },
          select: { id: true },
        })
      ).map((member) => member.id);

      if (memberIds.length > 0) {
        await tx.users.updateMany({
          where: { id: { in: memberIds } },
          data: { access_version: { increment: 1 } },
        });
        await tx.auth_sessions.updateMany({
          where: { user_id: { in: memberIds }, revoked_at: null },
          data: { revoked_at: new Date() },
        });
      }
    }

    const after = {
      name: input.name ?? before.name,
      description: input.description === undefined ? before.description : input.description,
      permissions:
        input.permissions === undefined
          ? before.permissions
          : effectiveRolePermissions({
              builtin_key: role.builtin_key,
              permissions: input.permissions.map((permission) => ({ permission })),
            }),
    };

    await recordAdminAudit(tx, {
      action: permissionsChanged ? 'roles.permissions_updated' : 'roles.updated',
      category: 'roles',
      entityType: 'admin_role',
      entityId: role.id,
      summary: permissionsChanged
        ? `Updated permissions for role "${after.name}"`
        : `Updated role "${after.name}"`,
      before,
      after: { ...after, sessions_revoked: permissionsChanged },
    });

    return roleRow(tx, role.id);
  });

  markRequestAudited();
  const counts = await roleMemberCounts(db);
  return serializeRole(updated, counts.get(updated.id) ?? 0, actor);
}

export async function archiveAdminRole(actor: AdminAccess, roleId: string): Promise<AdminRole> {
  const db = getDb();

  const result = await db.$transaction(async (tx) => {
    const role = await roleRow(tx, roleId);

    if (role.builtin_key !== null) {
      throw ApiError.forbidden('Built-in roles cannot be archived.');
    }

    if (role.is_archived) {
      return { role, audited: false };
    }

    const members = await tx.users.count({ where: { admin_role_id: role.id } });

    if (members > 0) {
      throw new ApiError(
        'ROLE_IN_USE',
        'Reassign all members using this role before archiving it.',
      );
    }

    const archived = await tx.admin_roles.update({
      where: { id: role.id },
      data: { is_archived: true, updated_at: new Date() },
      include: roleInclude,
    });

    await recordAdminAudit(tx, {
      action: 'roles.archived',
      category: 'roles',
      entityType: 'admin_role',
      entityId: role.id,
      summary: `Archived role "${role.name}"`,
      before: { name: role.name, is_archived: false },
      after: { name: role.name, is_archived: true },
    });

    return { role: archived, audited: true };
  });

  if (result.audited) {
    markRequestAudited();
  }
  return serializeRole(result.role, 0, actor);
}

export async function restoreAdminRole(actor: AdminAccess, roleId: string): Promise<AdminRole> {
  const db = getDb();

  const result = await db.$transaction(async (tx) => {
    const role = await roleRow(tx, roleId);

    if (!role.is_archived) {
      return { role, audited: false };
    }

    const restored = await tx.admin_roles.update({
      where: { id: role.id },
      data: { is_archived: false, updated_at: new Date() },
      include: roleInclude,
    });

    await recordAdminAudit(tx, {
      action: 'roles.restored',
      category: 'roles',
      entityType: 'admin_role',
      entityId: role.id,
      summary: `Restored role "${role.name}"`,
      before: { name: role.name, is_archived: true },
      after: { name: role.name, is_archived: false },
    });

    return { role: restored, audited: true };
  });

  if (result.audited) {
    markRequestAudited();
  }
  return serializeRole(result.role, 0, actor);
}

function memberRoleIsOwner(member: { admin_role: { builtin_key: string | null } | null }): boolean {
  return member.admin_role?.builtin_key === 'owner';
}

function assertActorCanManageTarget(
  actor: AdminAccess,
  target: { id: string; admin_role: { builtin_key: string | null } | null },
): void {
  if (!actor.is_owner && memberRoleIsOwner(target)) {
    throw ApiError.forbidden('Only an Owner can manage another Owner.');
  }
}

function assertNotSelf(
  actorUserId: string,
  targetUserId: string,
  summary = 'You cannot perform this action on your own account.',
): void {
  if (actorUserId === targetUserId) {
    throw new ApiError('SELF_ACTION_NOT_ALLOWED', summary);
  }
}

async function ensureAnotherActiveOwner(
  tx: Prisma.TransactionClient,
  targetUserId: string,
): Promise<void> {
  const otherOwners = await tx.users.count({
    where: {
      id: { not: targetUserId },
      role: 'admin',
      member_status: 'active',
      account_status: 'active',
      admin_role: { builtin_key: 'owner', is_archived: false },
    },
  });

  if (otherOwners === 0) {
    throw new ApiError('LAST_OWNER_REQUIRED', 'At least one active Owner must remain.');
  }
}

async function targetMember(
  tx: Prisma.TransactionClient | ReturnType<typeof getDb>,
  memberId: string,
) {
  const target = await tx.users.findFirst({
    where: { id: memberId, role: 'admin', admin_role_id: { not: null } },
    include: teamMemberInclude,
  });

  if (target === null) {
    throw ApiError.notFound('Team member not found.');
  }

  return target;
}

function assertAssignableRole(
  actor: AdminAccess,
  role: { id: string; name: string; builtin_key: string | null; is_archived: boolean },
): void {
  if (role.is_archived) {
    throw new ApiError('ROLE_ARCHIVED', 'This role is archived. Choose another role.');
  }

  if (role.builtin_key === 'owner' && !actor.is_owner) {
    throw ApiError.forbidden('Only an Owner can assign the Owner role.');
  }
}

async function activeInviteExpiryMap(
  tx: Prisma.TransactionClient | ReturnType<typeof getDb>,
  userIds: string[],
): Promise<Map<string, Date>> {
  if (userIds.length === 0) {
    return new Map();
  }

  const tokens = await tx.auth_tokens.findMany({
    where: {
      user_id: { in: userIds },
      kind: 'admin_invite',
      used_at: null,
    },
    orderBy: { expires_at: 'desc' },
    select: { user_id: true, expires_at: true },
  });
  const map = new Map<string, Date>();

  for (const token of tokens) {
    if (!map.has(token.user_id)) {
      map.set(token.user_id, token.expires_at);
    }
  }

  return map;
}

export async function listAdminTeam(
  query: AdminTeamListQuery,
): Promise<AdminTeamListResponse> {
  const db = getDb();
  const where: Prisma.usersWhereInput = {
    role: 'admin',
    admin_role_id: { not: null },
  };

  if (query.status !== undefined) {
    where.member_status = query.status;
  }

  if (query.role_id !== undefined) {
    where.admin_role_id = query.role_id;
  }

  if (query.q !== undefined) {
    where.OR = [
      { email: { contains: query.q, mode: 'insensitive' } },
      { full_name: { contains: query.q, mode: 'insensitive' } },
      { mobile: { contains: query.q, mode: 'insensitive' } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [rows, total] = await db.$transaction([
    db.users.findMany({
      where,
      include: teamMemberInclude,
      orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
      skip,
      take: query.limit,
    }),
    db.users.count({ where }),
  ]);

  const expiryMap = await activeInviteExpiryMap(
    db,
    rows.filter((row) => row.member_status === 'invited').map((row) => row.id),
  );

  return {
    items: rows.map((row) => serializeMember(row, expiryMap.get(row.id) ?? null)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

export async function getAdminTeamMember(memberId: string): Promise<AdminTeamMember> {
  const db = getDb();
  const member = await targetMember(db, memberId);
  const expiryMap = await activeInviteExpiryMap(
    db,
    member.member_status === 'invited' ? [member.id] : [],
  );
  return serializeMember(member, expiryMap.get(member.id) ?? null);
}

export async function createAdminTeamMember(
  actor: AdminAccess,
  actorUserId: string,
  input: AdminTeamMemberCreateRequest,
): Promise<AdminTeamMemberCreateResponse> {
  const db = getDb();
  const role = await db.admin_roles.findUnique({
    where: { id: input.admin_role_id },
    select: { id: true, name: true, builtin_key: true, is_archived: true },
  });

  if (role === null) {
    throw ApiError.validation([{ field: 'admin_role_id', issue: 'Choose an existing role.' }]);
  }

  assertAssignableRole(actor, role);

  if (input.mode === 'direct' && input.temporary_password === undefined) {
    throw ApiError.validation([
      { field: 'temporary_password', issue: 'is required for direct account creation' },
    ]);
  }

  if (input.mode === 'invite' && input.temporary_password !== undefined) {
    throw ApiError.validation([
      { field: 'temporary_password', issue: 'is only allowed when mode is direct' },
    ]);
  }

  if (input.mode === 'invite') {
    const created = await createAdminInvite({
      email: input.email,
      full_name: input.full_name,
      mobile: input.mobile,
      admin_role_id: role.id,
    });
    const member = await getAdminTeamMember(created.user_id);

    await recordAdminAudit(db, {
      action: 'team.member_invited',
      category: 'team',
      entityType: 'admin_user',
      entityId: created.user_id,
      summary: `Invited ${created.email} as ${role.name}`,
      after: {
        email: created.email,
        full_name: created.full_name,
        mobile: created.mobile,
        role: role.name,
      },
    });
    markRequestAudited();

    const response: AdminTeamInviteResponse = {
      member,
      invite_expires_at: created.invite_expires_at.toISOString(),
    };
    return response;
  }

  const passwordHash = await hashPassword(input.temporary_password as string);
  const now = new Date();

  try {
    const created = await db.$transaction(async (tx) => {
      const user = await tx.users.create({
        data: {
          email: input.email,
          full_name: input.full_name,
          mobile: input.mobile,
          role: 'admin',
          admin_role_id: role.id,
          member_status: 'active',
          account_status: 'active',
          email_verified_at: now,
          password_hash: passwordHash,
          password_changed_at: now,
          must_change_password: true,
          whatsapp_verified: false,
        },
        include: teamMemberInclude,
      });

      await recordAdminAudit(tx, {
        action: 'team.member_created_direct',
        category: 'team',
        entityType: 'admin_user',
        entityId: user.id,
        summary: `Created admin account for ${user.email} as ${role.name}`,
        after: {
          email: user.email,
          full_name: user.full_name,
          mobile: user.mobile,
          role: role.name,
          password_change_required: true,
        },
      });

      return user;
    });

    markRequestAudited();
    void actorUserId;
    return {
      member: serializeMember(created, null),
      temporary_password: input.temporary_password as string,
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('ALREADY_EXISTS', 'An account with this email or mobile already exists.');
    }
    throw error;
  }
}

export async function updateAdminTeamMember(
  actor: AdminAccess,
  actorUserId: string,
  memberId: string,
  input: AdminTeamMemberUpdateRequest,
): Promise<AdminTeamMember> {
  const db = getDb();

  try {
    const updated = await db.$transaction(async (tx) => {
      const target = await targetMember(tx, memberId);
      assertActorCanManageTarget(actor, target);

      let nextRole:
        | { id: string; name: string; builtin_key: string | null; is_archived: boolean }
        | null = null;
      let roleChanged = false;

      if (input.admin_role_id !== undefined) {
        assertNotSelf(actorUserId, target.id, 'You cannot change your own role.');
        nextRole = await tx.admin_roles.findUnique({
          where: { id: input.admin_role_id },
          select: { id: true, name: true, builtin_key: true, is_archived: true },
        });

        if (nextRole === null) {
          throw ApiError.validation([
            { field: 'admin_role_id', issue: 'Choose an existing role.' },
          ]);
        }

        assertAssignableRole(actor, nextRole);
        roleChanged = nextRole.id !== target.admin_role_id;

        if (
          roleChanged &&
          memberRoleIsOwner(target) &&
          target.member_status === 'active' &&
          target.account_status === 'active'
        ) {
          await ensureAnotherActiveOwner(tx, target.id);
        }

        if (!roleChanged) {
          nextRole = null;
        }
      }

      const before = {
        full_name: target.full_name,
        mobile: target.mobile,
        role: target.admin_role?.name ?? null,
      };

      const changed = await tx.users.update({
        where: { id: target.id },
        data: {
          ...(input.full_name === undefined ? {} : { full_name: input.full_name }),
          ...(input.mobile === undefined ? {} : { mobile: input.mobile }),
          ...(nextRole === null
            ? {}
            : {
                admin_role_id: nextRole.id,
                access_version: { increment: 1 },
              }),
          ...(nextRole === null ? {} : { updated_at: new Date() }),
        },
        include: teamMemberInclude,
      });

      if (nextRole !== null) {
        await tx.auth_sessions.updateMany({
          where: { user_id: target.id, revoked_at: null },
          data: { revoked_at: new Date() },
        });
      }

      await recordAdminAudit(tx, {
        action: roleChanged ? 'team.member_role_updated' : 'team.member_updated',
        category: 'team',
        entityType: 'admin_user',
        entityId: target.id,
        summary: roleChanged
          ? `Changed ${target.email} role from ${before.role ?? 'none'} to ${nextRole?.name ?? 'none'}`
          : `Updated team member ${target.email}`,
        before,
        after: {
          full_name: changed.full_name,
          mobile: changed.mobile,
          role: changed.admin_role?.name ?? null,
          sessions_revoked: roleChanged,
        },
      });

      return changed;
    });

    markRequestAudited();
    return serializeMember(updated, null);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new ApiError('ALREADY_EXISTS', 'This mobile number is already in use.');
    }
    throw error;
  }
}

export async function suspendAdminTeamMember(
  actor: AdminAccess,
  actorUserId: string,
  memberId: string,
): Promise<AdminTeamMember> {
  const db = getDb();

  const updated = await db.$transaction(async (tx) => {
    const target = await targetMember(tx, memberId);
    assertActorCanManageTarget(actor, target);
    assertNotSelf(actorUserId, target.id, 'You cannot suspend your own account.');

    if (target.member_status !== 'active') {
      throw new ApiError('INVALID_MEMBER_TRANSITION', 'Only active members can be suspended.');
    }

    if (memberRoleIsOwner(target)) {
      await ensureAnotherActiveOwner(tx, target.id);
    }

    const now = new Date();
    const changed = await tx.users.update({
      where: { id: target.id },
      data: {
        member_status: 'suspended',
        account_status: 'suspended',
        access_version: { increment: 1 },
      },
      include: teamMemberInclude,
    });

    await tx.auth_sessions.updateMany({
      where: { user_id: target.id, revoked_at: null },
      data: { revoked_at: now },
    });

    await recordAdminAudit(tx, {
      action: 'team.member_suspended',
      category: 'team',
      entityType: 'admin_user',
      entityId: target.id,
      summary: `Suspended ${target.email}`,
      before: { member_status: target.member_status, role: target.admin_role?.name ?? null },
      after: { member_status: 'suspended', sessions_revoked: true },
    });

    return changed;
  });

  markRequestAudited();
  return serializeMember(updated, null);
}

export async function reactivateAdminTeamMember(
  actor: AdminAccess,
  actorUserId: string,
  memberId: string,
): Promise<AdminTeamMember> {
  const db = getDb();

  const updated = await db.$transaction(async (tx) => {
    const target = await targetMember(tx, memberId);
    assertActorCanManageTarget(actor, target);
    assertNotSelf(actorUserId, target.id, 'You cannot reactivate your own account.');

    if (target.member_status !== 'suspended' && target.member_status !== 'revoked') {
      throw new ApiError(
        'INVALID_MEMBER_TRANSITION',
        'Only suspended or revoked members can be reactivated.',
      );
    }

    if (target.member_status === 'revoked') {
      if (target.admin_role === null || target.admin_role_id === null) {
        throw ApiError.forbidden('Assign a role before reactivating this member.');
      }
      const role = await tx.admin_roles.findUnique({
        where: { id: target.admin_role_id },
        select: { is_archived: true },
      });
      if (role === null || role.is_archived) {
        throw new ApiError(
          'ROLE_ARCHIVED',
          'Assign a new role before reactivating this member.',
        );
      }
    }

    const now = new Date();
    const changed = await tx.users.update({
      where: { id: target.id },
      data: {
        member_status: 'active',
        account_status: 'active',
        email_verified_at: target.email_verified_at ?? now,
        revoked_at: null,
        access_version: { increment: 1 },
        must_change_password: target.member_status === 'revoked' ? true : target.must_change_password,
      },
      include: teamMemberInclude,
    });

    await tx.auth_sessions.updateMany({
      where: { user_id: target.id, revoked_at: null },
      data: { revoked_at: now },
    });

    await recordAdminAudit(tx, {
      action: 'team.member_reactivated',
      category: 'team',
      entityType: 'admin_user',
      entityId: target.id,
      summary: `Reactivated ${target.email}`,
      before: { member_status: target.member_status },
      after: {
        member_status: 'active',
        password_change_required: target.member_status === 'revoked',
      },
    });

    return changed;
  });

  markRequestAudited();
  return serializeMember(updated, null);
}

export async function revokeAdminTeamMember(
  actor: AdminAccess,
  actorUserId: string,
  memberId: string,
  input: AdminTeamRevokeRequest,
): Promise<AdminTeamMember> {
  const db = getDb();

  const updated = await db.$transaction(async (tx) => {
    const target = await targetMember(tx, memberId);
    assertActorCanManageTarget(actor, target);
    assertNotSelf(actorUserId, target.id, 'You cannot revoke your own access.');

    if (target.member_status !== 'active' && target.member_status !== 'suspended') {
      throw new ApiError(
        'INVALID_MEMBER_TRANSITION',
        'Only active or suspended members can have access revoked.',
      );
    }

    const role = await tx.admin_roles.findUnique({
      where: { id: input.admin_role_id },
      select: { id: true, name: true, builtin_key: true, is_archived: true },
    });

    if (role === null) {
      throw ApiError.validation([{ field: 'admin_role_id', issue: 'Choose an existing role.' }]);
    }
    assertAssignableRole(actor, role);

    if (memberRoleIsOwner(target) && target.member_status === 'active') {
      await ensureAnotherActiveOwner(tx, target.id);
    }

    const passwordHash = await hashPassword(input.temporary_password);
    const now = new Date();
    const changed = await tx.users.update({
      where: { id: target.id },
      data: {
        member_status: 'revoked',
        account_status: 'suspended',
        revoked_at: now,
        admin_role_id: role.id,
        password_hash: passwordHash,
        password_changed_at: now,
        must_change_password: true,
        access_version: { increment: 1 },
      },
      include: teamMemberInclude,
    });

    await tx.auth_sessions.updateMany({
      where: { user_id: target.id, revoked_at: null },
      data: { revoked_at: now },
    });

    await recordAdminAudit(tx, {
      action: 'team.member_revoked',
      category: 'team',
      entityType: 'admin_user',
      entityId: target.id,
      summary: `Revoked access for ${target.email}`,
      before: { member_status: target.member_status, role: target.admin_role?.name ?? null },
      after: {
        member_status: 'revoked',
        role: role.name,
        sessions_revoked: true,
        password_change_required_on_reactivation: true,
      },
    });

    return changed;
  });

  markRequestAudited();
  return serializeMember(updated, null);
}

export async function resetAdminTeamPassword(
  actor: AdminAccess,
  actorUserId: string,
  memberId: string,
  temporaryPassword: string,
): Promise<AdminTeamResetPasswordResponse> {
  const db = getDb();

  await db.$transaction(async (tx) => {
    const target = await targetMember(tx, memberId);
    assertActorCanManageTarget(actor, target);
    assertNotSelf(actorUserId, target.id, 'Use your own password change screen instead.');

    if (
      target.member_status !== 'active' &&
      target.member_status !== 'suspended'
    ) {
      throw new ApiError(
        'INVALID_MEMBER_TRANSITION',
        'Only active or suspended members can have a password reset.',
      );
    }

    const passwordHash = await hashPassword(temporaryPassword);
    const now = new Date();
    await tx.users.update({
      where: { id: target.id },
      data: {
        password_hash: passwordHash,
        password_changed_at: now,
        must_change_password: true,
        access_version: { increment: 1 },
      },
    });
    await tx.auth_sessions.updateMany({
      where: { user_id: target.id, revoked_at: null },
      data: { revoked_at: now },
    });

    await recordAdminAudit(tx, {
      action: 'team.member_password_reset',
      category: 'team',
      entityType: 'admin_user',
      entityId: target.id,
      summary: `Reset temporary password for ${target.email}`,
      after: { sessions_revoked: true, password_change_required: true },
    });
  });

  markRequestAudited();
  return { user_id: memberId, password_reset: true };
}

export async function resendAdminTeamInvite(
  actor: AdminAccess,
  actorUserId: string,
  memberId: string,
): Promise<AdminTeamResendInviteResponse> {
  const db = getDb();

  const result = await db.$transaction(async (tx) => {
    const target = await targetMember(tx, memberId);
    assertActorCanManageTarget(actor, target);

    if (target.member_status !== 'invited' || target.account_status !== 'inactive') {
      throw new ApiError('INVALID_MEMBER_TRANSITION', 'Only pending invitations can be resent.');
    }

    if (target.admin_role_id === null) {
      throw new ApiError('INTERNAL_ERROR', 'Invited member role is missing.');
    }

    const role = await tx.admin_roles.findUnique({
      where: { id: target.admin_role_id },
      select: { id: true, name: true, is_archived: true },
    });

    if (role === null || role.is_archived) {
      throw new ApiError('ROLE_ARCHIVED', 'Assign an active role before resending this invite.');
    }

    const issued = await issueAdminInviteEmail(tx, target);
    const changed = await tx.users.update({
      where: { id: target.id },
      data: { updated_at: new Date() },
      include: teamMemberInclude,
    });

    await recordAdminAudit(tx, {
      action: 'team.member_invite_resent',
      category: 'team',
      entityType: 'admin_user',
      entityId: target.id,
      summary: `Resent invitation to ${target.email}`,
      after: { invite_expires_at: issued.expiresAt.toISOString(), role: role.name },
    });

    void actorUserId;
    return { member: changed, expiresAt: issued.expiresAt };
  });

  markRequestAudited();
  return {
    member: serializeMember(result.member, result.expiresAt),
    invite_sent: true,
    invite_expires_at: result.expiresAt.toISOString(),
  };
}

export async function cancelAdminTeamInvite(
  actor: AdminAccess,
  actorUserId: string,
  memberId: string,
): Promise<void> {
  const db = getDb();

  await db.$transaction(async (tx) => {
    const target = await targetMember(tx, memberId);
    assertActorCanManageTarget(actor, target);
    void actorUserId;

    if (target.member_status !== 'invited' || target.account_status !== 'inactive') {
      throw new ApiError('INVALID_MEMBER_TRANSITION', 'Only pending invitations can be cancelled.');
    }

    await recordAdminAudit(tx, {
      action: 'team.member_invite_cancelled',
      category: 'team',
      entityType: 'admin_user',
      entityId: target.id,
      summary: `Cancelled invitation for ${target.email}`,
      before: {
        email: target.email,
        full_name: target.full_name,
        mobile: target.mobile,
        role: target.admin_role?.name ?? null,
      },
    });

    await tx.notification_logs.deleteMany({ where: { user_id: target.id } });
    await tx.users.delete({ where: { id: target.id } });
  });

  markRequestAudited();
}

export function isPermissionSelected(
  permissions: AdminPagePermission[],
  permission: AdminPagePermission,
): boolean {
  return permissions.includes(permission);
}
