import type { Logger } from 'pino';

import { config } from '../../config.js';
import { getDb, type Db } from '../../lib/db.js';
import { runWithWhatsappAccount } from './account-context.js';
import { drainCampaigns, drainQueue } from './broadcast.js';
import { syncNumberHealth } from './health.js';
import { runInboundMediaFetch } from './media.js';
import { createLeaderLock, type LeaderLock } from './scheduler-lock.js';
import { getResolvedWhatsappSettings } from './settings.js';

const healthIntervalMs = 5 * 60 * 1000;
const mediaIntervalMs = 30 * 1000;
const schedulerLockKey = 724100101;
const electionRetryMs = 5000;

async function activeAccounts(db: Db) {
  return db.wa_accounts.findMany({
    where: { is_active: true },
    select: {
      id: true,
      name: true,
      timezone: true,
      is_active: true,
      is_default: true,
      webhook_key: true,
      created_at: true,
      updated_at: true,
    },
    orderBy: { created_at: 'asc' },
  });
}

function startSchedulerLoops(logger: Logger): () => void {
  let stopped = false;
  let dripTimer: NodeJS.Timeout | undefined;
  let healthTimer: NodeJS.Timeout | undefined;
  let mediaTimer: NodeJS.Timeout | undefined;
  let dripRunning = false;
  let mediaRunning = false;
  const nextDripAt = new Map<string, number>();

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
    const db = getDb();

    try {
      const accounts = await activeAccounts(db);
      const activeIds = new Set(accounts.map((account) => account.id));

      for (const id of [...nextDripAt.keys()]) {
        if (!activeIds.has(id)) {
          nextDripAt.delete(id);
        }
      }

      for (const account of accounts) {
        try {
          const settings = await runWithWhatsappAccount(account, () =>
            getResolvedWhatsappSettings(db, account.id),
          );
          const dueAt = nextDripAt.get(account.id) ?? 0;
          const now = Date.now();

          if (now >= dueAt) {
            await runWithWhatsappAccount(account, async () => {
              await drainQueue({ db, logger });
              await drainCampaigns({ db, logger });
            });
            nextDripAt.set(account.id, Date.now() + settings.drip_interval_ms);
          }

          nextDelay = Math.min(
            nextDelay,
            Math.max(0, (nextDripAt.get(account.id) ?? 0) - Date.now()),
          );
        } catch (error) {
          logger.error({ err: error, wa_account_id: account.id }, 'WhatsApp send jobs failed');
          nextDripAt.set(account.id, Date.now() + 3000);
          nextDelay = Math.min(nextDelay, 3000);
        }
      }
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

    const db = getDb();

    try {
      for (const account of await activeAccounts(db)) {
        try {
          await runWithWhatsappAccount(account, () => syncNumberHealth({ db, logger }));
        } catch (error) {
          logger.error(
            { err: error, wa_account_id: account.id },
            'WhatsApp number health sync failed',
          );
        }
      }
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

    const db = getDb();

    try {
      for (const account of await activeAccounts(db)) {
        try {
          await runWithWhatsappAccount(account, () => runInboundMediaFetch(db, logger));
        } catch (error) {
          logger.error(
            { err: error, job: 'W-J3', wa_account_id: account.id },
            'WhatsApp inbound media fetch failed',
          );
        }
      }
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

export function startWhatsappJobs(logger: Logger): () => void {
  let stopped = false;
  let leader: LeaderLock | null = null;
  let stopLoops: (() => void) | null = null;
  let electionTimer: NodeJS.Timeout | undefined;
  let electing = false;

  const scheduleElection = (delay: number): void => {
    if (stopped) {
      return;
    }

    electionTimer = setTimeout(() => void elect(), delay);
  };

  const loseLeadership = (lock: LeaderLock): void => {
    if (leader !== lock) {
      return;
    }

    leader = null;
    stopLoops?.();
    stopLoops = null;
    logger.warn({ job: 'wa-jobs' }, 'WhatsApp scheduler leadership lost');
    void lock.end();
    scheduleElection(1000);
  };

  const elect = async (): Promise<void> => {
    if (stopped || electing) {
      return;
    }

    const databaseUrl = config.DATABASE_URL;

    if (databaseUrl === undefined) {
      return;
    }

    electing = true;
    const lock = createLeaderLock(databaseUrl, schedulerLockKey);

    try {
      const acquired = await lock.acquire();

      if (stopped) {
        await lock.end();
        return;
      }

      if (!acquired) {
        await lock.end();
        scheduleElection(electionRetryMs);
        return;
      }

      leader = lock;
      lock.setLostHandler(() => loseLeadership(lock));
      stopLoops = startSchedulerLoops(logger);
      logger.info({ job: 'wa-jobs' }, 'WhatsApp scheduler leadership acquired');
    } catch (error) {
      await lock.end();
      logger.error({ err: error }, 'WhatsApp scheduler leader election failed');
      scheduleElection(electionRetryMs);
    } finally {
      electing = false;
    }
  };

  void elect();

  return () => {
    stopped = true;

    if (electionTimer !== undefined) {
      clearTimeout(electionTimer);
    }

    stopLoops?.();
    stopLoops = null;

    const lock = leader;
    leader = null;

    if (lock !== null) {
      lock.setLostHandler(null);
      void lock.end();
    }
  };
}
