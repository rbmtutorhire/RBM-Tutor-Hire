import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import pino, { type Logger } from 'pino';
import { pinoHttp } from 'pino-http';

import { allowedWebOrigins, config } from './config.js';
import { ApiError, errorHandler } from './lib/errors.js';
import { requestIdMiddleware } from './lib/request-id.js';
import { adminMutationAuditMiddleware, requestContextMiddleware } from './middleware/audit.js';
import { adminAuditRouter } from './routes/admin-audit.js';
import { adminMasterRouter } from './routes/admin-master.js';
import { adminMessagesRouter } from './routes/admin-messages.js';
import { adminRequestsRouter } from './routes/admin-requests.js';
import { adminTeamRouter } from './routes/admin-team.js';
import { adminRouter } from './routes/admin.js';
import { whatsappAccountsRouter } from './routes/whatsapp/accounts.js';
import { whatsappAdminRouter } from './routes/whatsapp/admin.js';
import { whatsappWebhookRouter } from './routes/whatsapp/webhook.js';
import { authRouter } from './routes/auth.js';
import { healthRouter } from './routes/health.js';
import { internalRouter } from './routes/internal.js';
import { legalRouter } from './routes/legal.js';
import { masterRouter } from './routes/master.js';
import { meRouter } from './routes/me.js';
import { messagesRouter } from './routes/messages.js';
import { notificationManagementRouter } from './routes/notification-management.js';
import { notificationsRouter } from './routes/notifications.js';
import { requirementsRouter } from './routes/requirements.js';
import { schoolDocumentsRouter } from './routes/school-documents.js';
import { schoolPipelineRouter } from './routes/school-pipeline.js';
import { teacherRequestsRouter } from './routes/teacher-requests.js';

export interface CreateAppOptions {
  logger?: Logger;
  register?: (app: Express) => void;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const logger = options.logger ?? pino({ level: config.LOG_LEVEL });

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(requestIdMiddleware);
  app.use(requestContextMiddleware);
  app.use(
    pinoHttp({
      logger,
      genReqId: (_request, response) => response.locals.requestId as string,
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        censor: '[redacted]',
      },
    }),
  );
  app.use(helmet());
  app.use(
    cors({
      origin: allowedWebOrigins(),
      credentials: true,
      allowedHeaders: ['Authorization', 'Content-Type', 'X-Request-Id'],
      exposedHeaders: ['X-Request-Id'],
      maxAge: 600,
    }),
  );
  app.use('/whatsapp/webhook', whatsappWebhookRouter);
  app.use(express.json({ limit: '1mb' }));
  app.use(adminMutationAuditMiddleware);

  app.use(healthRouter);
  app.use('/v1/auth', authRouter);
  app.use('/v1/me', meRouter);
  app.use('/v1/master', masterRouter);
  app.use('/v1/requirements', requirementsRouter);
  app.use('/v1/school-documents', schoolDocumentsRouter);
  app.use('/v1/school', schoolPipelineRouter);
  app.use('/v1/messages', messagesRouter);
  app.use('/v1/notifications', notificationsRouter);
  app.use('/v1/admin/requests', adminRequestsRouter);
  app.use('/v1/admin/messages', adminMessagesRouter);
  app.use('/v1/teacher/requests', teacherRequestsRouter);
  app.use('/v1/admin/master', adminMasterRouter);
  app.use('/v1/admin/whatsapp/accounts', whatsappAccountsRouter);
  app.use('/v1/admin/whatsapp', whatsappAdminRouter);
  app.use('/v1/admin', adminTeamRouter);
  app.use('/v1/admin', adminAuditRouter);
  app.use('/v1/admin', notificationManagementRouter);
  app.use('/v1/admin', adminRouter);
  app.use('/v1/internal', internalRouter);
  app.use('/v1/legal', legalRouter);

  options.register?.(app);

  app.use((_request, _response, next) => {
    next(ApiError.notFound());
  });

  app.use(errorHandler);

  return app;
}
