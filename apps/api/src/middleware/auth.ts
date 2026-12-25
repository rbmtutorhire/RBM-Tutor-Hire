import type { AdminAccess, AdminFixedCapability, AdminPagePermission } from '@rbm/contracts';
import type { RequestHandler } from 'express';

import { bearerToken, verifyAccessToken } from '../lib/auth.js';
import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { setRequestActor } from '../lib/request-context.js';
import { loadAdminAccess } from '../services/admin-access.js';

const passwordChangeAllowedPaths = new Set(['/v1/auth/session', '/v1/auth/change-password']);

function requestPath(originalUrl: string): string {
  const queryIndex = originalUrl.indexOf('?');
  return queryIndex === -1 ? originalUrl : originalUrl.slice(0, queryIndex);
}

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
        email: true,
        full_name: true,
        account_status: true,
        member_status: true,
        access_version: true,
        must_change_password: true,
        email_verified_at: true,
      },
    });

    if (user === null) {
      throw new ApiError('NO_LOCAL_ACCOUNT', 'This account no longer exists.');
    }

    if (user.role === 'admin') {
      if (user.member_status === 'revoked') {
        throw new ApiError('AUTH_INVALID', 'Your session is no longer valid.');
      }

      if (user.account_status === 'suspended' || user.member_status === 'suspended') {
        throw new ApiError('ACCOUNT_SUSPENDED', 'This account is suspended.');
      }

      if (user.member_status !== 'active' || payload.av !== user.access_version) {
        throw new ApiError('AUTH_INVALID', 'Your session is no longer valid.');
      }
    } else if (user.account_status === 'suspended') {
      throw new ApiError('ACCOUNT_SUSPENDED', 'This account is suspended.');
    }

    if (user.email_verified_at === null) {
      throw new ApiError('EMAIL_NOT_VERIFIED', 'Verify your email before continuing.');
    }

    let adminAccess: AdminAccess | null = null;

    if (user.role === 'admin') {
      adminAccess = await loadAdminAccess(user.id);

      if (adminAccess === null) {
        throw new ApiError('AUTH_INVALID', 'Your session is no longer valid.');
      }

      if (
        adminAccess.must_change_password &&
        !passwordChangeAllowedPaths.has(requestPath(request.originalUrl))
      ) {
        throw new ApiError(
          'PASSWORD_CHANGE_REQUIRED',
          'Change your temporary password before continuing.',
        );
      }
    }

    response.locals.userId = user.id;
    response.locals.role = user.role;
    response.locals.adminAccess = adminAccess ?? undefined;
    setRequestActor({
      userId: user.id,
      email: user.email,
      full_name: user.full_name,
    });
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

  if ((response.locals.adminAccess as AdminAccess | undefined) === undefined) {
    next(ApiError.forbidden('Admin access is required.'));
    return;
  }

  next();
};

function currentAdminAccess(response: { locals: Record<string, unknown> }): AdminAccess | null {
  return (response.locals.adminAccess as AdminAccess | undefined) ?? null;
}

export function requirePagePermission(...permissions: AdminPagePermission[]): RequestHandler {
  return (_request, response, next) => {
    const access = currentAdminAccess(response);

    if (access === null) {
      next(ApiError.forbidden('Admin access is required.'));
      return;
    }

    if (!permissions.some((permission) => access.permissions.includes(permission))) {
      next(ApiError.forbidden('You do not have permission to access this page.'));
      return;
    }

    next();
  };
}

export function requireCapability(capability: AdminFixedCapability): RequestHandler {
  return (_request, response, next) => {
    const access = currentAdminAccess(response);

    if (access === null) {
      next(ApiError.forbidden('Admin access is required.'));
      return;
    }

    if (!access.capabilities.includes(capability)) {
      next(ApiError.forbidden('You do not have permission to access this page.'));
      return;
    }

    next();
  };
}

export function requirePagePermissionIfAdmin(permission: AdminPagePermission): RequestHandler {
  return (_request, response, next) => {
    if (response.locals.role !== 'admin') {
      next();
      return;
    }

    const access = currentAdminAccess(response);

    if (access === null || !access.permissions.includes(permission)) {
      next(ApiError.forbidden('You do not have permission to access this page.'));
      return;
    }

    next();
  };
}

export const requireSchoolOrAdmin: RequestHandler = (_request, response, next) => {
  if (response.locals.role !== 'school' && response.locals.role !== 'admin') {
    next(ApiError.forbidden('School or admin access is required.'));
    return;
  }

  next();
};

export function requireSchoolOrAdminPage(permission: AdminPagePermission): RequestHandler {
  return (_request, response, next) => {
    if (response.locals.role === 'school') {
      next();
      return;
    }

    if (response.locals.role !== 'admin') {
      next(ApiError.forbidden('School or admin access is required.'));
      return;
    }

    const access = currentAdminAccess(response);

    if (access === null || !access.permissions.includes(permission)) {
      next(ApiError.forbidden('You do not have permission to access this page.'));
      return;
    }

    next();
  };
}
