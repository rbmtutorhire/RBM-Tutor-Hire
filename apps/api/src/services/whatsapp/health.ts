import type { Logger } from 'pino';

import { config } from '../../config.js';
import type { Db } from '../../lib/db.js';
import { getWhatsappAccountId } from './account-context.js';
import { getPhoneNumberHealth, type GraphCredentials } from './graph.js';
import { getResolvedWhatsappSettings } from './settings.js';

export const healthStaleMs = 15 * 60 * 1000;

export interface NumberHealthSyncResult {
  checked: boolean;
  changed: boolean;
  paused: number;
}

export interface NumberHealthOptions {
  db: Db;
  now?: Date;
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>;
}

export async function syncNumberHealth(
  options: NumberHealthOptions,
): Promise<NumberHealthSyncResult> {
  const now = options.now ?? new Date();
  const accountId = getWhatsappAccountId();
  const settings = await getResolvedWhatsappSettings(options.db, accountId);

  if (config.WA_GRAPH_MODE === 'simulator') {
    return { checked: false, changed: false, paused: 0 };
  }

  if (
    settings.whatsapp_phone_number_id === null ||
    settings.whatsapp_access_token === null
  ) {
    options.logger?.warn({ job: 'wa-health' }, 'WhatsApp credentials are not configured');
    return { checked: false, changed: false, paused: 0 };
  }

  const credentials: GraphCredentials = {
    version: settings.meta_graph_version,
    accessToken: settings.whatsapp_access_token,
  };
  const health = await getPhoneNumberHealth(credentials, settings.whatsapp_phone_number_id);
  const qualityRating = health.qualityRating?.toUpperCase() ?? null;
  const blocked = qualityRating !== 'GREEN';
  const blockedReason = blocked
    ? `quality_rating_${qualityRating ?? 'UNKNOWN'}`
    : null;
  const latest = await options.db.wa_number_health.findFirst({
    where: { account_id: accountId, phone_number_id: settings.whatsapp_phone_number_id },
    orderBy: { checked_at: 'desc' },
  });
  const changed =
    latest === null ||
    latest.quality_rating !== qualityRating ||
    latest.messaging_limit_tier !== health.messagingLimitTier ||
    latest.throughput !== health.throughput ||
    latest.is_send_blocked !== blocked;

  if (changed) {
    await options.db.wa_number_health.create({
      data: {
        account_id: accountId,
        phone_number_id: settings.whatsapp_phone_number_id,
        quality_rating: qualityRating,
        messaging_limit_tier: health.messagingLimitTier,
        throughput: health.throughput,
        is_send_blocked: blocked,
        blocked_reason: blockedReason,
        checked_at: now,
      },
    });
  } else if (latest !== null) {
    await options.db.wa_number_health.update({
      where: { id: latest.id },
      data: { checked_at: now },
    });
  }

  let paused = 0;

  if (blocked) {
    const result = await options.db.wa_campaigns.updateMany({
      where: { account_id: accountId, status: 'running' },
      data: {
        status: 'paused',
        paused_reason: 'quality_guard',
        paused_at: now,
        updated_at: now,
      },
    });
    paused = result.count;
  }

  options.logger?.info(
    { job: 'wa-health', changed, paused, blocked },
    'WhatsApp number health sync',
  );

  return { checked: true, changed, paused };
}
