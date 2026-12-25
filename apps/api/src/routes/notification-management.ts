import {
  adminNotificationListQuerySchema,
  adminNotificationTemplateCreateRequestSchema,
  adminNotificationTemplateListQuerySchema,
  adminNotificationTemplateUpdateRequestSchema,
  emailDeliverySettingsUpdateSchema,
  notificationRoleSchema,
  notificationSettingsUpdateRequestSchema,
  type NotificationRole,
} from '@rbm/contracts';
import { Router } from 'express';
import { z } from 'zod';

import { getDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { markRequestAudited } from '../lib/request-context.js';
import { parseBody, parseQuery } from '../lib/validation.js';
import {
  requireAdmin,
  requireAuth,
  requirePagePermission,
} from '../middleware/auth.js';
import { recordAdminAudit } from '../services/audit.js';
import {
  getPublicEmailDeliverySettings,
  updateEmailDeliverySettings,
} from '../services/email-delivery-settings.js';
import {
  createAdminNotificationTemplate,
  getNotificationSettings,
  listAdminNotifications,
  listAdminNotificationTemplates,
  retryAdminNotification,
  updateAdminNotificationTemplate,
  updateNotificationSettings,
} from '../services/notifications.js';

export const notificationManagementRouter: ReturnType<typeof Router> = Router();

notificationManagementRouter.use(
  '/notification-settings',
  requireAuth,
  requireAdmin,
  requirePagePermission('channel_settings'),
);
notificationManagementRouter.use(
  '/notification-templates',
  requireAuth,
  requireAdmin,
  requirePagePermission('templates'),
);
notificationManagementRouter.use(
  '/email-delivery-settings',
  requireAuth,
  requireAdmin,
  requirePagePermission('email_delivery'),
);
notificationManagementRouter.use(
  '/notifications',
  requireAuth,
  requireAdmin,
  requirePagePermission('delivery_failures'),
);

const notificationIdSchema = z.uuid();

function roleParam(value: string | undefined): NotificationRole {
  const parsed = notificationRoleSchema.safeParse(value);

  if (!parsed.success) {
    throw ApiError.validation([
      { field: 'role', issue: 'must be one of admin, teacher or school' },
    ]);
  }

  return parsed.data;
}

function notificationIdParam(value: string | undefined): string {
  const parsed = notificationIdSchema.safeParse(value);

  if (!parsed.success) {
    throw ApiError.validation([{ field: 'id', issue: 'must be a valid UUID' }]);
  }

  return parsed.data;
}

notificationManagementRouter.get('/notification-settings', async (_request, response) => {
  const data = await getNotificationSettings();

  response.status(200).json({ success: true, data });
});

notificationManagementRouter.get('/email-delivery-settings', async (_request, response) => {
  const data = await getPublicEmailDeliverySettings();

  await recordAdminAudit(getDb(), {
    action: 'settings.email_delivery_viewed',
    category: 'notifications',
    entityType: 'email_delivery_settings',
    summary: 'Viewed email delivery settings',
  });
  markRequestAudited();

  response.status(200).json({ success: true, data });
});

notificationManagementRouter.put('/email-delivery-settings', async (request, response) => {
  const input = parseBody(emailDeliverySettingsUpdateSchema, request);
  const data = await updateEmailDeliverySettings(input, response.locals.userId);

  request.log.info(
    { adminId: response.locals.userId, provider: data.provider },
    'admin email delivery settings updated',
  );
  response.status(200).json({ success: true, data });
});

notificationManagementRouter.put('/notification-settings/:role', async (request, response) => {
  const role = roleParam(request.params.role);
  const input = parseBody(notificationSettingsUpdateRequestSchema, request);
  const data = await updateNotificationSettings(role, input);

  request.log.info(
    { adminId: response.locals.userId, role },
    'admin notification channel settings updated',
  );
  response.status(200).json({ success: true, data });
});

notificationManagementRouter.get('/notification-templates', async (request, response) => {
  const query = parseQuery(adminNotificationTemplateListQuerySchema, request);
  const data = await listAdminNotificationTemplates(query);

  response.status(200).json({ success: true, data });
});

notificationManagementRouter.post('/notification-templates', async (request, response) => {
  const input = parseBody(adminNotificationTemplateCreateRequestSchema, request);
  const data = await createAdminNotificationTemplate(input);

  request.log.info(
    { adminId: response.locals.userId, templateId: data.id, key: data.key, channel: data.channel },
    'admin created notification template',
  );
  response.status(201).json({ success: true, data });
});

notificationManagementRouter.put('/notification-templates/:id', async (request, response) => {
  const id = notificationIdParam(request.params.id);
  const input = parseBody(adminNotificationTemplateUpdateRequestSchema, request);
  const data = await updateAdminNotificationTemplate(id, input);

  request.log.info(
    { adminId: response.locals.userId, templateId: id },
    'admin updated notification template',
  );
  response.status(200).json({ success: true, data });
});

notificationManagementRouter.get('/notifications', async (request, response) => {
  const query = parseQuery(adminNotificationListQuerySchema, request);
  const data = await listAdminNotifications(query);

  await recordAdminAudit(getDb(), {
    action: 'notifications.delivery_log_viewed',
    category: 'notifications',
    entityType: 'notification_delivery_log',
    summary: 'Viewed the notification delivery log',
  });
  markRequestAudited();

  response.status(200).json({ success: true, data });
});

notificationManagementRouter.post('/notifications/:id/retry', async (request, response) => {
  const id = notificationIdParam(request.params.id);
  const data = await retryAdminNotification(id);

  request.log.info(
    { adminId: response.locals.userId, notificationId: id },
    'admin retried notification delivery',
  );
  response.status(200).json({ success: true, data });
});
