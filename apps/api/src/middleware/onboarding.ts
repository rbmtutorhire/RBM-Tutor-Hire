import type { RequestHandler } from 'express';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';

export const requireOnboardingComplete: RequestHandler = async (_request, response, next) => {
  try {
    const role = response.locals.role;
    const userId = response.locals.userId as string | undefined;

    if (role === 'admin') {
      next();
      return;
    }

    if (userId === undefined) {
      next(new ApiError('AUTH_INVALID', 'Authentication is required.'));
      return;
    }

    if (role === 'teacher') {
      const teacher = await getDb().teachers.findUnique({
        where: { user_id: userId },
        select: { submitted_for_review_at: true },
      });

      if (teacher === null || teacher.submitted_for_review_at === null) {
        next(
          new ApiError(
            'ONBOARDING_INCOMPLETE',
            'Complete and submit your onboarding before using this feature.',
          ),
        );
        return;
      }
    }

    if (role === 'school') {
      const school = await getDb().schools.findUnique({
        where: { user_id: userId },
        select: { submitted_at: true },
      });

      if (school === null || school.submitted_at === null) {
        next(
          new ApiError(
            'ONBOARDING_INCOMPLETE',
            'Complete and submit your onboarding before using this feature.',
          ),
        );
        return;
      }
    }

    next();
  } catch (error) {
    next(error);
  }
};
