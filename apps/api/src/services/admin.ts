import type { BanUserResponse } from '@rbm/contracts';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';

export async function setTeacherBan(userId: string, ban: boolean): Promise<BanUserResponse> {
  const db = getDb();
  const now = new Date();

  return db.$transaction(async (tx) => {
    const user = await tx.users.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });

    if (user === null || user.role !== 'teacher') {
      throw ApiError.notFound('Teacher not found.');
    }

    const teacher = await tx.teachers.findUnique({
      where: { user_id: userId },
      select: { id: true },
    });

    if (teacher === null) {
      throw ApiError.notFound('Teacher not found.');
    }

    if (!ban) {
      await tx.users.update({
        where: { id: userId },
        data: { account_status: 'active' },
      });

      await tx.teachers.update({
        where: { user_id: userId },
        data: {
          is_banned: false,
          account_status: 'active',
          banned_at: null,
        },
      });

      return {
        user_id: userId,
        role: 'teacher' as const,
        account_status: 'active' as const,
        is_banned: false,
      };
    }

    await tx.users.update({
      where: { id: userId },
      data: { account_status: 'suspended' },
    });

    await tx.teachers.update({
      where: { user_id: userId },
      data: {
        is_banned: true,
        account_status: 'suspended',
        banned_at: now,
      },
    });

    await tx.auth_sessions.updateMany({
      where: { user_id: userId, revoked_at: null },
      data: { revoked_at: now },
    });

    return {
      user_id: userId,
      role: 'teacher' as const,
      account_status: 'suspended' as const,
      is_banned: true,
    };
  });
}
