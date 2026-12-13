import type { schools } from '../generated/prisma/client.js';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';

export async function schoolForUser(userId: string): Promise<schools> {
  const school = await getDb().schools.findUnique({ where: { user_id: userId } });

  if (school === null) {
    throw ApiError.notFound('School profile not found.');
  }

  return school;
}

export async function assertSchoolWritable(userId: string): Promise<schools> {
  const school = await schoolForUser(userId);

  if (school.is_active === false) {
    throw new ApiError(
      'SCHOOL_BLOCKED',
      'This school account is blocked. Reads stay open, but writes are refused.',
    );
  }

  return school;
}

export function isSchoolVerified(
  school: Pick<schools, 'onboarding_version' | 'approval_status'>,
): boolean {
  return (school.onboarding_version ?? 1) !== 2 || school.approval_status === 'approved';
}

export function assertSchoolVerified(
  school: Pick<schools, 'onboarding_version' | 'approval_status'>,
): void {
  if (!isSchoolVerified(school)) {
    throw new ApiError(
      'SCHOOL_NOT_VERIFIED',
      'This school must be approved before it can publish or receive candidates.',
    );
  }
}

export async function reopenSchoolReview(
  tx: Parameters<Parameters<ReturnType<typeof getDb>['$transaction']>[0]>[0],
  school: Pick<schools, 'id' | 'approval_status' | 'onboarding_version'>,
  remarks: string,
  now: Date,
): Promise<void> {
  if ((school.onboarding_version ?? 1) !== 2 || school.approval_status !== 'approved') {
    return;
  }

  await tx.schools.update({
    where: { id: school.id },
    data: {
      approval_status: 'draft',
      verification_required: true,
      submitted_at: null,
      updated_at: now,
    },
  });

  await tx.school_verification_history.create({
    data: {
      school_id: school.id,
      admin_id: null,
      previous_status: 'approved',
      new_status: 'draft',
      remarks,
      created_at: now,
    },
  });
}
