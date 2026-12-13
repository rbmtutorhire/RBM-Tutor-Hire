import type { RequestHandler } from 'express';

import { bearerToken, verifyAccessToken } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';

export const requireAuth: RequestHandler = async (request, response, next) => {
  try {
    const token = bearerToken(request);

    if (token === undefined) {
      throw new ApiError('AUTH_INVALID', 'Authentication is required.');
    }

    const payload = await verifyAccessToken(token);

    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      throw new ApiError('AUTH_INVALID', 'Authentication is required.');
    }

    const user = await getDb().users.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        role: true,
        account_status: true,
        email_verified_at: true,
      },
    });

    if (user === null) {
      throw new ApiError('NO_LOCAL_ACCOUNT', 'This account no longer exists.');
    }

    if (user.account_status === 'suspended') {
      throw new ApiError('ACCOUNT_SUSPENDED', 'This account is suspended.');
    }

    if (user.email_verified_at === null) {
      throw new ApiError('EMAIL_NOT_VERIFIED', 'Verify your email before continuing.');
    }

    response.locals.userId = user.id;
    response.locals.role = user.role;
    next();
  } catch (error) {
    next(error);
  }
};

export function requireRole(role: 'teacher' | 'school' | 'admin'): RequestHandler {
  return (_request, response, next) => {
    if (response.locals.role !== role) {
      next(ApiError.forbidden('You do not have permission to perform this action.'));
      return;
    }

    next();
  };
}

export const requireAdmin: RequestHandler = (_request, response, next) => {
  if (response.locals.role !== 'admin') {
    next(ApiError.forbidden('Admin access is required.'));
    return;
  }

  next();
};

export const requireSchoolOrAdmin: RequestHandler = (_request, response, next) => {
  if (response.locals.role !== 'school' && response.locals.role !== 'admin') {
    next(ApiError.forbidden('School or admin access is required.'));
    return;
  }

  next();
};
