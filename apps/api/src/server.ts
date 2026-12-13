import pino from 'pino';

import { createApp } from './app.js';
import { config } from './config.js';
import { closeDb } from './lib/db.js';
import { startOutboxWorker } from './services/outbox.js';
import { startWhatsappJobs } from './services/whatsapp/jobs.js';

const logger = pino({ level: config.LOG_LEVEL });
const app = createApp({ logger });
const stopOutboxWorker = startOutboxWorker(logger);
const stopWhatsappJobs = startWhatsappJobs(logger);
const server = app.listen(config.PORT, () => {
  logger.info({ port: config.PORT }, 'api listening');
});

function shutdown(signal: string): void {
  logger.info({ signal }, 'shutting down');
  stopOutboxWorker();
  stopWhatsappJobs();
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
