import type {
  WhatsappCampaign,
  WhatsappCampaignAction,
  WhatsappCampaignAudience,
  WhatsappCampaignCreate,
  WhatsappCampaignDetail,
  WhatsappCampaignListQuery,
  WhatsappCampaignListResponse,
  WhatsappCampaignPreview,
  WhatsappCampaignPreviewResponse,
  WhatsappCampaignTotals,
  WhatsappNumberHealth,
  WhatsappNumberHealthCheck,
  WhatsappRecipient,
  WhatsappRecipientListQuery,
  WhatsappRecipientListResponse,
  WhatsappSummary,
} from '@rbm/contracts';
import { whatsappTemplateButtonSchema } from '@rbm/contracts';
import type { Logger } from 'pino';
import type { z } from 'zod';

import type { Prisma } from '../../generated/prisma/client.js';
import type { Db } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';
import { getWhatsappAccountId } from './account-context.js';
import { getWhatsappAudienceId } from './audience-context.js';
import { assertActiveWhatsappAudience } from './audiences.js';
import { countSendsToday, dailyCap } from './broadcast.js';
import { healthStaleMs, syncNumberHealth } from './health.js';
import { getResolvedWhatsappSettings, type ResolvedWhatsappSettings } from './settings.js';

type Transaction = Prisma.TransactionClient;
type CampaignRow = Awaited<ReturnType<Db['wa_campaigns']['findUnique']>>;
type RecipientRow = Awaited<ReturnType<Db['wa_campaign_recipients']['findMany']>>[number];
type TemplateRow = Awaited<ReturnType<Db['wa_templates']['findUnique']>>;
type HealthRow = Awaited<ReturnType<Db['wa_number_health']['findFirst']>>;
type AudienceRow = {
  id: string | null;
  phone_e164: string;
  full_name: string | null;
  email: string | null;
  city: string | null;
  tags: string[];
  attributes: Prisma.JsonValue;
  opt_in: boolean;
  opt_in_source: string | null;
  is_suppressed: boolean;
  last_marketing_sent_at: Date | null;
  unanswered_marketing_count: number;
};
type TemplateButton = z.infer<typeof whatsappTemplateButtonSchema>;
type AudienceCounts = {
  total: number;
  suppressed_excluded: number;
  frequency_capped: number;
  ignored_excluded: number;
  non_opt_in: number;
  eligible: AudienceRow[];
};
type SendContext = {
  now: Date;
  settings: ResolvedWhatsappSettings;
  sendsToday: number;
  dailyCap: number;
  usageThreshold: number;
  isSendBlocked: boolean;
  qualityRating: string | null;
  messagingLimitTier: string | null;
  healthCheckedAt: Date | null;
};
type TotalsMap = Map<string, WhatsappCampaignTotals>;
type RepliedMap = Map<string, number>;

const activeContactWhere = { archived_at: null };
const knownContactFields = new Set(['full_name', 'city', 'email']);
const campaignStaleMs = 10 * 60 * 1000;

function iso(value: Date | null | undefined): string | null {
  return value?.toISOString() ?? null;
}

function lowerTags(tags: string[] | undefined): string[] {
  return [...new Set((tags ?? []).map((tag) => tag.trim().toLowerCase()).filter(Boolean))];
}

function normalizeAudience(audience: WhatsappCampaignAudience): WhatsappCampaignAudience {
  switch (audience.type) {
    case 'all':
      return { type: 'all' };
    case 'tag':
      return { type: 'tag', tag: audience.tag.trim().toLowerCase() };
    case 'phones':
      return {
        type: 'phones',
        phones: [...new Set(audience.phones)],
        ...(audience.tag !== undefined ? { tag: audience.tag.trim().toLowerCase() } : {}),
      };
    case 'filter':
      return {
        type: 'filter',
        ...(audience.opt_in !== undefined ? { opt_in: audience.opt_in } : {}),
        ...(audience.tags !== undefined && audience.tags.length > 0
          ? { tags: lowerTags(audience.tags) }
          : {}),
      };
  }
}

function istPastedTag(now: Date): string {
  const shifted = new Date(now.getTime() + 330 * 60 * 1000);
  const value = shifted.toISOString();

  return `pasted-${value.slice(0, 10)}-${value.slice(11, 13)}${value.slice(14, 16)}`;
}

function templateButtons(template: NonNullable<TemplateRow>): TemplateButton[] {
  if (!Array.isArray(template.buttons)) {
    return [];
  }

  return template.buttons.flatMap((button) => {
    const parsed = whatsappTemplateButtonSchema.safeParse(button);

    return parsed.success ? [parsed.data] : [];
  });
}

function hasMediaHeader(template: NonNullable<TemplateRow>): boolean {
  const header = template.header;

  if (typeof header !== 'object' || header === null || Array.isArray(header)) {
    return header !== null;
  }

  return !('type' in header) || header.type !== 'text';
}

function isDynamicUrl(button: TemplateButton): boolean {
  return button.type === 'URL' && button.url.trim().endsWith('{{1}}');
}

function attributeHasKey(attributes: Prisma.JsonValue, field: string): boolean {
  return (
    typeof attributes === 'object' &&
    attributes !== null &&
    !Array.isArray(attributes) &&
    Object.prototype.hasOwnProperty.call(attributes, field)
  );
}

function contactHasField(rows: AudienceRow[], field: string): boolean {
  if (knownContactFields.has(field)) {
    return true;
  }

  return rows.some((row) => attributeHasKey(row.attributes, field));
}

function fieldValue(row: AudienceRow, field: string): string {
  if (field === 'full_name') {
    return row.full_name ?? '';
  }

  if (field === 'city') {
    return row.city ?? '';
  }

  if (field === 'email') {
    return row.email ?? '';
  }

  if (
    typeof row.attributes === 'object' &&
    row.attributes !== null &&
    !Array.isArray(row.attributes)
  ) {
    const value = row.attributes[field];

    if (typeof value === 'string') {
      return value;
    }

    if (value !== undefined && value !== null) {
      return String(value);
    }
  }

  return '';
}

function validateTemplate(template: TemplateRow): asserts template is NonNullable<TemplateRow> {
  if (template === null || template.status !== 'approved') {
    throw new ApiError(
      'TEMPLATE_NOT_APPROVED',
      'Choose an approved WhatsApp template before creating a campaign.',
    );
  }

  if (hasMediaHeader(template)) {
    throw new ApiError(
      'MEDIA_TEMPLATE_UNSUPPORTED',
      'Templates with image or video headers are not supported yet.',
    );
  }
}

async function validateLatestCampaignTemplate(
  transaction: Transaction,
  template: NonNullable<TemplateRow>,
): Promise<void> {
  const pending = await transaction.wa_templates.findFirst({
    where: {
      account_id: template.account_id,
      name: template.name,
      language: template.language,
      status: 'pending',
      version: { gt: template.version },
    },
    orderBy: { version: 'desc' },
    select: { version: true },
  });

  if (pending !== null) {
    throw new ApiError(
      'TEMPLATE_NOT_APPROVED',
      `Version ${pending.version} of this template is waiting for Meta review. Wait for approval before creating a campaign.`,
    );
  }
}

function validateMappings(
  input: WhatsappCampaignCreate,
  template: NonNullable<TemplateRow>,
  rows: AudienceRow[],
): TemplateButton[] {
  const positions = new Set(input.variables.map((variable) => variable.position));

  if (input.variables.length !== template.variable_count) {
    throw new ApiError(
      'TEMPLATE_VARIABLES_MISMATCH',
      'Map every template body variable exactly once.',
    );
  }

  for (let position = 1; position <= template.variable_count; position += 1) {
    if (!positions.has(position)) {
      throw new ApiError(
        'TEMPLATE_VARIABLES_MISMATCH',
        `Template body variable {{${position}}} has no value.`,
      );
    }
  }

  for (const variable of input.variables) {
    if (variable.source === 'field' && !contactHasField(rows, variable.field)) {
      throw new ApiError(
        'TEMPLATE_VARIABLES_MISMATCH',
        `The contact field "${variable.field}" does not exist in this audience.`,
      );
    }
  }

  const buttons = templateButtons(template);
  const mappings = new Map(
    input.button_variables.map((variable) => [variable.button_index, variable]),
  );

  for (const [index] of mappings) {
    const button = buttons[index];

    if (button === undefined || button.type !== 'URL' || !isDynamicUrl(button)) {
      throw new ApiError(
        'TEMPLATE_VARIABLES_MISMATCH',
        `Button variable ${index} does not target a dynamic URL button.`,
      );
    }
  }

  buttons.forEach((button, index) => {
    if (button.type === 'URL' && isDynamicUrl(button) && !mappings.has(index)) {
      throw new ApiError(
        'TEMPLATE_VARIABLES_MISMATCH',
        `Dynamic URL button "${button.text}" needs a value.`,
      );
    }
  });

  return buttons;
}

async function resolveAudience(
  transaction: Transaction,
  audience: WhatsappCampaignAudience,
  now: Date,
  createPhoneContacts: boolean,
): Promise<AudienceRow[]> {
  const accountId = getWhatsappAccountId();
  const campaignAudienceId = getWhatsappAudienceId();
  if (audience.type === 'phones') {
    const phones = [...new Set(audience.phones)];
    const tag = audience.tag?.trim().toLowerCase() ?? istPastedTag(now);
    const existingContacts = await transaction.wa_contacts.findMany({
      where: { account_id: accountId, phone_e164: { in: phones } },
      select: { id: true, phone_e164: true, audience_id: true },
    });
    const existingByPhone = new Map(existingContacts.map((row) => [row.phone_e164, row]));
    const targetPhones = phones.filter((phone) => {
      const existing = existingByPhone.get(phone);

      return existing === undefined || existing.audience_id === campaignAudienceId;
    });
    const missingPhones = targetPhones.filter((phone) => !existingByPhone.has(phone));

    if (createPhoneContacts && missingPhones.length > 0) {
      await transaction.wa_tags.createMany({
        data: [{ account_id: accountId, tag }],
        skipDuplicates: true,
      });
      await transaction.wa_contacts.createMany({
        data: missingPhones.map((phone) => ({
          account_id: accountId,
          audience_id: campaignAudienceId,
          phone_e164: phone,
          opt_in: true,
          opt_in_source: 'manual',
          tags: [tag],
        })),
        skipDuplicates: true,
      });
    }

    const rows = await transaction.wa_contacts.findMany({
      where: {
        account_id: accountId,
        audience_id: campaignAudienceId,
        phone_e164: { in: targetPhones },
      },
      select: {
        id: true,
        phone_e164: true,
        full_name: true,
        email: true,
        city: true,
        tags: true,
        attributes: true,
        opt_in: true,
        opt_in_source: true,
        is_suppressed: true,
        last_marketing_sent_at: true,
        unanswered_marketing_count: true,
      },
    });
    const byPhone = new Map(rows.map((row) => [row.phone_e164, row]));

    if (createPhoneContacts) {
      return rows;
    }

    return targetPhones.map(
      (phone) =>
        byPhone.get(phone) ?? {
          id: null,
          phone_e164: phone,
          full_name: null,
          email: null,
          city: null,
          tags: [],
          attributes: {},
          opt_in: true,
          opt_in_source: 'manual',
          is_suppressed: false,
          last_marketing_sent_at: null,
          unanswered_marketing_count: 0,
        },
    );
  }

  const where =
    audience.type === 'all'
      ? { ...activeContactWhere, account_id: accountId, audience_id: campaignAudienceId }
      : audience.type === 'tag'
        ? {
            ...activeContactWhere,
            account_id: accountId,
            audience_id: campaignAudienceId,
            tags: { has: audience.tag.trim().toLowerCase() },
          }
        : {
            ...activeContactWhere,
            account_id: accountId,
            audience_id: campaignAudienceId,
            ...(audience.opt_in !== undefined ? { opt_in: audience.opt_in } : {}),
            ...(audience.tags !== undefined && audience.tags.length > 0
              ? { tags: { hasSome: lowerTags(audience.tags) } }
              : {}),
          };

  return transaction.wa_contacts.findMany({
    where,
    orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      phone_e164: true,
      full_name: true,
      email: true,
      city: true,
      tags: true,
      attributes: true,
      opt_in: true,
      opt_in_source: true,
      is_suppressed: true,
      last_marketing_sent_at: true,
      unanswered_marketing_count: true,
    },
  });
}

function countAudience(
  rows: AudienceRow[],
  template: NonNullable<TemplateRow>,
  includeNonOptIn: boolean,
  marketingCapHours: number,
  now: Date,
): AudienceCounts {
  const marketing = template.category === 'MARKETING';
  const marketingThreshold = new Date(now.getTime() - marketingCapHours * 60 * 60 * 1000);
  let suppressedExcluded = 0;
  let frequencyCapped = 0;
  let ignoredExcluded = 0;
  let nonOptIn = 0;
  const eligible: AudienceRow[] = [];

  for (const row of rows) {
    if (row.is_suppressed) {
      suppressedExcluded += 1;
      continue;
    }

    if (marketing && row.unanswered_marketing_count >= 5) {
      ignoredExcluded += 1;
      continue;
    }

    if (
      marketing &&
      row.last_marketing_sent_at !== null &&
      row.last_marketing_sent_at >= marketingThreshold
    ) {
      frequencyCapped += 1;
      continue;
    }

    if (!row.opt_in) {
      nonOptIn += 1;

      if (!includeNonOptIn) {
        continue;
      }
    }

    eligible.push(row);
  }

  return {
    total: rows.length,
    suppressed_excluded: suppressedExcluded,
    frequency_capped: frequencyCapped,
    ignored_excluded: ignoredExcluded,
    non_opt_in: nonOptIn,
    eligible,
  };
}

function snapshotVariables(
  input: WhatsappCampaignCreate,
  template: NonNullable<TemplateRow>,
  row: AudienceRow,
): { body: string[]; button: Array<{ button_index: number; value: string }> } {
  const body = Array.from({ length: template.variable_count }, (_, index) => {
    const mapping = input.variables.find((variable) => variable.position === index + 1);

    if (mapping === undefined) {
      return '';
    }

    return mapping.source === 'fixed' ? mapping.value : fieldValue(row, mapping.field);
  });

  return {
    body,
    button: input.button_variables.map((variable) => ({
      button_index: variable.button_index,
      value: variable.value,
    })),
  };
}

function storedVariableMapping(input: WhatsappCampaignCreate): Prisma.InputJsonValue {
  return [
    ...[...input.variables]
      .sort((left, right) => left.position - right.position)
      .map((variable) =>
        variable.source === 'fixed'
          ? {
              kind: 'body',
              position: variable.position,
              source: 'fixed',
              value: variable.value,
            }
          : {
              kind: 'body',
              position: variable.position,
              source: 'field',
              field: variable.field,
            },
      ),
    ...input.button_variables.map((variable) => ({
      kind: 'button',
      button_index: variable.button_index,
      value: variable.value,
    })),
  ] as unknown as Prisma.InputJsonValue;
}

async function sendContext(db: Db, now: Date): Promise<SendContext> {
  const accountId = getWhatsappAccountId();
  const settings = await getResolvedWhatsappSettings(db, accountId);
  const sendsToday = await countSendsToday(db, now, settings.timezone);
  const health =
    settings.whatsapp_phone_number_id === null
      ? null
      : await db.wa_number_health.findFirst({
          where: {
            account_id: accountId,
            phone_number_id: settings.whatsapp_phone_number_id,
          },
          orderBy: { checked_at: 'desc' },
          select: {
            quality_rating: true,
            messaging_limit_tier: true,
            is_send_blocked: true,
            checked_at: true,
          },
        });
  const cap = dailyCap(settings, health?.messaging_limit_tier ?? null, now);

  return {
    now,
    settings,
    sendsToday,
    dailyCap: cap,
    usageThreshold: cap * 0.75,
    isSendBlocked: health?.is_send_blocked ?? false,
    qualityRating: health?.quality_rating ?? null,
    messagingLimitTier: health?.messaging_limit_tier ?? null,
    healthCheckedAt: health?.checked_at ?? null,
  };
}

function waitingReason(
  row: NonNullable<CampaignRow>,
  context: SendContext,
): 'quality_guard' | 'usage_guard' | null {
  if (row.status !== 'scheduled' || row.scheduled_at === null || row.scheduled_at > context.now) {
    return null;
  }

  if (context.isSendBlocked) {
    return 'quality_guard';
  }

  return context.sendsToday >= context.usageThreshold ? 'usage_guard' : null;
}

function emptyTotals(): WhatsappCampaignTotals {
  return {
    queued: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
    cancelled: 0,
    frequency_capped: 0,
    replied: 0,
  };
}

function toCampaign(
  row: NonNullable<CampaignRow>,
  totals: WhatsappCampaignTotals,
  context: SendContext,
): WhatsappCampaign {
  return {
    campaign_id: row.id,
    audience_id: row.audience_id,
    name: row.name,
    status: row.status as WhatsappCampaign['status'],
    template_id: row.template_id,
    template_name: row.template_name,
    language: row.language,
    scheduled_at: iso(row.scheduled_at),
    started_at: iso(row.started_at),
    completed_at: iso(row.completed_at),
    paused_reason: row.paused_reason as WhatsappCampaign['paused_reason'],
    paused_at: iso(row.paused_at),
    waiting_reason: waitingReason(row, context),
    retry_count: row.retry_count,
    totals,
    audience_preview: {
      total: row.audience_total,
      suppressed_excluded: row.suppressed_excluded,
      frequency_capped: row.frequency_capped_excluded,
      ignored_excluded: row.ignored_excluded,
      non_opt_in: row.non_opt_in_included,
    },
  };
}

function toCampaignDetail(
  row: NonNullable<CampaignRow>,
  totals: WhatsappCampaignTotals,
  context: SendContext,
  webhookEventsReceived: boolean,
): WhatsappCampaignDetail {
  return {
    ...toCampaign(row, totals, context),
    audience: row.audience as unknown as WhatsappCampaignAudience,
    include_non_opt_in: row.include_non_opt_in,
    webhook_events_received: webhookEventsReceived,
  };
}

async function totalsForCampaigns(
  db: Db,
  campaignIds: string[],
): Promise<{ totals: TotalsMap; replied: RepliedMap }> {
  const totals = new Map<string, WhatsappCampaignTotals>();
  const replied = new Map<string, number>();

  if (campaignIds.length === 0) {
    return { totals, replied };
  }

  const [statusGroups, repliedGroups] = await Promise.all([
    db.wa_campaign_recipients.groupBy({
      by: ['campaign_id', 'status'],
      where: { account_id: getWhatsappAccountId(), campaign_id: { in: campaignIds } },
      _count: { _all: true },
    }),
    db.wa_campaign_recipients.groupBy({
      by: ['campaign_id'],
      where: {
        account_id: getWhatsappAccountId(),
        campaign_id: { in: campaignIds },
        replied: true,
      },
      _count: { _all: true },
    }),
  ]);

  for (const campaignId of campaignIds) {
    totals.set(campaignId, emptyTotals());
  }

  for (const group of statusGroups) {
    const current = totals.get(group.campaign_id);

    if (current === undefined) {
      continue;
    }

    const key = group.status as keyof WhatsappCampaignTotals;

    if (key in current) {
      current[key] = group._count._all;
    }
  }

  for (const group of repliedGroups) {
    replied.set(group.campaign_id, group._count._all);

    const current = totals.get(group.campaign_id);

    if (current !== undefined) {
      current.replied = group._count._all;
    }
  }

  return { totals, replied };
}

async function campaignRow(db: Db, campaignId: string): Promise<NonNullable<CampaignRow>> {
  const row = await db.wa_campaigns.findFirst({
    where: { id: campaignId, account_id: getWhatsappAccountId() },
  });

  if (row === null) {
    throw new ApiError('CAMPAIGN_NOT_FOUND', 'Campaign not found.');
  }

  return row;
}

export async function createWhatsappCampaign(
  db: Db,
  input: WhatsappCampaignCreate,
): Promise<WhatsappCampaignDetail> {
  const accountId = getWhatsappAccountId();
  const audienceId = getWhatsappAudienceId();
  const now = new Date();
  const audience = normalizeAudience(input.audience);

  await assertActiveWhatsappAudience(db, accountId, audienceId);

  const campaignId = await db.$transaction(
    async (transaction) => {
      const template = await transaction.wa_templates.findFirst({
        where: { id: input.template_id, account_id: accountId, audience_id: audienceId },
      });
      validateTemplate(template);
      await validateLatestCampaignTemplate(transaction, template);

      const rows = await resolveAudience(transaction, audience, now, true);
      validateMappings(input, template, rows);

      const settings = await getResolvedWhatsappSettings(
        transaction as unknown as Db,
        accountId,
      );
      const health =
        settings.whatsapp_phone_number_id === null
          ? null
          : await transaction.wa_number_health.findFirst({
              where: {
                account_id: accountId,
                phone_number_id: settings.whatsapp_phone_number_id,
              },
              orderBy: { checked_at: 'desc' },
              select: { is_send_blocked: true },
            });

      if (health?.is_send_blocked === true) {
        throw new ApiError(
          'SEND_BLOCKED',
          'Sending is blocked because number quality is not GREEN.',
        );
      }

      const counts = countAudience(
        rows,
        template,
        input.include_non_opt_in,
        settings.marketing_cap_hours,
        now,
      );

      if (counts.non_opt_in > 0 && !input.include_non_opt_in) {
        throw new ApiError(
          'NON_OPT_IN_NOT_ACKNOWLEDGED',
          'Confirm you want to message contacts without opt-in.',
        );
      }

      const campaign = await transaction.wa_campaigns.create({
        data: {
          account_id: accountId,
          audience_id: audienceId,
          name: input.name,
          template_id: template.id,
          template_name: template.name,
          language: template.language,
          variable_mapping: storedVariableMapping(input),
          audience: audience as unknown as Prisma.InputJsonValue,
          audience_total: counts.total,
          suppressed_excluded: counts.suppressed_excluded,
          frequency_capped_excluded: counts.frequency_capped,
          ignored_excluded: counts.ignored_excluded,
          non_opt_in_included: counts.non_opt_in,
          include_non_opt_in: input.include_non_opt_in,
          status: input.scheduled_at !== undefined ? 'scheduled' : 'draft',
          scheduled_at: input.scheduled_at !== undefined ? new Date(input.scheduled_at) : null,
          updated_at: now,
        },
      });

      if (counts.eligible.length > 0) {
        await transaction.wa_campaign_recipients.createMany({
          data: counts.eligible.map((row) => ({
            account_id: accountId,
            campaign_id: campaign.id,
            contact_id: row.id,
            phone_e164: row.phone_e164,
            full_name: row.full_name,
            variables: snapshotVariables(input, template, row) as unknown as Prisma.InputJsonValue,
            next_attempt_at: now,
            queued_at: now,
          })),
        });
      }

      return campaign.id;
    },
    { timeout: 30_000 },
  );

  return getWhatsappCampaign(db, campaignId);
}

export async function previewWhatsappCampaign(
  db: Db,
  input: WhatsappCampaignPreview,
): Promise<WhatsappCampaignPreviewResponse> {
  const accountId = getWhatsappAccountId();
  const audienceId = getWhatsappAudienceId();
  const now = new Date();
  const audience = normalizeAudience(input.audience);

  await assertActiveWhatsappAudience(db, accountId, audienceId);

  return db.$transaction(async (transaction) => {
    const template = await transaction.wa_templates.findFirst({
      where: { id: input.template_id, account_id: accountId, audience_id: audienceId },
    });
    validateTemplate(template);
    await validateLatestCampaignTemplate(transaction, template);

    const rows = await resolveAudience(transaction, audience, now, false);
    const settings = await getResolvedWhatsappSettings(
      transaction as unknown as Db,
      accountId,
    );
    const counts = countAudience(
      rows,
      template,
      input.include_non_opt_in,
      settings.marketing_cap_hours,
      now,
    );

    return {
      audience_preview: {
        total: counts.total,
        suppressed_excluded: counts.suppressed_excluded,
        frequency_capped: counts.frequency_capped,
        ignored_excluded: counts.ignored_excluded,
        non_opt_in: counts.non_opt_in,
      },
    };
  });
}

export async function getWhatsappCampaign(
  db: Db,
  campaignId: string,
): Promise<WhatsappCampaignDetail> {
  const context = await sendContext(db, new Date());
  const row = await campaignRow(db, campaignId);
  const [{ totals }, webhookConfirmed] = await Promise.all([
    totalsForCampaigns(db, [campaignId]),
    db.wa_campaign_recipients.findFirst({
      where: {
        account_id: getWhatsappAccountId(),
        campaign_id: campaignId,
        OR: [
          { status_rank: { in: [2, 3] } },
          { status_rank: 4, wamid: { not: null } },
          { replied: true },
        ],
      },
      select: { id: true },
    }),
  ]);

  return toCampaignDetail(
    row,
    totals.get(campaignId) ?? emptyTotals(),
    context,
    webhookConfirmed !== null,
  );
}

export async function listWhatsappCampaigns(
  db: Db,
  query: WhatsappCampaignListQuery,
): Promise<WhatsappCampaignListResponse> {
  const createdRange = {
    ...(query.created_from !== undefined ? { gte: new Date(query.created_from) } : {}),
    ...(query.created_to !== undefined ? { lte: new Date(query.created_to) } : {}),
  };
  const scheduledRange = {
    ...(query.scheduled_from !== undefined ? { gte: new Date(query.scheduled_from) } : {}),
    ...(query.scheduled_to !== undefined ? { lte: new Date(query.scheduled_to) } : {}),
  };
  const where = {
    account_id: getWhatsappAccountId(),
    audience_id: getWhatsappAudienceId(),
    ...(query.status !== undefined ? { status: query.status } : {}),
    ...(query.q !== undefined ? { name: { contains: query.q, mode: 'insensitive' as const } } : {}),
    ...(Object.keys(createdRange).length > 0 ? { created_at: createdRange } : {}),
    ...(Object.keys(scheduledRange).length > 0 ? { scheduled_at: scheduledRange } : {}),
  };

  const [total, rows, context] = await Promise.all([
    db.wa_campaigns.count({ where }),
    db.wa_campaigns.findMany({
      where,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
    sendContext(db, new Date()),
  ]);
  const campaignIds = rows.map((row) => row.id);
  const { totals } = await totalsForCampaigns(db, campaignIds);

  return {
    items: rows.map((row) => toCampaign(row, totals.get(row.id) ?? emptyTotals(), context)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      total_pages: Math.ceil(total / query.limit),
    },
  };
}

function assertTransition(
  current: string,
  allowed: string[],
  action: WhatsappCampaignAction['action'],
): void {
  if (!allowed.includes(current)) {
    throw new ApiError(
      'CAMPAIGN_INVALID_TRANSITION',
      `Cannot ${action.replaceAll('_', ' ')} a campaign that is ${current}.`,
    );
  }
}

function assertSendAllowed(context: SendContext): void {
  if (context.isSendBlocked) {
    throw new ApiError('SEND_BLOCKED', 'Sending is blocked because number quality is not GREEN.');
  }

  if (context.sendsToday >= context.usageThreshold) {
    throw new ApiError(
      'DAILY_LIMIT_REACHED',
      'The daily sending limit is at least 75% used. Try again after 00:00 IST.',
    );
  }
}

function actionScheduleDate(input: WhatsappCampaignAction, now: Date): Date {
  if (!('scheduled_at' in input)) {
    throw ApiError.validation([{ field: 'scheduled_at', issue: 'is required' }]);
  }

  const value = new Date(input.scheduled_at);

  if (value.getTime() <= now.getTime()) {
    throw ApiError.validation([{ field: 'scheduled_at', issue: 'must be in the future' }]);
  }

  return value;
}

export async function actOnWhatsappCampaign(
  db: Db,
  campaignId: string,
  input: WhatsappCampaignAction,
): Promise<WhatsappCampaignDetail> {
  const accountId = getWhatsappAccountId();
  const now = new Date();
  const context = await sendContext(db, now);

  await db.$transaction(async (transaction) => {
    const locked = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "wa_campaigns"
      WHERE "id" = ${campaignId}::uuid AND "account_id" = ${accountId}::uuid
      FOR UPDATE
    `;

    if (locked.length === 0) {
      throw new ApiError('CAMPAIGN_NOT_FOUND', 'Campaign not found.');
    }

    const campaign = await transaction.wa_campaigns.findFirst({
      where: { id: campaignId, account_id: accountId },
    });

    if (campaign === null) {
      throw new ApiError('CAMPAIGN_NOT_FOUND', 'Campaign not found.');
    }

    if (
      input.action === 'start' ||
      input.action === 'resume' ||
      input.action === 'retry_failed'
    ) {
      await assertActiveWhatsappAudience(transaction, accountId, campaign.audience_id);
    }

    const status = campaign.status;

    switch (input.action) {
      case 'start': {
        assertTransition(status, ['draft'], input.action);
        assertSendAllowed(context);
        const scheduledAt = actionScheduleDate(input, now);

        await transaction.wa_campaigns.update({
          where: { id: campaignId },
          data: {
            status: 'scheduled',
            scheduled_at: scheduledAt,
            paused_reason: null,
            paused_at: null,
            updated_at: now,
          },
        });
        return;
      }
      case 'reschedule': {
        assertTransition(status, ['scheduled'], input.action);
        const scheduledAt = actionScheduleDate(input, now);

        await transaction.wa_campaigns.update({
          where: { id: campaignId },
          data: { scheduled_at: scheduledAt, updated_at: now },
        });
        return;
      }
      case 'unschedule': {
        assertTransition(status, ['scheduled'], input.action);

        await transaction.wa_campaigns.update({
          where: { id: campaignId },
          data: { status: 'draft', scheduled_at: null, updated_at: now },
        });
        return;
      }
      case 'pause': {
        assertTransition(status, ['running'], input.action);

        await transaction.wa_campaigns.update({
          where: { id: campaignId },
          data: {
            status: 'paused',
            paused_reason: 'operator',
            paused_at: now,
            updated_at: now,
          },
        });
        return;
      }
      case 'resume': {
        assertTransition(status, ['paused'], input.action);
        assertSendAllowed(context);

        await transaction.wa_campaigns.update({
          where: { id: campaignId },
          data: {
            status: 'running',
            paused_reason: null,
            paused_at: null,
            updated_at: now,
          },
        });
        return;
      }
      case 'cancel': {
        assertTransition(status, ['scheduled', 'running', 'paused'], input.action);

        await transaction.wa_campaign_recipients.updateMany({
          where: { account_id: accountId, campaign_id: campaignId, status: 'queued' },
          data: {
            status: 'cancelled',
            status_rank: 5,
            status_at: now,
            claimed_at: null,
            error_code: 'CAMPAIGN_CANCELLED',
            error_message: null,
          },
        });
        await transaction.wa_campaigns.update({
          where: { id: campaignId },
          data: { status: 'cancelled', cancelled_at: now, updated_at: now },
        });
        return;
      }
      case 'retry_failed': {
        assertTransition(status, ['running', 'paused', 'completed', 'failed'], input.action);
        const restarting = status === 'completed' || status === 'failed';

        if (campaign.retry_count >= 1) {
          throw new ApiError(
            'CAMPAIGN_RETRY_EXHAUSTED',
            'The failed recipients have already been retried once.',
          );
        }

        if (restarting) {
          assertSendAllowed(context);
        } else if (context.isSendBlocked) {
          throw new ApiError(
            'SEND_BLOCKED',
            'Sending is blocked because number quality is not GREEN.',
          );
        }

        const [failed, template] = await Promise.all([
          transaction.wa_campaign_recipients.findMany({
            where: {
              account_id: accountId,
              campaign_id: campaignId,
              status: { in: ['failed', 'frequency_capped'] },
              retry_count: { lt: 1 },
            },
            select: {
              id: true,
              contact: { select: { last_marketing_sent_at: true } },
            },
          }),
          transaction.wa_templates.findFirst({
            where: { id: campaign.template_id, account_id: accountId },
            select: { category: true },
          }),
        ]);

        if (failed.length === 0) {
          return;
        }

        const marketingThreshold = new Date(
          now.getTime() - context.settings.marketing_cap_hours * 60 * 60 * 1000,
        );
        const capped =
          template?.category === 'MARKETING' &&
          failed.some(
            (row) =>
              row.contact?.last_marketing_sent_at !== null &&
              row.contact?.last_marketing_sent_at !== undefined &&
              row.contact.last_marketing_sent_at >= marketingThreshold,
          );

        if (capped) {
          throw new ApiError(
            'FREQUENCY_CAP_EXCEEDED',
            'Retrying would break the marketing frequency cap for at least one contact.',
          );
        }

        await transaction.wa_campaign_recipients.updateMany({
          where: {
            account_id: accountId,
            id: { in: failed.map((row) => row.id) },
            campaign_id: campaignId,
            status: { in: ['failed', 'frequency_capped'] },
            retry_count: { lt: 1 },
          },
          data: {
            status: 'queued',
            status_rank: 0,
            attempts: 0,
            retry_count: { increment: 1 },
            error_code: null,
            error_message: null,
            claimed_at: null,
            next_attempt_at: now,
            wamid: null,
            sent_at: null,
            status_at: now,
          },
        });
        await transaction.wa_campaigns.update({
          where: { id: campaignId },
          data: {
            retry_count: { increment: 1 },
            updated_at: now,
            ...(restarting
              ? {
                  status: 'running',
                  completed_at: null,
                  paused_reason: null,
                  paused_at: null,
                }
              : {}),
          },
        });
        return;
      }
    }
  });

  return getWhatsappCampaign(db, campaignId);
}

function toRecipient(row: RecipientRow): WhatsappRecipient {
  return {
    recipient_id: row.id,
    contact_id: row.contact_id,
    phone_e164: row.phone_e164,
    status: row.status,
    replied: row.replied,
    wamid: row.wamid,
    error_code: row.error_code,
    error_message: row.error_message,
    sent_at: iso(row.sent_at),
    status_at: iso(row.status_at),
  };
}

function csvCell(value: string | null | undefined): string {
  const text = value ?? '';

  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function recipientCsv(rows: RecipientRow[]): string {
  const header = [
    'phone_e164',
    'full_name',
    'status',
    'replied',
    'error_code',
    'error_message',
    'sent_at',
    'status_at',
  ];
  const lines = rows.map((row) =>
    [
      row.phone_e164,
      row.full_name,
      row.status,
      String(row.replied),
      row.error_code,
      row.error_message,
      iso(row.sent_at),
      iso(row.status_at),
    ]
      .map(csvCell)
      .join(','),
  );

  return `${header.join(',')}\n${lines.join('\n')}${lines.length > 0 ? '\n' : ''}`;
}

export async function listWhatsappCampaignRecipients(
  db: Db,
  campaignId: string,
  query: WhatsappRecipientListQuery,
): Promise<
  { format: 'json'; data: WhatsappRecipientListResponse } | { format: 'csv'; csv: string }
> {
  await campaignRow(db, campaignId);
  const where = {
    account_id: getWhatsappAccountId(),
    campaign_id: campaignId,
    ...(query.status !== undefined ? { status: query.status } : {}),
    ...(query.replied !== undefined ? { replied: query.replied } : {}),
  };

  if (query.format === 'csv') {
    const rows = await db.wa_campaign_recipients.findMany({
      where,
      orderBy: [{ queued_at: 'asc' }, { id: 'asc' }],
    });

    return { format: 'csv', csv: recipientCsv(rows) };
  }

  const [total, rows] = await Promise.all([
    db.wa_campaign_recipients.count({ where }),
    db.wa_campaign_recipients.findMany({
      where,
      orderBy: [{ queued_at: 'asc' }, { id: 'asc' }],
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    format: 'json',
    data: {
      items: rows.map(toRecipient),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.ceil(total / query.limit),
      },
    },
  };
}

export async function getWhatsappSummary(db: Db): Promise<WhatsappSummary> {
  const now = new Date();
  const context = await sendContext(db, now);
  const windowStart = new Date(now.getTime() - context.settings.window_hours * 60 * 60 * 1000);
  const staleThreshold = new Date(now.getTime() - campaignStaleMs);

  const [
    unread,
    windowOpenTotal,
    runningCampaigns,
    contactsTotal,
    templatesApproved,
    templatesPending,
    staleCampaign,
  ] = await Promise.all([
    db.wa_conversations.aggregate({
      where: { account_id: getWhatsappAccountId() },
      _sum: { unread_count: true },
    }),
    db.wa_conversations.count({
      where: {
        account_id: getWhatsappAccountId(),
        last_inbound_at: { gte: windowStart },
      },
    }),
    db.wa_campaigns.count({
      where: { account_id: getWhatsappAccountId(), status: 'running' },
    }),
    db.wa_contacts.count({
      where: { ...activeContactWhere, account_id: getWhatsappAccountId() },
    }),
    db.wa_templates.count({
      where: { account_id: getWhatsappAccountId(), status: 'approved' },
    }),
    db.wa_templates.count({
      where: { account_id: getWhatsappAccountId(), status: 'pending' },
    }),
    db.wa_campaigns.findFirst({
      where: {
        account_id: getWhatsappAccountId(),
        status: 'running',
        started_at: { lt: staleThreshold },
        recipients: {
          none: {
            OR: [{ sent_at: { gte: staleThreshold } }, { status_at: { gte: staleThreshold } }],
          },
        },
      },
      select: { id: true },
    }),
  ]);
  const accountId = getWhatsappAccountId();
  const audienceRows = await db.wa_audiences.findMany({
    where: { account_id: accountId },
    orderBy: [{ is_default: 'desc' }, { created_at: 'asc' }],
    select: { id: true, name: true, is_active: true },
  });
  const audienceBreakdown = await Promise.all(
    audienceRows.map(async (audience) => {
      const [audienceContacts, audienceRunning, audienceUnread] = await Promise.all([
        db.wa_contacts.count({
          where: { ...activeContactWhere, account_id: accountId, audience_id: audience.id },
        }),
        db.wa_campaigns.count({
          where: { account_id: accountId, audience_id: audience.id, status: 'running' },
        }),
        db.wa_conversations.aggregate({
          where: { account_id: accountId, contact: { is: { audience_id: audience.id } } },
          _sum: { unread_count: true },
        }),
      ]);

      return {
        audience_id: audience.id,
        name: audience.name,
        is_active: audience.is_active,
        contacts_total: audienceContacts,
        running_campaigns: audienceRunning,
        unread_total: audienceUnread._sum.unread_count ?? 0,
      };
    }),
  );

  return {
    unread_total: unread._sum.unread_count ?? 0,
    window_open_total: windowOpenTotal,
    running_campaigns: runningCampaigns,
    contacts_total: contactsTotal,
    templates_approved: templatesApproved,
    templates_pending: templatesPending,
    quality_rating: context.qualityRating,
    messaging_limit_tier: context.messagingLimitTier,
    sends_today: context.sendsToday,
    daily_cap:
      context.dailyCap === Number.MAX_SAFE_INTEGER ? Number.MAX_SAFE_INTEGER : context.dailyCap,
    usage_percent:
      context.dailyCap === Number.MAX_SAFE_INTEGER
        ? 0
        : Math.round((context.sendsToday / context.dailyCap) * 100),
    is_send_blocked: context.isSendBlocked,
    stale: staleCampaign !== null,
    health_stale:
      context.healthCheckedAt === null ||
      context.healthCheckedAt.getTime() < now.getTime() - healthStaleMs,
    audience_breakdown: audienceBreakdown,
  };
}

function toHealthCheck(row: HealthRow & object): WhatsappNumberHealthCheck {
  return {
    quality_rating: row.quality_rating,
    messaging_limit_tier: row.messaging_limit_tier,
    throughput: row.throughput,
    is_send_blocked: row.is_send_blocked,
    blocked_reason: row.blocked_reason,
    checked_at: row.checked_at.toISOString(),
  };
}

export async function getWhatsappNumberHealth(
  db: Db,
  now = new Date(),
): Promise<WhatsappNumberHealth> {
  const accountId = getWhatsappAccountId();
  const settings = await getResolvedWhatsappSettings(db, accountId);
  const phoneNumberId = settings.whatsapp_phone_number_id;
  const [latest, checks] =
    phoneNumberId === null
      ? [null, []]
      : await Promise.all([
          db.wa_number_health.findFirst({
            where: { account_id: accountId, phone_number_id: phoneNumberId },
            orderBy: { checked_at: 'desc' },
          }),
          db.wa_number_health.findMany({
            where: { account_id: accountId, phone_number_id: phoneNumberId },
            orderBy: { checked_at: 'desc' },
            take: 20,
          }),
        ]);

  return {
    quality_rating: latest?.quality_rating ?? null,
    messaging_limit_tier: latest?.messaging_limit_tier ?? null,
    throughput: latest?.throughput ?? null,
    is_send_blocked: latest?.is_send_blocked ?? false,
    blocked_reason: latest?.blocked_reason ?? null,
    checked_at: latest?.checked_at.toISOString() ?? null,
    health_stale: latest === null || latest.checked_at.getTime() < now.getTime() - healthStaleMs,
    checks: checks.map(toHealthCheck),
  };
}

export async function syncWhatsappNumberHealth(
  db: Db,
  logger?: Pick<Logger, 'info' | 'warn' | 'error'>,
): Promise<WhatsappNumberHealth> {
  try {
    await syncNumberHealth({ db, logger });
  } catch {
    throw new ApiError('META_SEND_FAILED', 'Could not refresh number health from Meta. Try again.');
  }

  return getWhatsappNumberHealth(db);
}
