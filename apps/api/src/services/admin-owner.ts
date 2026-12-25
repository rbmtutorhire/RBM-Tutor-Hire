import { getDb } from '../lib/db.js';
import { recordAdminAudit } from './audit.js';

export type OwnerAssignmentResult = {
  role: 'assigned';
  user_id: string;
  email: string;
  full_name: string | null;
} | {
  role: 'already_active';
};

async function activeOwnerCount(): Promise<number> {
  return getDb().users.count({
    where: {
      role: 'admin',
      member_status: 'active',
      account_status: 'active',
      admin_role: { builtin_key: 'owner', is_archived: false },
    },
  });
}

export async function assignAdminOwnerByEmail(email: string): Promise<OwnerAssignmentResult> {
  const db = getDb();
  const normalizedEmail = email.trim().toLowerCase();
  const ownerRole = await db.admin_roles.findUnique({
    where: { builtin_key: 'owner' },
    select: { id: true, is_archived: true },
  });

  if (ownerRole === null || ownerRole.is_archived) {
    throw new Error('The built-in Owner role is missing or archived.');
  }

  const user = await db.users.findFirst({
    where: {
      email: { equals: normalizedEmail, mode: 'insensitive' },
      role: 'admin',
      account_status: 'active',
      member_status: 'active',
    },
    select: { id: true, email: true, full_name: true, admin_role_id: true, access_version: true },
  });

  if (user === null) {
    throw new Error(
      `No active admin account exists for ADMIN_OWNER_EMAIL (${normalizedEmail}). Provision the admin first, then assign Owner.`,
    );
  }

  if (user.admin_role_id === ownerRole.id) {
    return { role: 'already_active' };
  }

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.users.update({
      where: { id: user.id },
      data: {
        admin_role_id: ownerRole.id,
        member_status: 'active',
        access_version: { increment: 1 },
        updated_at: now,
      },
    });
    await tx.auth_sessions.updateMany({
      where: { user_id: user.id, revoked_at: null },
      data: { revoked_at: now },
    });
    await recordAdminAudit(tx, {
      action: 'team.owner_backfilled',
      category: 'team',
      entityType: 'admin_user',
      entityId: user.id,
      summary: 'Assigned the Owner role during RBAC rollout',
      actor: null,
      before: {
        admin_role_id: user.admin_role_id,
        access_version: user.access_version,
      },
      after: {
        admin_role_id: ownerRole.id,
        access_version: user.access_version + 1,
        email: user.email,
      },
    });
  });

  return {
    role: 'assigned',
    user_id: user.id,
    email: user.email,
    full_name: user.full_name,
  };
}

export async function ensureAdminOwner(configuredEmail: string | undefined): Promise<OwnerAssignmentResult> {
  if ((await activeOwnerCount()) > 0) {
    return { role: 'already_active' };
  }

  if (configuredEmail === undefined || configuredEmail.trim().length === 0) {
    throw new Error(
      'No active admin Owner exists. Set ADMIN_OWNER_EMAIL to an existing active admin email and restart, or run `pnpm --filter @rbm/api admin:assign-owner -- --email <email>`.',
    );
  }

  return assignAdminOwnerByEmail(configuredEmail);
}
