import type { Logger } from 'pino';

import { config } from '../config.js';
import type { notification_logs, notification_templates } from '../generated/prisma/client.js';
import { getDb } from '../lib/db.js';

type PendingNotification = notification_logs & {
  notification_templates: notification_templates | null;
};

export type OutboxEmail = {
  to: string;
  subject: string;
  html: string;
  idempotencyKey: string;
};

export type OutboxSender = (email: OutboxEmail) => Promise<{ id?: string }>;

export type DrainOutboxOptions = {
  sender?: OutboxSender;
  batchSize?: number;
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>;
};

export type DrainOutboxResult = {
  skipped: boolean;
  processed: number;
  sent: number;
  failed: number;
  cancelled: number;
};

const maximumDeliveryAttempts = 3;

let drainInProgress = false;

export function isOutboxConfigured(): boolean {
  return config.RESEND_API_KEY !== undefined && config.EMAIL_FROM !== undefined;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function payloadValue(payload: unknown, key: string): string {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return '';
  }

  const value = (payload as Record<string, unknown>)[key];

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return '';
}

function renderTemplate(template: string, payload: unknown): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) =>
    payloadValue(payload, key),
  );
}

function renderSubject(template: string, payload: unknown): string {
  return renderTemplate(template, payload).trim();
}

function renderHtml(template: string, payload: unknown): string {
  const escaped = escapeHtml(template).replace(
    /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g,
    (_match, key: string) => escapeHtml(payloadValue(payload, key)),
  );

  return escaped
    .split(/\r?\n\r?\n/)
    .map((paragraph) => `<p>${paragraph.replace(/\r?\n/g, '<br />')}</p>`)
    .join('');
}

async function sendWithResend(email: OutboxEmail): Promise<{ id?: string }> {
  if (config.RESEND_API_KEY === undefined || config.EMAIL_FROM === undefined) {
    throw new Error('Resend is not configured.');
  }

  const response = await fetch(config.RESEND_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': email.idempotencyKey,
    },
    body: JSON.stringify({
      from: config.EMAIL_FROM,
      to: [email.to],
      subject: email.subject,
      html: email.html,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (response.status !== 202) {
    throw new Error(`Resend returned HTTP ${response.status}.`);
  }

  const body = (await response.json()) as { id?: unknown };

  return typeof body.id === 'string' ? { id: body.id } : {};
}

async function markCancelled(notification: PendingNotification): Promise<void> {
  await getDb().notification_logs.updateMany({
    where: { id: notification.id, status: 'pending' },
    data: {
      status: 'cancelled',
      error_message: 'Template is inactive or unavailable.',
    },
  });
}

async function markSent(
  notification: PendingNotification,
  attempts: number,
  providerRef: string | undefined,
): Promise<void> {
  await getDb().notification_logs.updateMany({
    where: { id: notification.id, status: 'pending' },
    data: {
      status: 'sent',
      attempts,
      provider_ref: providerRef ?? null,
      error_message: null,
      sent_at: new Date(),
    },
  });
}

async function markFailed(
  notification: PendingNotification,
  attempts: number,
  message: string,
): Promise<void> {
  const finalAttempt = attempts >= maximumDeliveryAttempts;

  await getDb().notification_logs.updateMany({
    where: { id: notification.id, status: 'pending' },
    data: {
      status: finalAttempt ? 'failed' : 'pending',
      attempts,
      error_message: message.slice(0, 500),
    },
  });
}

export async function drainOutbox(options: DrainOutboxOptions = {}): Promise<DrainOutboxResult> {
  const sender = options.sender ?? (isOutboxConfigured() ? sendWithResend : undefined);

  if (sender === undefined || drainInProgress) {
    return { skipped: true, processed: 0, sent: 0, failed: 0, cancelled: 0 };
  }

  drainInProgress = true;
  let processed = 0;
  let sent = 0;
  let failed = 0;
  let cancelled = 0;

  try {
    const notifications: PendingNotification[] = await getDb().notification_logs.findMany({
      where: { status: 'pending', channel: 'email' },
      orderBy: { created_at: 'asc' },
      take: options.batchSize ?? config.OUTBOX_BATCH_SIZE,
      include: { notification_templates: true },
    });

    for (const notification of notifications) {
      processed += 1;
      const template = notification.notification_templates;
      const attempts = (notification.attempts ?? 0) + 1;

      if (
        template === null ||
        template.is_active === false ||
        template.subject === null ||
        template.body.length === 0
      ) {
        await markCancelled(notification);
        cancelled += 1;
        continue;
      }

      const email: OutboxEmail = {
        to: notification.to_address,
        subject: renderSubject(template.subject, notification.payload),
        html: renderHtml(template.body, notification.payload),
        idempotencyKey: notification.id,
      };

      try {
        const result = await sender(email);
        await markSent(notification, attempts, result.id);
        sent += 1;
      } catch (error) {
        const message =
          error instanceof Error && error.message.length > 0
            ? error.message
            : 'Email delivery failed.';
        await markFailed(notification, attempts, message);
        options.logger?.warn(
          { notificationId: notification.id, attempts, status: 'failed' },
          'email delivery attempt failed',
        );

        if (attempts >= maximumDeliveryAttempts) {
          failed += 1;
        }
      }
    }
  } finally {
    drainInProgress = false;
  }

  return { skipped: false, processed, sent, failed, cancelled };
}

export function startOutboxWorker(logger: Logger): () => void {
  if (!isOutboxConfigured()) {
    logger.info('email outbox worker disabled; Resend is not configured');
    return () => undefined;
  }

  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const run = async (): Promise<void> => {
    if (stopped) {
      return;
    }

    try {
      const result = await drainOutbox({ logger });

      if (result.sent > 0 || result.failed > 0 || result.cancelled > 0) {
        logger.info(
          {
            sent: result.sent,
            failed: result.failed,
            cancelled: result.cancelled,
          },
          'email outbox drained',
        );
      }
    } catch (error) {
      logger.error({ err: error }, 'email outbox drain failed');
    }

    if (!stopped) {
      timer = setTimeout(() => void run(), config.OUTBOX_DRAIN_INTERVAL_MS);
    }
  };

  void run();

  return () => {
    stopped = true;

    if (timer !== undefined) {
      clearTimeout(timer);
    }
  };
}
