import type { WhatsappTemplate } from '@rbm/contracts';
import { whatsappTemplateButtonSchema } from '@rbm/contracts';
import type { Logger } from 'pino';

import type { Prisma } from '../../generated/prisma/client.js';
import type { Db } from '../../lib/db.js';
import { config } from '../../config.js';
import { getWhatsappAccountId } from './account-context.js';
import { publishWhatsappInboxEvent } from './events.js';
import {
  createGraphSender,
  createSimulatorSender,
  GraphRequestError,
  isRetryableGraphError,
  type GraphTemplateSendPayload,
  type WhatsappSender,
  type WhatsappTemplateSender,
} from './graph.js';
import { healthStaleMs } from './health.js';
import { getResolvedWhatsappSettings, type ResolvedWhatsappSettings } from './settings.js';

const dayMs = 24 * 60 * 60 * 1000;
const retryDelaysMs = [60_000, 120_000, 240_000, 480_000, 960_000];
const staleClaimMs = 10 * 60 * 1000;
const minimumBackoffMs = 60_000;
const maximumBackoffMs = 10 * 60 * 1000;

export interface SnapshotVariables {
  body: string[];
  button: Array<{ button_index: number; value: string }>;
}

export interface RateLimitBackoff {
  until: number;
  durationMs: number;
}

export interface DrainCampaignOptions {
  db: Db;
  sender?: WhatsappTemplateSender;
  now?: Date;
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>;
}

export interface DrainQueueOptions {
  db: Db;
  sender?: WhatsappTemplateSender;
  now?: Date;
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>;
}

export interface DrainCampaignResult {
  processed: number;
  sent: number;
  failed: number;
  deferred: number;
  paused: number;
}

export interface DrainQueueResult {
  processed: number;
  sent: number;
  failed: number;
  deferred: number;
}

class TokenBucket {
  private tokens: number;
  private updatedAt: number;
  private rate: number;
  private burst: number;

  constructor(rate: number, burst: number, now = Date.now()) {
    this.rate = rate;
    this.burst = burst;
    this.tokens = burst;
    this.updatedAt = now;
  }

  configure(rate: number, burst: number, now: number): void {
    this.refill(now);
    this.rate = rate;
    this.burst = burst;
    this.tokens = Math.min(this.tokens, burst);
  }

  take(now: number): boolean {
    this.refill(now);

    if (this.tokens < 1) {
      return false;
    }

    this.tokens -= 1;
    return true;
  }

  available(now: number): number {
    this.refill(now);
    return Math.floor(this.tokens);
  }

  private refill(now: number): void {
    const elapsed = Math.max(0, now - this.updatedAt);
    this.tokens = Math.min(this.burst, this.tokens + (elapsed / 1000) * this.rate);
    this.updatedAt = now;
  }
}

const tokenBuckets = new Map<string, TokenBucket>();
const rateLimitBackoffs = new Map<string, RateLimitBackoff>();

function tokenBucketFor(accountId: string): TokenBucket {
  let bucket = tokenBuckets.get(accountId);

  if (bucket === undefined) {
    bucket = new TokenBucket(30, 30);
    tokenBuckets.set(accountId, bucket);
  }

  return bucket;
}

function backoffFor(accountId: string): RateLimitBackoff {
  return rateLimitBackoffs.get(accountId) ?? { until: 0, durationMs: minimumBackoffMs };
}

function stringValue(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }

  return '';
}

export function parseRecipientVariables(value: unknown): SnapshotVariables {
  if (Array.isArray(value)) {
    return { body: value.map(stringValue), button: [] };
  }

  if (typeof value !== 'object' || value === null) {
    return { body: [], button: [] };
  }

  const record = value as Record<string, unknown>;
  const body = Array.isArray(record['body']) ? record['body'].map(stringValue) : [];
  const button = Array.isArray(record['button'])
    ? record['button'].flatMap((item) => {
        if (typeof item !== 'object' || item === null) {
          return [];
        }

        const entry = item as Record<string, unknown>;
        const index = entry['button_index'];

        if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
          return [];
        }

        return [{ button_index: index, value: stringValue(entry['value']) }];
      })
    : [];

  return { body, button };
}

function copyCodeButtonComponents(
  templateButtons: unknown,
): Array<{ index: number; component: Record<string, unknown> }> {
  if (!Array.isArray(templateButtons)) {
    return [];
  }

  const components: Array<{ index: number; component: Record<string, unknown> }> = [];

  templateButtons.forEach((button, index) => {
    if (typeof button !== 'object' || button === null) {
      return;
    }

    const record = button as Record<string, unknown>;

    if (record['type'] !== 'COPY_CODE') {
      return;
    }

    const code = typeof record['example'] === 'string' ? record['example'].trim() : '';

    if (code.length === 0) {
      return;
    }

    components.push({
      index,
      component: {
        type: 'button',
        sub_type: 'copy_code',
        index,
        parameters: [{ type: 'coupon_code', coupon_code: code }],
      },
    });
  });

  return components;
}

export function buildTemplateComponents(
  variables: SnapshotVariables,
  templateButtons?: unknown,
): Array<Record<string, unknown>> {
  const components: Array<Record<string, unknown>> = [];

  if (variables.body.length > 0) {
    components.push({
      type: 'body',
      parameters: variables.body.map((text) => ({ type: 'text', text })),
    });
  }

  const buttonComponents: Array<{ index: number; component: Record<string, unknown> }> = [
    ...[...variables.button]
      .sort((left, right) => left.button_index - right.button_index)
      .map((button) => ({
        index: button.button_index,
        component: {
          type: 'button',
          sub_type: 'url',
          index: button.button_index,
          parameters: [{ type: 'text', text: button.value }],
        },
      })),
  ];

  buttonComponents.push(...copyCodeButtonComponents(templateButtons));

  components.push(
    ...buttonComponents
      .sort((left, right) => left.index - right.index)
      .map((entry) => entry.component),
  );

  return components;
}

export function renderTemplateBody(body: string, values: string[]): string {
  return body.replace(/\{\{\s*([0-9]+)\s*\}\}/g, (match, raw: string) => {
    const position = Number(raw);
    return Number.isInteger(position) && position > 0 ? (values[position - 1] ?? '') : match;
  });
}

export function resolveTemplateButtons(
  variables: SnapshotVariables,
  templateButtons?: unknown,
): WhatsappTemplate['buttons'] {
  const parsed = whatsappTemplateButtonSchema.array().safeParse(templateButtons ?? []);

  if (!parsed.success) {
    return [];
  }

  const values = new Map(variables.button.map((entry) => [entry.button_index, entry.value]));

  return parsed.data.map((button, index) => {
    if (button.type !== 'URL' || !button.url.includes('{{1}}')) {
      return button;
    }

    const value = values.get(index);

    if (value === undefined || value.length === 0) {
      return button;
    }

    return {
      type: 'URL',
      text: button.text,
      url: button.url.replace(/\{\{\s*1\s*\}\}/g, value),
    };
  });
}

function zonedParts(value: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((entry) => entry.type === type)?.value ?? '0');

  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
    second: part('second'),
  };
}

function timeZoneOffsetMs(value: Date, timeZone: string): number {
  const parts = zonedParts(value, timeZone);
  const localAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );

  return localAsUtc - Math.floor(value.getTime() / 1000) * 1000;
}

function startOfAccountDay(value: Date, timeZone: string): Date {
  const parts = zonedParts(value, timeZone);
  const localMidnight = Date.UTC(parts.year, parts.month - 1, parts.day);
  let guess = localMidnight;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    guess = localMidnight - timeZoneOffsetMs(new Date(guess), timeZone);
  }

  return new Date(guess);
}

function warmupDay(startedAt: Date | null, now: Date, timeZone: string): number {
  if (startedAt === null) {
    return 0;
  }

  return Math.max(
    0,
    Math.floor(
      (startOfAccountDay(now, timeZone).getTime() -
        startOfAccountDay(startedAt, timeZone).getTime()) /
        dayMs,
    ),
  );
}

function tierLimit(tier: string | null): number | null | 'unlimited' {
  if (tier === null) {
    return null;
  }

  const normalized = tier.trim().toUpperCase().replaceAll(' ', '_');

  switch (normalized) {
    case 'TIER_50':
    case '50':
      return 50;
    case 'TIER_250':
    case '250':
      return 250;
    case 'TIER_1K':
    case '1K':
      return 1_000;
    case 'TIER_2K':
    case '2K':
      return 2_000;
    case 'TIER_10K':
    case '10K':
      return 10_000;
    case 'TIER_100K':
    case '100K':
      return 100_000;
    case 'TIER_UNLIMITED':
    case 'UNLIMITED':
      return 'unlimited';
    default:
      return /^[0-9]+$/.test(normalized) ? Number(normalized) : null;
  }
}

export function dailyCap(
  settings: ResolvedWhatsappSettings,
  messagingLimitTier: string | null,
  now: Date,
): number {
  const day = warmupDay(settings.warmup_started_at, now, settings.timezone);

  if (day === 0) {
    return settings.warmup_day1_cap;
  }

  if (day === 1) {
    return settings.warmup_day2_cap;
  }

  if (day <= 6) {
    return settings.warmup_mid_cap;
  }

  const limit = tierLimit(messagingLimitTier);

  if (limit === 'unlimited') {
    return Number.MAX_SAFE_INTEGER;
  }

  return limit ?? settings.warmup_mid_cap;
}

function usageThreshold(cap: number): number {
  return cap * 0.75;
}

export async function countSendsToday(
  db: Db,
  now: Date,
  timeZone: string,
): Promise<number> {
  return db.wa_messages.count({
    where: {
      account_id: getWhatsappAccountId(),
      direction: 'outbound',
      sent_at: { gte: startOfAccountDay(now, timeZone) },
    },
  });
}

async function latestHealth(
  db: Db,
  phoneNumberId: string | null,
): Promise<{
    is_send_blocked: boolean;
    messaging_limit_tier: string | null;
    checked_at: Date;
  } | null> {
  if (phoneNumberId === null) {
    return null;
  }

  return db.wa_number_health.findFirst({
    where: { account_id: getWhatsappAccountId(), phone_number_id: phoneNumberId },
    orderBy: { checked_at: 'desc' },
    select: { is_send_blocked: true, messaging_limit_tier: true, checked_at: true },
  });
}

export function whatsappSenderFor(settings: ResolvedWhatsappSettings): WhatsappSender | null {
  if (config.WA_GRAPH_MODE === 'simulator') {
    return createSimulatorSender();
  }

  if (
    settings.whatsapp_phone_number_id === null ||
    settings.whatsapp_access_token === null
  ) {
    return null;
  }

  return createGraphSender(
    {
      version: settings.meta_graph_version,
      accessToken: settings.whatsapp_access_token,
    },
    settings.whatsapp_phone_number_id,
  );
}

function recipientContactGap(
  contact: { last_sent_at: Date | null } | null,
  now: Date,
  gapSeconds: number,
): boolean {
  return (
    contact?.last_sent_at != null &&
    now.getTime() - contact.last_sent_at.getTime() < gapSeconds * 1000
  );
}

function marketingBlocked(
  contact: {
    last_marketing_sent_at: Date | null;
    unanswered_marketing_count: number;
  } | null,
  now: Date,
  capHours: number,
): boolean {
  if (contact === null) {
    return false;
  }

  if (contact.unanswered_marketing_count >= 5) {
    return true;
  }

  return (
    contact.last_marketing_sent_at != null &&
    now.getTime() - contact.last_marketing_sent_at.getTime() < capHours * 60 * 60 * 1000
  );
}

function errorCode(error: unknown): string {
  if (error instanceof GraphRequestError) {
    return error.code === null ? String(error.status) : String(error.code);
  }

  return 'WA_SEND_FAILED';
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message.length > 0
    ? error.message.slice(0, 1000)
    : 'WhatsApp send failed.';
}

function isRateLimit(error: unknown): boolean {
  return (
    error instanceof GraphRequestError &&
    (error.status === 429 || Number(error.code) === 130429)
  );
}

function isUndeliverable(error: unknown): boolean {
  return error instanceof GraphRequestError && Number(error.code) === 131026;
}

function applyRateLimitBackoff(accountId: string, now: Date): void {
  const current = backoffFor(accountId);
  rateLimitBackoffs.set(accountId, {
    until: now.getTime() + current.durationMs,
    durationMs: Math.min(current.durationMs * 2, maximumBackoffMs),
  });
}

function clearRateLimitBackoff(accountId: string): void {
  rateLimitBackoffs.set(accountId, { until: 0, durationMs: minimumBackoffMs });
}

async function ensureWarmupStarted(
  transaction: Prisma.TransactionClient,
  now: Date,
): Promise<void> {
  const accountId = getWhatsappAccountId();
  const row = await transaction.wa_settings.findFirst({
    where: { account_id: accountId },
    select: { id: true, warmup_started_at: true },
  });

  if (row === null) {
    await transaction.wa_settings.create({
      data: { account_id: accountId, warmup_started_at: now, updated_at: now },
    });
    return;
  }

  if (row.warmup_started_at === null) {
    await transaction.wa_settings.update({
      where: { id: row.id },
      data: { warmup_started_at: now, updated_at: now },
    });
  }
}

async function recordContactSend(
  transaction: Prisma.TransactionClient,
  contactId: string | null,
  now: Date,
): Promise<void> {
  if (contactId === null) {
    return;
  }

  await transaction.wa_contacts.updateMany({
    where: { id: contactId, account_id: getWhatsappAccountId() },
    data: {
      last_sent_at: now,
      last_interaction_at: now,
      updated_at: now,
    },
  });
}

async function recordOutboundMessage(
  transaction: Prisma.TransactionClient,
  input: {
    contactId: string;
    phone: string;
    campaignId: string | null;
    templateId: string | null;
    body: string;
    buttons: WhatsappTemplate['buttons'];
    wamid: string;
    now: Date;
  },
): Promise<string> {
  const preview = input.body.slice(0, 160);
  const accountId = getWhatsappAccountId();
  const conversation = await transaction.wa_conversations.upsert({
    where: {
      account_id_contact_id: { account_id: accountId, contact_id: input.contactId },
    },
    create: {
      account_id: accountId,
      contact_id: input.contactId,
      phone_e164: input.phone,
      first_campaign_id: input.campaignId,
      last_message_at: input.now,
      last_message_preview: preview,
      updated_at: input.now,
    },
    update: {
      last_message_at: input.now,
      last_message_preview: preview,
      updated_at: input.now,
    },
  });

  await transaction.wa_messages.create({
    data: {
      account_id: accountId,
      conversation_id: conversation.id,
      direction: 'outbound',
      kind: 'template',
      body: input.body,
      buttons: input.buttons as unknown as Prisma.InputJsonValue,
      wamid: input.wamid,
      status: 'sent',
      campaign_id: input.campaignId,
      template_id: input.templateId,
      sent_at: input.now,
    },
  });

  return conversation.id;
}

async function recordCampaignSuccess(
  db: Db,
  input: {
    recipientId: string;
    contactId: string | null;
    phone: string;
    campaignId: string;
    templateId: string;
    body: string;
    buttons: WhatsappTemplate['buttons'];
    wamid: string;
    now: Date;
  },
): Promise<{ recorded: boolean; conversationId: string | null }> {
  return db.$transaction(async (transaction) => {
    const updated = await transaction.wa_campaign_recipients.updateMany({
      where: {
        account_id: getWhatsappAccountId(),
        id: input.recipientId,
        OR: [
          { status: { in: ['queued', 'cancelled'] } },
          { status: 'failed', error_code: 'WA_SEND_UNKNOWN' },
        ],
      },
      data: {
        status: 'sent',
        status_rank: 1,
        sent_at: input.now,
        status_at: input.now,
        wamid: input.wamid,
        claimed_at: null,
        error_code: null,
        error_message: null,
      },
    });

    if (updated.count === 0) {
      return { recorded: false, conversationId: null };
    }

    let conversationId: string | null = null;

    if (input.contactId !== null) {
      conversationId = await recordOutboundMessage(transaction, {
        contactId: input.contactId,
        phone: input.phone,
        campaignId: input.campaignId,
        templateId: input.templateId,
        body: input.body,
        buttons: input.buttons,
        wamid: input.wamid,
        now: input.now,
      });
    }

    await recordContactSend(transaction, input.contactId, input.now);
    await ensureWarmupStarted(transaction, input.now);
    return { recorded: true, conversationId };
  });
}

async function recordQueueSuccess(
  db: Db,
  input: {
    queueId: string;
    conversationId: string;
    contactId: string;
    phone: string;
    templateId: string;
    body: string;
    buttons: WhatsappTemplate['buttons'];
    wamid: string;
    now: Date;
  },
): Promise<boolean> {
  return db.$transaction(async (transaction) => {
    const updated = await transaction.wa_outbound_queue.updateMany({
      where: {
        account_id: getWhatsappAccountId(),
        id: input.queueId,
        status: 'queued',
      },
      data: {
        status: 'sent',
        sent_at: input.now,
        wamid: input.wamid,
        claimed_at: null,
        error_code: null,
        error_message: null,
      },
    });

    if (updated.count === 0) {
      return false;
    }

    const preview = input.body.slice(0, 160);
    await transaction.wa_conversations.updateMany({
      where: { id: input.conversationId, account_id: getWhatsappAccountId() },
      data: {
        last_message_at: input.now,
        last_message_preview: preview,
        updated_at: input.now,
      },
    });

    await transaction.wa_messages.create({
      data: {
        account_id: getWhatsappAccountId(),
        conversation_id: input.conversationId,
        direction: 'outbound',
        kind: 'template',
        body: input.body,
        buttons: input.buttons as unknown as Prisma.InputJsonValue,
        wamid: input.wamid,
        status: 'sent',
        template_id: input.templateId,
        sent_at: input.now,
      },
    });

    await recordContactSend(transaction, input.contactId, input.now);
    await ensureWarmupStarted(transaction, input.now);
    return true;
  });
}

async function suppressContact(db: Db, contactId: string | null): Promise<void> {
  if (contactId === null) {
    return;
  }

  await db.wa_contacts.updateMany({
    where: {
      account_id: getWhatsappAccountId(),
      id: contactId,
      is_suppressed: false,
    },
    data: {
      is_suppressed: true,
      suppression_reason: 'undeliverable',
      opt_in: false,
      updated_at: new Date(),
    },
  });
}

async function markRecipientTerminal(
  db: Db,
  recipientId: string,
  status: 'failed' | 'frequency_capped',
  code: string | null,
  message: string | null,
  now: Date,
): Promise<void> {
  await db.wa_campaign_recipients.updateMany({
    where: {
      account_id: getWhatsappAccountId(),
      id: recipientId,
      status: 'queued',
    },
    data: {
      status,
      status_rank: status === 'failed' ? 4 : 6,
      status_at: now,
      claimed_at: null,
      error_code: code,
      error_message: message,
    },
  });
}

async function failCampaignRecipient(
  db: Db,
  input: {
    recipientId: string;
    contactId: string | null;
    attempts: number;
    error: unknown;
    now: Date;
  },
): Promise<void> {
  const attempts = input.attempts + 1;
  const retryable = isRetryableGraphError(input.error);
  const final = !retryable || attempts >= 5;
  const code = final && attempts >= 5 && retryable ? 'WA_MAX_ATTEMPTS' : errorCode(input.error);

  if (isUndeliverable(input.error)) {
    await suppressContact(db, input.contactId);
  }

  await db.wa_campaign_recipients.updateMany({
    where: {
      account_id: getWhatsappAccountId(),
      id: input.recipientId,
      status: 'queued',
    },
    data: {
      status: final ? 'failed' : 'queued',
      ...(final ? { status_rank: 4, status_at: input.now } : {}),
      attempts,
      claimed_at: null,
      error_code: code,
      error_message: errorMessage(input.error),
      ...(final
        ? {}
        : {
            next_attempt_at: new Date(
              input.now.getTime() + retryDelaysMs[Math.min(attempts - 1, 4)]!,
            ),
          }),
    },
  });
}

async function failQueueRow(
  db: Db,
  input: {
    queueId: string;
    contactId: string;
    attempts: number;
    error: unknown;
    now: Date;
  },
): Promise<void> {
  const attempts = input.attempts + 1;
  const retryable = isRetryableGraphError(input.error);
  const final = !retryable || attempts >= 5;
  const code = final && attempts >= 5 && retryable ? 'WA_MAX_ATTEMPTS' : errorCode(input.error);

  if (isUndeliverable(input.error)) {
    await suppressContact(db, input.contactId);
  }

  await db.wa_outbound_queue.updateMany({
    where: {
      account_id: getWhatsappAccountId(),
      id: input.queueId,
      status: 'queued',
    },
    data: {
      status: final ? 'failed' : 'queued',
      attempts,
      claimed_at: null,
      error_code: code,
      error_message: errorMessage(input.error),
      ...(final
        ? {}
        : {
            next_attempt_at: new Date(
              input.now.getTime() + retryDelaysMs[Math.min(attempts - 1, 4)]!,
            ),
          }),
    },
  });
}

export function hasDynamicUrlButton(buttons: unknown): boolean {
  return dynamicUrlButtonIndices(buttons).length > 0;
}

function dynamicUrlButtonIndices(buttons: unknown): number[] {
  if (!Array.isArray(buttons)) {
    return [];
  }

  return buttons.flatMap((button, index) => {
    if (typeof button !== 'object' || button === null) {
      return [];
    }

    const record = button as Record<string, unknown>;

    return record['type'] === 'URL' &&
      typeof record['url'] === 'string' &&
      record['url'].endsWith('{{1}}')
      ? [index]
      : [];
  });
}

function snapshotMatchesTemplate(
  variables: SnapshotVariables,
  variableCount: number,
  buttons: unknown,
): boolean {
  if (variables.body.length < variableCount) {
    return false;
  }

  const indices = new Set(variables.button.map((button) => button.button_index));
  const expected = dynamicUrlButtonIndices(buttons);

  return expected.every((index) => indices.has(index));
}

async function pauseUsageCampaigns(
  db: Db,
  now: Date,
  threshold: number,
  sendsToday: number,
): Promise<number> {
  if (sendsToday < threshold) {
    return 0;
  }

  const result = await db.wa_campaigns.updateMany({
    where: { account_id: getWhatsappAccountId(), status: 'running' },
    data: {
      status: 'paused',
      paused_reason: 'usage_guard',
      paused_at: now,
      updated_at: now,
    },
  });

  return result.count;
}

async function autoResumeUsageCampaigns(db: Db, now: Date, timeZone: string): Promise<void> {
  await db.wa_campaigns.updateMany({
    where: {
      account_id: getWhatsappAccountId(),
      status: 'paused',
      paused_reason: 'usage_guard',
      paused_at: { lt: startOfAccountDay(now, timeZone) },
      target_audience: { is: { is_active: true } },
    },
    data: {
      status: 'running',
      paused_reason: null,
      paused_at: null,
      updated_at: now,
    },
  });
}

async function promoteScheduledCampaigns(
  db: Db,
  now: Date,
  blocked: boolean,
  threshold: number,
  sendsToday: number,
): Promise<number> {
  if (blocked || sendsToday >= threshold) {
    return 0;
  }

  let promoted = 0;
  const accountId = getWhatsappAccountId();

  await db.$transaction(async (transaction) => {
    const due = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "wa_campaigns"
      WHERE "account_id" = ${accountId}::uuid
        AND "status" = 'scheduled'
        AND "scheduled_at" <= ${now}
        AND "audience_id" IN (
          SELECT "id" FROM "wa_audiences"
          WHERE "account_id" = ${accountId}::uuid AND "is_active" = TRUE
        )
      FOR UPDATE SKIP LOCKED
    `;

    for (const campaign of due) {
      const updated = await transaction.wa_campaigns.updateMany({
        where: { id: campaign.id, account_id: accountId, status: 'scheduled' },
        data: {
          status: 'running',
          started_at: now,
          paused_reason: null,
          paused_at: null,
          updated_at: now,
        },
      });

      promoted += updated.count;
    }
  });

  return promoted;
}

async function failStaleClaims(
  db: Db,
  campaignId: string,
  now: Date,
): Promise<number> {
  const staleBefore = new Date(now.getTime() - staleClaimMs);
  const result = await db.wa_campaign_recipients.updateMany({
    where: {
      account_id: getWhatsappAccountId(),
      campaign_id: campaignId,
      status: 'queued',
      claimed_at: { lt: staleBefore },
    },
    data: {
      status: 'failed',
      status_rank: 4,
      status_at: now,
      attempts: { increment: 1 },
      claimed_at: null,
      error_code: 'WA_SEND_UNKNOWN',
      error_message:
        'Send outcome is unknown because the worker stopped mid-send. Check Meta message logs before retrying.',
    },
  });

  return result.count;
}

async function claimRecipient(
  db: Db,
  campaignId: string,
  now: Date,
): Promise<{
  id: string;
  contact_id: string | null;
  phone_e164: string;
  full_name: string | null;
  variables: unknown;
  attempts: number;
  contact: {
    id: string;
    last_sent_at: Date | null;
    last_marketing_sent_at: Date | null;
    unanswered_marketing_count: number;
    is_suppressed: boolean;
    archived_at: Date | null;
  } | null;
} | null> {
  return db.$transaction(async (transaction) => {
    const candidates = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "wa_campaign_recipients"
      WHERE "account_id" = ${getWhatsappAccountId()}::uuid
        AND "campaign_id" = ${campaignId}::uuid
        AND "status" = 'queued'
        AND "next_attempt_at" <= ${now}
        AND "claimed_at" IS NULL
      ORDER BY "queued_at" ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;

    const candidate = candidates[0];

    if (candidate === undefined) {
      return null;
    }

    return transaction.wa_campaign_recipients.update({
      where: { id: candidate.id },
      data: { claimed_at: now },
      select: {
        id: true,
        contact_id: true,
        phone_e164: true,
        full_name: true,
        variables: true,
        attempts: true,
        contact: {
          select: {
            id: true,
            last_sent_at: true,
            last_marketing_sent_at: true,
            unanswered_marketing_count: true,
            is_suppressed: true,
            archived_at: true,
          },
        },
      },
    });
  });
}

async function clearRecipientClaim(db: Db, recipientId: string): Promise<void> {
  await db.wa_campaign_recipients.updateMany({
    where: {
      account_id: getWhatsappAccountId(),
      id: recipientId,
      status: 'queued',
    },
    data: { claimed_at: null },
  });
}

async function completeCampaignIfDone(
  db: Db,
  campaignId: string,
  now: Date,
): Promise<boolean> {
  const accountId = getWhatsappAccountId();
  const queued = await db.wa_campaign_recipients.count({
    where: { account_id: accountId, campaign_id: campaignId, status: 'queued' },
  });

  if (queued > 0) {
    return false;
  }

  const total = await db.wa_campaign_recipients.count({
    where: { account_id: accountId, campaign_id: campaignId },
  });
  const failed = await db.wa_campaign_recipients.count({
    where: { account_id: accountId, campaign_id: campaignId, status: 'failed' },
  });
  const status = total > 0 && failed === total ? 'failed' : 'completed';
  const updated = await db.wa_campaigns.updateMany({
    where: { id: campaignId, account_id: accountId, status: { in: ['running', 'paused'] } },
    data: {
      status,
      completed_at: now,
      updated_at: now,
      paused_reason: null,
      paused_at: null,
    },
  });

  return updated.count > 0;
}

export async function drainCampaigns(
  options: DrainCampaignOptions,
): Promise<DrainCampaignResult> {
  const now = options.now ?? new Date();
  const accountId = getWhatsappAccountId();
  const settings = await getResolvedWhatsappSettings(options.db, accountId);
  const sender = options.sender ?? whatsappSenderFor(settings);

  if (sender === null) {
    return { processed: 0, sent: 0, failed: 0, deferred: 0, paused: 0 };
  }

  if (backoffFor(accountId).until > now.getTime()) {
    return { processed: 0, sent: 0, failed: 0, deferred: 0, paused: 0 };
  }

  const tokenBucket = tokenBucketFor(accountId);
  tokenBucket.configure(settings.send_rate_per_second, settings.send_burst, now.getTime());

  await autoResumeUsageCampaigns(options.db, now, settings.timezone);

  const pausedWithoutQueue = await options.db.wa_campaigns.findMany({
    where: {
      account_id: accountId,
      status: 'paused',
      recipients: { none: { status: 'queued' } },
    },
    select: { id: true },
  });

  for (const campaign of pausedWithoutQueue) {
    await completeCampaignIfDone(options.db, campaign.id, now);
  }

  const health = await latestHealth(options.db, settings.whatsapp_phone_number_id);
  const healthStale =
    health !== null && now.getTime() - health.checked_at.getTime() > healthStaleMs;
  const blocked = health?.is_send_blocked === true || healthStale;

  if (healthStale) {
    options.logger?.warn(
      { job: 'wa-drip', health_checked_at: health.checked_at },
      'WhatsApp number health is stale; skipping campaign sends',
    );
  }

  let sendsToday = await countSendsToday(options.db, now, settings.timezone);
  const cap = dailyCap(settings, health?.messaging_limit_tier ?? null, now);
  const threshold = usageThreshold(cap);
  let paused = await pauseUsageCampaigns(options.db, now, threshold, sendsToday);

  if (sendsToday >= threshold) {
    return { processed: 0, sent: 0, failed: 0, deferred: 0, paused };
  }

  await promoteScheduledCampaigns(options.db, now, blocked, threshold, sendsToday);

  if (blocked) {
    return { processed: 0, sent: 0, failed: 0, deferred: 0, paused };
  }

  let processed = 0;
  let sent = 0;
  let failed = 0;
  let deferred = 0;

  const campaigns = await options.db.wa_campaigns.findMany({
    where: {
      account_id: accountId,
      status: 'running',
      target_audience: { is: { is_active: true } },
    },
    select: { id: true },
    orderBy: { created_at: 'asc' },
  });

  for (const campaign of campaigns) {
    sendsToday = await countSendsToday(options.db, now, settings.timezone);

    if (sendsToday >= threshold) {
      paused += await pauseUsageCampaigns(options.db, now, threshold, sendsToday);
      break;
    }

    if (tokenBucket.available(now.getTime()) < 1) {
      break;
    }

    failed += await failStaleClaims(options.db, campaign.id, now);

    const recipient = await claimRecipient(options.db, campaign.id, now);

    if (recipient === null) {
      await completeCampaignIfDone(options.db, campaign.id, now);
      continue;
    }

    if (!tokenBucket.take(now.getTime())) {
      await clearRecipientClaim(options.db, recipient.id);
      break;
    }

    processed += 1;

    if (
      recipientContactGap(recipient.contact, now, settings.same_number_min_gap_seconds)
    ) {
      await clearRecipientClaim(options.db, recipient.id);
      deferred += 1;
      continue;
    }

    if (recipient.contact?.is_suppressed === true) {
      await markRecipientTerminal(
        options.db,
        recipient.id,
        'failed',
        'CONTACT_SUPPRESSED',
        'This contact opted out.',
        now,
      );
      failed += 1;
      await completeCampaignIfDone(options.db, campaign.id, now);
      continue;
    }

    if (recipient.contact?.archived_at != null) {
      await markRecipientTerminal(
        options.db,
        recipient.id,
        'failed',
        'CONTACT_ARCHIVED',
        'This contact is archived.',
        now,
      );
      failed += 1;
      await completeCampaignIfDone(options.db, campaign.id, now);
      continue;
    }

    const detail = await options.db.wa_campaigns.findFirst({
      where: { id: campaign.id, account_id: accountId },
      include: { template: true },
    });

    if (detail === null || detail.template.status !== 'approved') {
      await markRecipientTerminal(
        options.db,
        recipient.id,
        'failed',
        'TEMPLATE_NOT_APPROVED',
        'This template is not approved by Meta yet.',
        now,
      );
      failed += 1;
      await completeCampaignIfDone(options.db, campaign.id, now);
      continue;
    }

    const marketing = detail.template.category === 'MARKETING';

    if (
      marketing &&
      marketingBlocked(recipient.contact, now, settings.marketing_cap_hours)
    ) {
      await markRecipientTerminal(
        options.db,
        recipient.id,
        'frequency_capped',
        null,
        null,
        now,
      );
      failed += 1;
      await completeCampaignIfDone(options.db, campaign.id, now);
      continue;
    }

    const variables = parseRecipientVariables(recipient.variables);

    if (
      !snapshotMatchesTemplate(
        variables,
        detail.template.variable_count,
        detail.template.buttons,
      )
    ) {
      await markRecipientTerminal(
        options.db,
        recipient.id,
        'failed',
        'TEMPLATE_VARIABLES_MISMATCH',
        'Template variables do not match.',
        now,
      );
      failed += 1;
      await completeCampaignIfDone(options.db, campaign.id, now);
      continue;
    }

    const payload: GraphTemplateSendPayload = {
      to: recipient.phone_e164.replace(/^\+/, ''),
      templateName: detail.template_name,
      language: detail.language,
      components: buildTemplateComponents(variables, detail.template.buttons),
    };
    const body = renderTemplateBody(detail.template.body, variables.body);
    const buttons = resolveTemplateButtons(variables, detail.template.buttons);
    const stillQueued = await options.db.wa_campaign_recipients.findFirst({
      where: { account_id: accountId, id: recipient.id, status: 'queued' },
      select: { id: true },
    });

    if (stillQueued === null) {
      await clearRecipientClaim(options.db, recipient.id);
      continue;
    }

    try {
      const result = await sender.sendTemplate(payload);
      const outcome = await recordCampaignSuccess(options.db, {
        recipientId: recipient.id,
        contactId: recipient.contact_id,
        phone: recipient.phone_e164,
        campaignId: detail.id,
        templateId: detail.template_id,
        body,
        buttons,
        wamid: result.messageId,
        now,
      });

      if (outcome.recorded) {
        sent += 1;
        sendsToday += 1;
        clearRateLimitBackoff(accountId);

        if (outcome.conversationId !== null) {
          publishWhatsappInboxEvent({
            account_id: accountId,
            conversation_id: outcome.conversationId,
            scope: 'inbox',
          });
        }
      }
    } catch (error) {
      if (isRateLimit(error)) {
        await clearRecipientClaim(options.db, recipient.id);
        applyRateLimitBackoff(accountId, now);
        break;
      }

      await failCampaignRecipient(options.db, {
        recipientId: recipient.id,
        contactId: recipient.contact_id,
        attempts: recipient.attempts,
        error,
        now,
      });
      failed += 1;
    }

    await completeCampaignIfDone(options.db, campaign.id, now);
  }

  options.logger?.info(
    { job: 'wa-drip', processed, sent, failed, deferred, paused },
    'WhatsApp campaign drip tick',
  );

  return { processed, sent, failed, deferred, paused };
}

async function claimQueueRow(
  db: Db,
  now: Date,
): Promise<{
  id: string;
  conversation_id: string;
  contact_id: string;
  template_id: string | null;
  variables: unknown;
  attempts: number;
  contact: { phone_e164: string; is_suppressed: boolean };
  template: {
    id: string;
    name: string;
    language: string;
    category: string;
    body: string;
    status: string;
    buttons: unknown;
    variable_count: number;
  } | null;
} | null> {
  return db.$transaction(async (transaction) => {
    const staleBefore = new Date(now.getTime() - staleClaimMs);
    const candidates = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "wa_outbound_queue"
      WHERE "account_id" = ${getWhatsappAccountId()}::uuid
        AND "status" = 'queued'
        AND "next_attempt_at" <= ${now}
        AND ("claimed_at" IS NULL OR "claimed_at" < ${staleBefore})
      ORDER BY "queued_at" ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;

    const candidate = candidates[0];

    if (candidate === undefined) {
      return null;
    }

    return transaction.wa_outbound_queue.update({
      where: { id: candidate.id },
      data: { claimed_at: now },
      select: {
        id: true,
        conversation_id: true,
        contact_id: true,
        template_id: true,
        variables: true,
        attempts: true,
        contact: { select: { phone_e164: true, is_suppressed: true } },
        template: {
          select: {
            id: true,
            name: true,
            language: true,
            category: true,
            body: true,
            status: true,
            buttons: true,
            variable_count: true,
          },
        },
      },
    });
  });
}

async function clearQueueClaim(db: Db, queueId: string): Promise<void> {
  await db.wa_outbound_queue.updateMany({
    where: { account_id: getWhatsappAccountId(), id: queueId, status: 'queued' },
    data: { claimed_at: null },
  });
}

async function markQueueTerminal(
  db: Db,
  queueId: string,
  code: string,
  message: string,
): Promise<void> {
  await db.wa_outbound_queue.updateMany({
    where: { account_id: getWhatsappAccountId(), id: queueId, status: 'queued' },
    data: { status: 'failed', claimed_at: null, error_code: code, error_message: message },
  });
}

export async function drainQueue(options: DrainQueueOptions): Promise<DrainQueueResult> {
  const now = options.now ?? new Date();
  const accountId = getWhatsappAccountId();
  const settings = await getResolvedWhatsappSettings(options.db, accountId);
  const sender = options.sender ?? whatsappSenderFor(settings);

  if (sender === null) {
    return { processed: 0, sent: 0, failed: 0, deferred: 0 };
  }

  if (backoffFor(accountId).until > now.getTime()) {
    return { processed: 0, sent: 0, failed: 0, deferred: 0 };
  }

  const tokenBucket = tokenBucketFor(accountId);
  tokenBucket.configure(settings.send_rate_per_second, settings.send_burst, now.getTime());

  let processed = 0;
  let sent = 0;
  let failed = 0;

  while (tokenBucket.available(now.getTime()) > 0) {
    const row = await claimQueueRow(options.db, now);

    if (row === null) {
      break;
    }

    if (!tokenBucket.take(now.getTime())) {
      await clearQueueClaim(options.db, row.id);
      break;
    }

    processed += 1;

    if (row.template === null || row.template.status !== 'approved') {
      await markQueueTerminal(
        options.db,
        row.id,
        'TEMPLATE_NOT_APPROVED',
        'This template is not approved by Meta yet.',
      );
      failed += 1;
      continue;
    }

    const variables = parseRecipientVariables(row.variables);

    if (
      !snapshotMatchesTemplate(variables, row.template.variable_count, row.template.buttons)
    ) {
      await markQueueTerminal(
        options.db,
        row.id,
        'TEMPLATE_VARIABLES_MISMATCH',
        'Template variables do not match.',
      );
      failed += 1;
      continue;
    }

    const payload: GraphTemplateSendPayload = {
      to: row.contact.phone_e164.replace(/^\+/, ''),
      templateName: row.template.name,
      language: row.template.language,
      components: buildTemplateComponents(variables, row.template.buttons),
    };
    const body = renderTemplateBody(row.template.body, variables.body);
    const buttons = resolveTemplateButtons(variables, row.template.buttons);

    try {
      const result = await sender.sendTemplate(payload);
      const recorded = await recordQueueSuccess(options.db, {
        queueId: row.id,
        conversationId: row.conversation_id,
        contactId: row.contact_id,
        phone: row.contact.phone_e164,
        templateId: row.template.id,
        body,
        buttons,
        wamid: result.messageId,
        now,
      });

      if (recorded) {
        sent += 1;
        clearRateLimitBackoff(accountId);
        publishWhatsappInboxEvent({
          account_id: accountId,
          conversation_id: row.conversation_id,
          scope: 'inbox',
        });
      }
    } catch (error) {
      if (isRateLimit(error)) {
        await clearQueueClaim(options.db, row.id);
        applyRateLimitBackoff(accountId, now);
        break;
      }

      await failQueueRow(options.db, {
        queueId: row.id,
        contactId: row.contact_id,
        attempts: row.attempts,
        error,
        now,
      });
      failed += 1;
    }
  }

  options.logger?.info(
    { job: 'wa-outbound-queue', processed, sent, failed, deferred: 0 },
    'WhatsApp outbound queue tick',
  );

  return { processed, sent, failed, deferred: 0 };
}

