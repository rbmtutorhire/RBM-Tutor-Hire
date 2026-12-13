import type { Logger } from 'pino';

import { getDb } from '../../lib/db.js';
import { drainCampaigns, drainQueue } from './broadcast.js';
import { syncNumberHealth } from './health.js';
import { runInboundMediaFetch } from './media.js';
import { getResolvedWhatsappSettings } from './settings.js';

const healthIntervalMs = 5 * 60 * 1000;
const mediaIntervalMs = 30 * 1000;

export function startWhatsappJobs(logger: Logger): () => void {
  let stopped = false;
  let dripTimer: NodeJS.Timeout | undefined;
  let healthTimer: NodeJS.Timeout | undefined;
  let mediaTimer: NodeJS.Timeout | undefined;
  let dripRunning = false;
  let mediaRunning = false;

  const scheduleDrip = (delay: number): void => {
    if (stopped) {
      return;
    }

    dripTimer = setTimeout(() => void runDrip(), delay);
  };

  const runDrip = async (): Promise<void> => {
    if (stopped || dripRunning) {
      return;
    }

    dripRunning = true;
    let nextDelay = 3000;

    try {
      const settings = await getResolvedWhatsappSettings(getDb());
      nextDelay = settings.drip_interval_ms;
      await drainQueue({ db: getDb(), logger });
      await drainCampaigns({ db: getDb(), logger });
    } catch (error) {
      logger.error({ err: error }, 'WhatsApp send jobs failed');
    } finally {
      dripRunning = false;
      scheduleDrip(nextDelay);
    }
  };

  const runHealth = async (): Promise<void> => {
    if (stopped) {
      return;
    }

    try {
      await syncNumberHealth({ db: getDb(), logger });
    } catch (error) {
      logger.error({ err: error }, 'WhatsApp number health sync failed');
    }

    if (!stopped) {
      healthTimer = setTimeout(() => void runHealth(), healthIntervalMs);
    }
  };

  const runMedia = async (): Promise<void> => {
    if (stopped || mediaRunning) {
      return;
    }

    mediaRunning = true;

    try {
      await runInboundMediaFetch(getDb(), logger);
    } catch (error) {
      logger.error({ err: error, job: 'W-J3' }, 'WhatsApp inbound media fetch crashed');
    } finally {
      mediaRunning = false;
      if (!stopped) {
        mediaTimer = setTimeout(() => void runMedia(), mediaIntervalMs);
      }
    }
  };

  void runHealth();
  void runDrip();
  void runMedia();

  return () => {
    stopped = true;

    if (dripTimer !== undefined) {
      clearTimeout(dripTimer);
    }

    if (healthTimer !== undefined) {
      clearTimeout(healthTimer);
    }

    if (mediaTimer !== undefined) {
      clearTimeout(mediaTimer);
    }
  };
}
