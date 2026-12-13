import type { Logger } from 'pino';

import type { Prisma } from '../../generated/prisma/client.js';
import type { Db } from '../../lib/db.js';
import { getResolvedWhatsappSettings, type ResolvedWhatsappSettings } from './settings.js';

const replyWindowMs = 24 * 60 * 60 * 1000;

export class UnknownWamidError extends Error {
  constructor(wamid: string) {
    super(`No message is known for wamid ${wamid}.`);
    this.name = 'UnknownWamidError';
  }
}

interface MetaMessage {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  context?: { id?: string };
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string };
  };
  location?: { latitude?: number; longitude?: number };
  image?: MetaMedia;
  document?: MetaMedia;
  audio?: MetaMedia;
  video?: MetaMedia;
  sticker?: MetaMedia;
}

interface MetaMedia {
  id?: string;
  mime_type?: string;
  filename?: string;
}

interface MetaStatus {
  id?: string;
  status?: string;
  timestamp?: string;
  recipient_id?: string;
  errors?: Array<{ code?: number | string; title?: string; message?: string }>;
}

interface MetaValue {
  metadata?: { phone_number_id?: string };
  messages?: MetaMessage[];
  statuses?: MetaStatus[];
}

interface MetaChange {
  field?: string;
  value?: MetaValue;
}

interface MetaEntry {
  id?: string;
  changes?: MetaChange[];
}

export interface MetaWebhookPayload {
  object?: string;
  entry?: MetaEntry[];
}

export interface WebhookProcessResult {
  received: true;
  processedMessages: number;
  processedStatuses: number;
  duplicates: number;
}

export interface WebhookProcessOptions {
  now?: Date;
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

function timestamp(value: string | undefined, fallback: Date): Date {
  if (value === undefined) {
    return fallback;
  }

  const numeric = Number(value);
  const parsed = Number.isFinite(numeric)
    ? new Date(numeric * 1000)
    : new Date(value);

  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function phoneE164(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }

  const trimmed = value.trim();
  const normalised = trimmed.startsWith('+') ? trimmed : `+${trimmed}`;

  return /^\+[1-9][0-9]{7,14}$/.test(normalised) ? normalised : null;
}

function messageKind(message: MetaMessage): {
  kind: string;
  body: string | null;
  media: MetaMedia | null;
} {
  switch (message.type) {
    case 'text':
      return { kind: 'text', body: message.text?.body ?? '', media: null };
    case 'button':
      return { kind: 'button_reply', body: message.button?.text ?? '', media: null };
    case 'interactive':
      if (message.interactive?.type === 'list_reply') {
        return {
          kind: 'list_reply',
          body: message.interactive.list_reply?.title ?? '',
          media: null,
        };
      }

      return {
        kind: 'button_reply',
        body: message.interactive?.button_reply?.title ?? '',
        media: null,
      };
    case 'location':
      return {
        kind: 'location',
        body:
          message.location?.latitude !== undefined &&
          message.location?.longitude !== undefined
            ? `${message.location.latitude},${message.location.longitude}`
            : '',
        media: null,
      };
    case 'image':
      return { kind: 'image', body: null, media: message.image ?? null };
    case 'document':
      return { kind: 'document', body: null, media: message.document ?? null };
    case 'audio':
      return { kind: 'audio', body: null, media: message.audio ?? null };
    case 'video':
      return { kind: 'video', body: null, media: message.video ?? null };
    case 'sticker':
      return { kind: 'sticker', body: null, media: message.sticker ?? null };
    default:
      return { kind: 'unsupported', body: null, media: null };
  }
}

function previewOf(kind: string, body: string | null): string {
  if (body !== null && body.length > 0) {
    return body.slice(0, 160);
  }

  return `[${kind}]`;
}

function stopPromosReply(message: MetaMessage): boolean {
  const candidates = [
    message.button?.text,
    message.button?.payload,
    message.interactive?.button_reply?.title,
    message.interactive?.button_reply?.id,
    message.interactive?.list_reply?.title,
    message.interactive?.list_reply?.id,
  ];

  return candidates.some(
    (candidate) =>
      typeof candidate === 'string' && candidate.trim().toLowerCase() === 'stop promos',
  );
}

function matchesWord(body: string | null, words: string[]): boolean {
  if (body === null) {
    return false;
  }

  const normalized = body.trim().toLowerCase();
  return words.some((word) => word.trim().toLowerCase() === normalized);
}

async function enqueueAcknowledgement(
  transaction: Prisma.TransactionClient,
  input: {
    contactId: string;
    conversationId: string;
    templateId: string | null;
    now: Date;
  },
): Promise<void> {
  if (input.templateId === null) {
    return;
  }

  const template = await transaction.wa_templates.findUnique({
    where: { id: input.templateId },
    select: { id: true, status: true },
  });

  if (template === null || template.status !== 'approved') {
    return;
  }

  await transaction.wa_outbound_queue.create({
    data: {
      conversation_id: input.conversationId,
      contact_id: input.contactId,
      template_id: template.id,
      variables: [],
      queued_at: input.now,
    },
  });
}

async function showStopOrStart(
  transaction: Prisma.TransactionClient,
  input: {
    contact: {
      id: string;
      is_suppressed: boolean;
      opt_in: boolean;
    };
    conversationId: string;
    message: MetaMessage;
    body: string | null;
    settings: ResolvedWhatsappSettings;
    now: Date;
  },
): Promise<void> {
  const optedOut = matchesWord(input.body, input.settings.optout_words);
  const optedIn = matchesWord(input.body, input.settings.optin_words);
  const stopButton = stopPromosReply(input.message);

  if ((optedOut || stopButton) && !input.contact.is_suppressed) {
    await transaction.wa_contacts.update({
      where: { id: input.contact.id },
      data: {
        is_suppressed: true,
        suppression_reason: 'opt_out',
        opt_in: false,
        opt_in_source: 'inbound_reply',
        updated_at: input.now,
      },
    });
    await enqueueAcknowledgement(transaction, {
      contactId: input.contact.id,
      conversationId: input.conversationId,
      templateId: input.settings.optout_template_id,
      now: input.now,
    });
    return;
  }

  if (optedIn && input.contact.is_suppressed) {
    await transaction.wa_contacts.update({
      where: { id: input.contact.id },
      data: {
        is_suppressed: false,
        suppression_reason: null,
        opt_in: true,
        opt_in_source: 'inbound_reply',
        updated_at: input.now,
      },
    });
    await enqueueAcknowledgement(transaction, {
      contactId: input.contact.id,
      conversationId: input.conversationId,
      templateId: input.settings.optin_template_id,
      now: input.now,
    });
  }
}

async function creditRepliedRecipient(
  transaction: Prisma.TransactionClient,
  input: {
    conversationId: string;
    contextId: string | undefined;
    inboundAt: Date;
  },
): Promise<void> {
  if (input.contextId !== undefined) {
    const recipient = await transaction.wa_campaign_recipients.findFirst({
      where: { wamid: input.contextId },
      select: { id: true },
    });

    if (recipient !== null) {
      await transaction.wa_campaign_recipients.update({
        where: { id: recipient.id },
        data: { replied: true },
      });
    }

    return;
  }

  const message = await transaction.wa_messages.findFirst({
    where: {
      conversation_id: input.conversationId,
      direction: 'outbound',
      campaign_id: { not: null },
      sent_at: {
        gte: new Date(input.inboundAt.getTime() - replyWindowMs),
        lte: input.inboundAt,
      },
    },
    orderBy: { sent_at: 'desc' },
    select: { wamid: true },
  });

  if (message?.wamid == null) {
    return;
  }

  const recipient = await transaction.wa_campaign_recipients.findFirst({
    where: { wamid: message.wamid },
    select: { id: true },
  });

  if (recipient !== null) {
    await transaction.wa_campaign_recipients.update({
      where: { id: recipient.id },
      data: { replied: true },
    });
  }
}

async function inboundMessage(
  db: Db,
  input: {
    message: MetaMessage;
    settings: ResolvedWhatsappSettings;
    now: Date;
  },
): Promise<boolean> {
  const wamid = input.message.id;
  const phone = phoneE164(input.message.from);

  if (wamid === undefined || phone === null) {
    return false;
  }

  try {
    await db.$transaction(async (transaction) => {
      await transaction.wa_webhook_events.create({
        data: { event_key: `message:${wamid}`, event_type: 'message', received_at: input.now },
      });

      const inboundAt = timestamp(input.message.timestamp, input.now);
      const content = messageKind(input.message);
      const contact = await transaction.wa_contacts.upsert({
        where: { phone_e164: phone },
        create: {
          phone_e164: phone,
          last_inbound_at: inboundAt,
          last_interaction_at: inboundAt,
        },
        update: {
          last_inbound_at: inboundAt,
          last_interaction_at: inboundAt,
          unanswered_marketing_count: 0,
          updated_at: inboundAt,
        },
        select: { id: true, is_suppressed: true, opt_in: true },
      });
      const existing = await transaction.wa_conversations.findUnique({
        where: { contact_id: contact.id },
        select: { id: true, is_open: true },
      });
      const conversation =
        existing === null
          ? await transaction.wa_conversations.create({
              data: {
                contact_id: contact.id,
                phone_e164: phone,
                last_inbound_at: inboundAt,
                last_message_at: inboundAt,
                last_message_preview: previewOf(content.kind, content.body),
                updated_at: inboundAt,
              },
            })
          : await transaction.wa_conversations.update({
              where: { id: existing.id },
              data: {
                last_inbound_at: inboundAt,
                last_message_at: inboundAt,
                last_message_preview: previewOf(content.kind, content.body),
                updated_at: inboundAt,
                ...(existing.is_open
                  ? {}
                  : { is_open: true, unread_count: { increment: 1 } }),
              },
            });

      await transaction.wa_messages.create({
        data: {
          conversation_id: conversation.id,
          direction: 'inbound',
          kind: content.kind,
          body: content.body,
          media_id: content.media?.id ?? null,
          mime_type: content.media?.mime_type ?? null,
          file_name: content.media?.filename ?? null,
          download_status: content.media === null ? null : 'pending',
          wamid,
          sent_at: inboundAt,
        },
      });

      await showStopOrStart(transaction, {
        contact,
        conversationId: conversation.id,
        message: input.message,
        body: content.body,
        settings: input.settings,
        now: input.now,
      });

      await creditRepliedRecipient(transaction, {
        conversationId: conversation.id,
        contextId: input.message.context?.id,
        inboundAt,
      });
    });

    return true;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return false;
    }

    throw error;
  }
}

const statusRanks: Record<string, number> = {
  sent: 1,
  delivered: 2,
  read: 3,
  failed: 4,
};

async function statusEvent(
  db: Db,
  input: { status: MetaStatus; now: Date },
): Promise<boolean> {
  const wamid = input.status.id;
  const status = input.status.status;

  if (wamid === undefined || status === undefined) {
    return false;
  }

  const rank = statusRanks[status];

  try {
    await db.$transaction(async (transaction) => {
      await transaction.wa_webhook_events.create({
        data: {
          event_key: `status:${wamid}:${status}:${input.status.timestamp ?? ''}`,
          event_type: 'status',
          received_at: input.now,
        },
      });

      const recipient = await transaction.wa_campaign_recipients.findFirst({
        where: { wamid },
        select: { id: true, status_rank: true, contact_id: true },
      });

      if (recipient === null) {
        const message = await transaction.wa_messages.findFirst({
          where: { wamid },
          select: { id: true, status: true },
        });

        if (message === null) {
          throw new UnknownWamidError(wamid);
        }

        if (rank === undefined) {
          return;
        }

        const currentRank = statusRanks[message.status ?? 'sent'] ?? 1;

        if (
          rank <= currentRank ||
          (status === 'failed' && currentRank >= statusRanks['read']!)
        ) {
          return;
        }

        await transaction.wa_messages.update({
          where: { id: message.id },
          data: {
            status,
            updated_at: input.now,
            ...(status === 'failed'
              ? {
                  error_code:
                    input.status.errors?.[0]?.code === undefined
                      ? null
                      : String(input.status.errors[0].code),
                  error_message:
                    input.status.errors?.[0]?.message ??
                    input.status.errors?.[0]?.title ??
                    null,
                }
              : {}),
          },
        });
        return;
      }

      if (rank === undefined) {
        await transaction.wa_campaign_recipients.update({
          where: { id: recipient.id },
          data: { error_code: 'WA_UNKNOWN_STATUS' },
        });
        return;
      }

      if (rank <= recipient.status_rank) {
        return;
      }

      if (status === 'failed' && recipient.status_rank >= statusRanks['read']!) {
        return;
      }

      const firstError = input.status.errors?.[0];
      const code =
        firstError?.code === undefined ? null : String(firstError.code);
      const message =
        firstError?.message ?? firstError?.title ?? null;
      const failed = status === 'failed';

      await transaction.wa_campaign_recipients.update({
        where: { id: recipient.id },
        data: {
          status,
          status_rank: rank,
          status_at: input.now,
          ...(failed
            ? {
                error_code: code,
                error_message: message,
              }
            : {}),
        },
      });

      await transaction.wa_messages.updateMany({
        where: { wamid },
        data: {
          status,
          updated_at: input.now,
          ...(failed
            ? {
                error_code: code,
                error_message: message,
              }
            : {}),
        },
      });

      if (failed && Number(firstError?.code) === 131026 && recipient.contact_id !== null) {
        await transaction.wa_contacts.updateMany({
          where: { id: recipient.contact_id, is_suppressed: false },
          data: {
            is_suppressed: true,
            suppression_reason: 'undeliverable',
            opt_in: false,
            updated_at: input.now,
          },
        });
      }
    });

    return true;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return false;
    }

    throw error;
  }
}

export async function processMetaWebhook(
  db: Db,
  payload: MetaWebhookPayload,
  options: WebhookProcessOptions = {},
): Promise<WebhookProcessResult> {
  const now = options.now ?? new Date();
  const settings = await getResolvedWhatsappSettings(db);
  let processedMessages = 0;
  let processedStatuses = 0;
  let duplicates = 0;

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== 'messages') {
        continue;
      }

      const value = change.value;

      if (value === undefined) {
        continue;
      }

      if (
        settings.whatsapp_phone_number_id !== null &&
        value.metadata?.phone_number_id !== undefined &&
        value.metadata.phone_number_id !== settings.whatsapp_phone_number_id
      ) {
        options.logger?.warn(
          { job: 'wa-webhook', phoneNumberId: value.metadata.phone_number_id },
          'WhatsApp webhook phone number id did not match',
        );
        continue;
      }

      for (const message of value.messages ?? []) {
        const processed = await inboundMessage(db, { message, settings, now });

        if (processed) {
          processedMessages += 1;
        } else {
          duplicates += 1;
        }
      }

      for (const status of value.statuses ?? []) {
        const processed = await statusEvent(db, { status, now });

        if (processed) {
          processedStatuses += 1;
        } else {
          duplicates += 1;
        }
      }
    }
  }

  return { received: true, processedMessages, processedStatuses, duplicates };
}
