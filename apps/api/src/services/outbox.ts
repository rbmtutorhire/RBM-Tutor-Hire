import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import type { EmailProvider } from '@rbm/contracts';
import type { Logger } from 'pino';

import { config } from '../config.js';
import {
  Prisma,
  type notification_logs,
  type notification_templates,
} from '../generated/prisma/client.js';
import { getDb } from '../lib/db.js';
import {
  getResolvedEmailDeliverySettings,
  type ResolvedEmailDeliverySettings,
} from './email-delivery-settings.js';
import { notificationChannelAllowed } from './notifications.js';

type PendingNotification = notification_logs & {
  notification_templates: notification_templates | null;
  users: { role: string; whatsapp_verified: boolean | null } | null;
};

export type OutboxEmail = {
  to: string;
  subject: string;
  html: string;
  idempotencyKey: string;
};

export type OutboxSender = (email: OutboxEmail) => Promise<{ id?: string }>;

export type EmailProviderSender = (
  email: OutboxEmail,
  settings: ResolvedEmailDeliverySettings,
) => Promise<{ id?: string }>;

export type DrainOutboxOptions = {
  sender?: OutboxSender;
  providerSenders?: Partial<Record<EmailProvider, EmailProviderSender>>;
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
const claimLeaseSeconds = 300;

let drainInProgress = false;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function payloadValue(payload: unknown, key: string): string {
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return '';
  }

  const value = (payload as Record<string, unknown>)[key];

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return '';
}

export function renderTemplate(template: string, payload: unknown): string {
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

async function sendWithResend(
  email: OutboxEmail,
  settings: ResolvedEmailDeliverySettings,
): Promise<{ id?: string }> {
  if (settings.resend_api_key === null || settings.from_address === null) {
    throw new Error('Resend is not configured.');
  }

  const response = await fetch(config.RESEND_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${settings.resend_api_key}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': email.idempotencyKey,
    },
    body: JSON.stringify({
      from: settings.from_address,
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

async function sendWithSes(
  email: OutboxEmail,
  settings: ResolvedEmailDeliverySettings,
): Promise<{ id?: string }> {
  if (
    settings.ses_region === null ||
    settings.ses_access_key_id === null ||
    settings.ses_secret_access_key === null ||
    settings.from_address === null
  ) {
    throw new Error('Amazon SES is not configured.');
  }

  const client = new SESv2Client({
    region: settings.ses_region,
    credentials: {
      accessKeyId: settings.ses_access_key_id,
      secretAccessKey: settings.ses_secret_access_key,
    },
  });

  try {
    const result = await client.send(
      new SendEmailCommand({
        FromEmailAddress: settings.from_address,
        Destination: { ToAddresses: [email.to] },
        Content: {
          Simple: {
            Subject: { Data: email.subject, Charset: 'UTF-8' },
            Body: {
              Html: { Data: email.html, Charset: 'UTF-8' },
            },
          },
        },
      }),
      { abortSignal: AbortSignal.timeout(10_000) },
    );

    return typeof result.MessageId === 'string' ? { id: result.MessageId } : {};
  } finally {
    client.destroy();
  }
}

export function createConfiguredEmailSender(
  settings: ResolvedEmailDeliverySettings,
  providerSenders: DrainOutboxOptions['providerSenders'] = {},
): OutboxSender | undefined {
  if (!settings.is_configured) {
    return undefined;
  }

  const sender =
    providerSenders[settings.provider] ??
    (settings.provider === 'ses' ? sendWithSes : sendWithResend);

  return (email) => sender(email, settings);
}

function redactDeliveryError(
  error: unknown,
  settings: ResolvedEmailDeliverySettings | undefined,
): string {
  let message =
    error instanceof Error && error.message.length > 0 ? error.message : 'Email delivery failed.';

  if (settings !== undefined) {
    for (const secret of [
      settings.resend_api_key,
      settings.ses_access_key_id,
      settings.ses_secret_access_key,
    ]) {
      if (secret !== null && secret.length > 0) {
        message = message.replaceAll(secret, '[redacted]');
      }
    }
  }

  return message;
}

async function markCancelled(notification: PendingNotification, reason: string): Promise<void> {
  await getDb().notification_logs.updateMany({
    where: { id: notification.id, status: 'pending' },
    data: {
      status: 'cancelled',
      error_message: reason.slice(0, 500),
      locked_until: null,
    },
  });
}

async function releaseLease(notification: PendingNotification): Promise<void> {
  await getDb().notification_logs.updateMany({
    where: { id: notification.id, status: 'pending' },
    data: { locked_until: null },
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
      locked_until: null,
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
      locked_until: null,
    },
  });
}

function isRole(value: string | undefined): value is 'admin' | 'teacher' | 'school' {
  return value === 'admin' || value === 'teacher' || value === 'school';
}

async function claimPendingBatch(batchSize: number): Promise<PendingNotification[]> {
  const db = getDb();
  const claimed = await db.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    WITH candidates AS (
      SELECT id
      FROM notification_logs
      WHERE status = 'pending'
        AND (locked_until IS NULL OR locked_until < NOW())
      ORDER BY
        CASE channel
          WHEN 'email' THEN 0
          WHEN 'in_app' THEN 1
          ELSE 2
        END,
        created_at ASC NULLS LAST,
        id ASC
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE notification_logs AS n
    SET locked_until = NOW() + make_interval(secs => ${claimLeaseSeconds})
    FROM candidates AS c
    WHERE n.id = c.id
    RETURNING n.id
  `);

  if (claimed.length === 0) {
    return [];
  }

  const ids = claimed.map((row) => row.id);
  const rows = await db.notification_logs.findMany({
    where: { id: { in: ids } },
    include: {
      notification_templates: true,
      users: { select: { role: true, whatsapp_verified: true } },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));

  return ids.flatMap((id) => {
    const row = byId.get(id);

    return row === undefined ? [] : [row];
  });
}

export async function drainOutbox(options: DrainOutboxOptions = {}): Promise<DrainOutboxResult> {
  if (drainInProgress) {
    return { skipped: true, processed: 0, sent: 0, failed: 0, cancelled: 0 };
  }

  drainInProgress = true;
  let processed = 0;
  let sent = 0;
  let failed = 0;
  let cancelled = 0;
  let deliverySettings: ResolvedEmailDeliverySettings | undefined;
  let sender: OutboxSender | undefined;

  try {
    if (options.sender !== undefined) {
      sender = options.sender;
    } else {
      deliverySettings = await getResolvedEmailDeliverySettings();
      sender = createConfiguredEmailSender(deliverySettings, options.providerSenders);
    }

    const notifications = await claimPendingBatch(options.batchSize ?? config.OUTBOX_BATCH_SIZE);

    for (const notification of notifications) {
      processed += 1;
      const template = notification.notification_templates;
      const attempts = (notification.attempts ?? 0) + 1;

      if (
        template === null ||
        template.is_active === false ||
        template.body.trim().length === 0 ||
        (notification.channel === 'email' &&
          (template.subject === null || template.subject.trim().length === 0))
      ) {
        await markCancelled(notification, 'Template is inactive or unavailable.');
        cancelled += 1;
        continue;
      }

      const role = notification.users?.role;

      if (!isRole(role) && !isProtectedKey(notification.template_key)) {
        await markCancelled(notification, 'Notification recipient role is unavailable.');
        cancelled += 1;
        continue;
      }

      if (
        isRole(role) &&
        !(await notificationChannelAllowed(getDb(), {
          role,
          channel: notification.channel as 'email' | 'in_app' | 'whatsapp',
          templateKey: notification.template_key,
        }))
      ) {
        await markCancelled(notification, 'Channel disabled for role.');
        cancelled += 1;
        continue;
      }

      if (notification.channel === 'in_app') {
        await markSent(notification, attempts, undefined);
        sent += 1;
        continue;
      }

      if (notification.channel === 'whatsapp') {
        if (template.approval_status !== 'approved') {
          await markCancelled(notification, 'WhatsApp template is not approved.');
          cancelled += 1;
          continue;
        }

        if (notification.users?.whatsapp_verified !== true) {
          await markCancelled(notification, 'WhatsApp recipient is not verified.');
          cancelled += 1;
          continue;
        }

        await releaseLease(notification);
        continue;
      }

      if (sender === undefined) {
        await releaseLease(notification);
        continue;
      }

      const email: OutboxEmail = {
        to: notification.to_address,
        subject: renderSubject(template.subject ?? '', notification.payload),
        html: renderHtml(template.body, notification.payload),
        idempotencyKey: notification.id,
      };

      try {
        const result = await sender(email);
        await markSent(notification, attempts, result.id);
        sent += 1;
      } catch (error) {
        const message = redactDeliveryError(error, deliverySettings);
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

function isProtectedKey(templateKey: string | null): boolean {
  return (
    templateKey === 'otp_verification' ||
    templateKey === 'auth_verify_email' ||
    templateKey === 'auth_reset_password' ||
    templateKey === 'auth_admin_invite' ||
    templateKey === 'school_contact_verify'
  );
}

export function startOutboxWorker(logger: Logger): () => void {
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
