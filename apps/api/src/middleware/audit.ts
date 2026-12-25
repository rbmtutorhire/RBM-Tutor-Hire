import type { AdminAuditCategory } from '@rbm/contracts';
import type { RequestHandler } from 'express';

import { getDb } from '../lib/db.js';
import { currentRequestContext, runWithRequestContext } from '../lib/request-context.js';
import { recordAdminAudit } from '../services/audit.js';

const mutationMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function adminPathSegments(path: string): string[] {
  return path.replace(/^\/v1\/(?:admin\/)?/, '').split('/');
}

function categoryForAdminPath(path: string): AdminAuditCategory {
  const segment = adminPathSegments(path)[0] ?? '';

  switch (segment) {
    case 'team':
    case 'invites':
      return 'team';
    case 'roles':
      return 'roles';
    case 'teachers':
    case 'users':
    case 'onboarding':
      return 'teachers';
    case 'schools':
      return 'schools';
    case 'requirements':
      return 'requirements';
    case 'pipeline':
    case 'requests':
      return 'pipeline';
    case 'commissions':
      return 'commissions';
    case 'invoices':
      return 'invoices';
    case 'master':
      return 'master_data';
    case 'terms':
      return 'terms';
    case 'templates':
    case 'notification-templates':
      return 'templates';
    case 'messages':
      return 'messages';
    case 'whatsapp':
      return 'whatsapp';
    case 'notifications':
    case 'notification-settings':
    case 'email-delivery-settings':
      return 'notifications';
    default:
      return 'other';
  }
}

function entityTypeForAdminPath(path: string): string | null {
  const segment = adminPathSegments(path)[0] ?? '';
  return segment.length > 0 ? segment.replace(/-/g, '_') : null;
}

function shouldAuditAdminMutation(path: string): boolean {
  if (path.startsWith('/v1/admin/audit-logs')) {
    return false;
  }

  if (path.startsWith('/v1/auth/') || path === '/v1/auth') {
    return false;
  }

  if (path.startsWith('/v1/notifications/') || path === '/v1/notifications') {
    return false;
  }

  return true;
}

export const requestContextMiddleware: RequestHandler = (request, _response, next) => {
  const userAgent = request.get('user-agent')?.slice(0, 500) ?? null;
  const store = currentRequestContext();

  if (store !== undefined) {
    next();
    return;
  }

  const requestId =
    typeof _response.locals.requestId === 'string' ? _response.locals.requestId : null;

  runWithRequestContext(
    {
      ip: request.ip ?? null,
      userAgent,
      requestId,
    },
    next,
  );
};

export const adminMutationAuditMiddleware: RequestHandler = (request, response, next) => {
  const store = currentRequestContext();
  const method = request.method.toUpperCase();
  const path = request.originalUrl.split('?')[0] ?? request.path;

  if (
    store === undefined ||
    !mutationMethods.has(method) ||
    !path.startsWith('/v1/') ||
    !shouldAuditAdminMutation(path)
  ) {
    next();
    return;
  }

  response.on('finish', () => {
    if (
      store.explicitAudit ||
      response.locals.role !== 'admin' ||
      store.actor === null ||
      response.statusCode >= 400
    ) {
      return;
    }

    const params = request.params as Record<string, string | undefined>;
    const entityId = params.id ?? params.classId ?? params.type ?? null;

    void recordAdminAudit(getDb(), {
      action: `http.${method.toLowerCase()}`,
      category: categoryForAdminPath(path),
      entityType: entityTypeForAdminPath(path),
      entityId,
      summary: `${method} ${path}`,
      actor: {
        userId: store.actor.userId,
        email: store.actor.email,
        full_name: store.actor.full_name,
      },
      context: {
        ip: store.ip,
        userAgent: store.userAgent,
        requestId: store.requestId,
      },
    }).catch((error: unknown) => {
      request.log.error({ error }, 'Failed to record admin audit log');
    });
  });

  next();
};
