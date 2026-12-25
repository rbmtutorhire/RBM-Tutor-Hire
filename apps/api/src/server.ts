import pino from 'pino';

import { createApp } from './app.js';
import { config } from './config.js';
import { closeDb, getDb } from './lib/db.js';
import { ensureAdminOwner } from './services/admin-owner.js';
import { startOutboxWorker } from './services/outbox.js';
import { closeWhatsappEventStreams } from './services/whatsapp/events.js';
import { startWhatsappJobs } from './services/whatsapp/jobs.js';
import { encryptLegacyWhatsappCredentials } from './services/whatsapp/settings.js';

const logger = pino({ level: config.LOG_LEVEL });

async function start(): Promise<void> {
  const ownerResult = await ensureAdminOwner(config.ADMIN_OWNER_EMAIL);

  if (ownerResult.role === 'assigned') {
    logger.info(
      { user_id: ownerResult.user_id, email: ownerResult.email },
      'Assigned Owner role via ADMIN_OWNER_EMAIL',
    );
  }

  const app = createApp({ logger });
  const stopOutboxWorker = startOutboxWorker(logger);
  const stopWhatsappJobs = startWhatsappJobs(logger);

  void encryptLegacyWhatsappCredentials(getDb())
    .then((migrated) => {
      if (migrated > 0) {
        logger.info({ migrated }, 'Encrypted legacy WhatsApp credentials');
      }
    })
    .catch((error: unknown) => {
      logger.error({ err: error }, 'Failed to encrypt legacy WhatsApp credentials');
    });

  const server = app.listen(config.PORT, () => {
    logger.info({ port: config.PORT }, 'api listening');
  });

  function shutdown(signal: string): void {
    logger.info({ signal }, 'shutting down');
    stopOutboxWorker();
    stopWhatsappJobs();
    closeWhatsappEventStreams();
    server.close((error) => {
      if (error) {
        logger.error({ err: error }, 'shutdown failed');
        process.exitCode = 1;
      }

      void closeDb();
    });
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

start().catch(async (error: unknown) => {
  logger.fatal({ err: error }, 'api startup failed');
  process.exitCode = 1;
  await closeDb();
});
