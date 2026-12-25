import {
  ADMIN_FIXED_CAPABILITIES,
  ADMIN_PAGE_PERMISSIONS,
  type AdminAccess,
  type AdminFixedCapability,
  type AdminPagePermission,
} from '@rbm/contracts';

import { getDb } from '../lib/db.js';

type AdminRoleRow = {
  id: string;
  name: string;
  builtin_key: string | null;
  is_archived: boolean;
  permissions: { permission: string }[];
};

export const ALL_ADMIN_PAGE_PERMISSIONS = ADMIN_PAGE_PERMISSIONS.map(
  (permission) => permission.key,
) as AdminPagePermission[];

export const ALL_ADMIN_FIXED_CAPABILITIES = ADMIN_FIXED_CAPABILITIES.map(
  (capability) => capability.key,
) as AdminFixedCapability[];

export function roleCapabilities(builtinKey: string | null): AdminFixedCapability[] {
  return builtinKey === 'owner' || builtinKey === 'admin'
    ? [...ALL_ADMIN_FIXED_CAPABILITIES]
    : [];
}

export function effectiveRolePermissions(role: {
  builtin_key: string | null;
  permissions: { permission: string }[];
}): AdminPagePermission[] {
  if (role.builtin_key === 'owner') {
    return [...ALL_ADMIN_PAGE_PERMISSIONS];
  }

  const selected = new Set(role.permissions.map((entry) => entry.permission));
  return ALL_ADMIN_PAGE_PERMISSIONS.filter((permission) => selected.has(permission));
}

export function buildAdminAccess(
  role: AdminRoleRow,
  mustChangePassword: boolean,
): AdminAccess | null {
  if (role.is_archived) {
    return null;
  }

  const builtinKey =
    role.builtin_key === 'owner' || role.builtin_key === 'admin' ? role.builtin_key : null;

  return {
    role_id: role.id,
    role_name: role.name,
    role_key: builtinKey,
    is_owner: builtinKey === 'owner',
    permissions: effectiveRolePermissions(role),
    capabilities: roleCapabilities(builtinKey),
    must_change_password: mustChangePassword,
  };
}

export async function loadAdminAccess(userId: string): Promise<AdminAccess | null> {
  const db = getDb();
  const user = await db.users.findUnique({
    where: { id: userId },
    select: {
      role: true,
      account_status: true,
      member_status: true,
      must_change_password: true,
      admin_role_id: true,
    },
  });

  if (
    user === null ||
    user.role !== 'admin' ||
    user.account_status !== 'active' ||
    user.member_status !== 'active' ||
    user.admin_role_id === null
  ) {
    return null;
  }

  const role = await db.admin_roles.findUnique({
    where: { id: user.admin_role_id },
    select: {
      id: true,
      name: true,
      builtin_key: true,
      is_archived: true,
      permissions: { select: { permission: true } },
    },
  });

  if (role === null) {
    return null;
  }

  return buildAdminAccess(role, user.must_change_password);
}
