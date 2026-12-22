import type {
  WhatsappCredential,
  WhatsappSettingSource,
  WhatsappSettings,
  WhatsappSettingsUpdate,
} from '@rbm/contracts';

import { config } from '../../config.js';
import type { Db } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';
import {
  decryptWhatsappCredential,
  encryptWhatsappCredential,
  isEncryptedWhatsappCredential,
} from '../../lib/whatsapp-credentials.js';
import { getWhatsappAccountId } from './account-context.js';

type SettingsRow = Awaited<ReturnType<Db['wa_settings']['findFirst']>>;

export interface ResolvedWhatsappSettings {
  timezone: string;
  promotional_words: string[];
  short_link_domains: string[];
  optout_words: string[];
  optin_words: string[];
  optout_template_id: string | null;
  optin_template_id: string | null;
  send_rate_per_second: number;
  send_burst: number;
  drip_interval_ms: number;
  window_hours: number;
  same_number_min_gap_seconds: number;
  marketing_cap_hours: number;
  warmup_day1_cap: number;
  warmup_day2_cap: number;
  warmup_mid_cap: number;
  warmup_started_at: Date | null;
  whatsapp_phone_number_id: string | null;
  whatsapp_waba_id: string | null;
  whatsapp_access_token: string | null;
  whatsapp_app_secret: string | null;
  whatsapp_verify_token: string | null;
  meta_graph_version: string;
  updated_at: Date | null;
  sources: Record<string, WhatsappSettingSource>;
}

const defaultOptoutWords = ['stop', 'unsubscribe'];
const defaultOptinWords = ['start'];

function chooseNumber(
  settingsValue: number | null | undefined,
  environmentValue: number | undefined,
  defaultValue: number,
  field: string,
  sources: Record<string, WhatsappSettingSource>,
): number {
  if (settingsValue != null) {
    sources[field] = 'settings';
    return settingsValue;
  }

  if (environmentValue !== undefined) {
    sources[field] = 'env';
    return environmentValue;
  }

  sources[field] = 'default';
  return defaultValue;
}

function chooseString(
  settingsValue: string | null | undefined,
  environmentValue: string | undefined,
  field: string,
  sources: Record<string, WhatsappSettingSource>,
): string | null {
  if (settingsValue != null && settingsValue.length > 0) {
    sources[field] = 'settings';
    return settingsValue;
  }

  if (environmentValue !== undefined && environmentValue.length > 0) {
    sources[field] = 'env';
    return environmentValue;
  }

  sources[field] = 'default';
  return null;
}

function chooseWords(
  settingsValue: string[] | undefined,
  fallback: string[],
  field: string,
  sources: Record<string, WhatsappSettingSource>,
): string[] {
  if (settingsValue !== undefined && settingsValue.length > 0) {
    sources[field] = 'settings';
    return settingsValue;
  }

  sources[field] = 'default';
  return fallback;
}

function chooseTemplateId(
  settingsValue: string | null | undefined,
  field: string,
  sources: Record<string, WhatsappSettingSource>,
): string | null {
  if (settingsValue != null && settingsValue.length > 0) {
    sources[field] = 'settings';
    return settingsValue;
  }

  sources[field] = 'default';
  return null;
}

function resolve(settings: SettingsRow, timezone: string): ResolvedWhatsappSettings {
  const sources: Record<string, WhatsappSettingSource> = {};
  const accessToken =
    settings?.whatsapp_access_token != null && settings.whatsapp_access_token.length > 0
      ? decryptWhatsappCredential(settings.whatsapp_access_token)
      : settings?.whatsapp_access_token ?? null;
  const appSecret =
    settings?.whatsapp_app_secret != null && settings.whatsapp_app_secret.length > 0
      ? decryptWhatsappCredential(settings.whatsapp_app_secret)
      : settings?.whatsapp_app_secret ?? null;
  const verifyToken =
    settings?.whatsapp_verify_token != null && settings.whatsapp_verify_token.length > 0
      ? decryptWhatsappCredential(settings.whatsapp_verify_token)
      : settings?.whatsapp_verify_token ?? null;

  const warmupStartedAt =
    settings?.warmup_started_at != null
      ? settings.warmup_started_at
      : config.WA_NUMBER_FIRST_USED_AT !== undefined
        ? new Date(config.WA_NUMBER_FIRST_USED_AT)
        : null;
  sources['warmup_started_at'] =
    settings?.warmup_started_at != null
      ? 'settings'
      : config.WA_NUMBER_FIRST_USED_AT !== undefined
        ? 'env'
        : 'default';

  return {
    timezone,
    promotional_words: chooseWords(settings?.promotional_words, [], 'promotional_words', sources),
    short_link_domains: chooseWords(
      settings?.short_link_domains,
      [],
      'short_link_domains',
      sources,
    ),
    optout_words: chooseWords(settings?.optout_words, defaultOptoutWords, 'optout_words', sources),
    optin_words: chooseWords(settings?.optin_words, defaultOptinWords, 'optin_words', sources),
    optout_template_id: chooseTemplateId(
      settings?.optout_template_id,
      'optout_template_id',
      sources,
    ),
    optin_template_id: chooseTemplateId(settings?.optin_template_id, 'optin_template_id', sources),
    send_rate_per_second: chooseNumber(
      settings?.send_rate_per_second,
      config.WA_SEND_RATE_PER_SECOND,
      30,
      'send_rate_per_second',
      sources,
    ),
    send_burst: chooseNumber(settings?.send_burst, config.WA_SEND_BURST, 30, 'send_burst', sources),
    drip_interval_ms: chooseNumber(
      settings?.drip_interval_ms,
      config.WA_DRIP_INTERVAL_MS,
      3000,
      'drip_interval_ms',
      sources,
    ),
    window_hours: chooseNumber(
      settings?.window_hours,
      config.WA_WINDOW_HOURS,
      24,
      'window_hours',
      sources,
    ),
    same_number_min_gap_seconds: chooseNumber(
      settings?.same_number_min_gap_seconds,
      config.WA_SAME_NUMBER_MIN_GAP_SECONDS,
      5,
      'same_number_min_gap_seconds',
      sources,
    ),
    marketing_cap_hours: chooseNumber(
      settings?.marketing_cap_hours,
      config.WA_MARKETING_CAP_HOURS,
      48,
      'marketing_cap_hours',
      sources,
    ),
    warmup_day1_cap: chooseNumber(
      settings?.warmup_day1_cap,
      config.WA_WARMUP_DAY1_CAP,
      200,
      'warmup_day1_cap',
      sources,
    ),
    warmup_day2_cap: chooseNumber(
      settings?.warmup_day2_cap,
      config.WA_WARMUP_DAY2_CAP,
      500,
      'warmup_day2_cap',
      sources,
    ),
    warmup_mid_cap: chooseNumber(
      settings?.warmup_mid_cap,
      config.WA_WARMUP_MID_CAP,
      1000,
      'warmup_mid_cap',
      sources,
    ),
    warmup_started_at: warmupStartedAt,
    whatsapp_phone_number_id: chooseString(
      settings?.whatsapp_phone_number_id,
      config.WHATSAPP_PHONE_NUMBER_ID,
      'whatsapp_phone_number_id',
      sources,
    ),
    whatsapp_waba_id: chooseString(
      settings?.whatsapp_waba_id,
      config.WHATSAPP_WABA_ID,
      'whatsapp_waba_id',
      sources,
    ),
    whatsapp_access_token: chooseString(
      accessToken,
      config.WHATSAPP_ACCESS_TOKEN,
      'whatsapp_access_token',
      sources,
    ),
    whatsapp_app_secret: chooseString(
      appSecret,
      config.WHATSAPP_APP_SECRET,
      'whatsapp_app_secret',
      sources,
    ),
    whatsapp_verify_token: chooseString(
      verifyToken,
      config.WHATSAPP_VERIFY_TOKEN,
      'whatsapp_verify_token',
      sources,
    ),
    meta_graph_version:
      chooseString(
        settings?.meta_graph_version,
        config.META_GRAPH_VERSION,
        'meta_graph_version',
        sources,
      ) ?? 'v21.0',
    updated_at: settings?.updated_at ?? null,
    sources,
  };
}

function maskCredential(value: string | null): WhatsappCredential {
  if (value === null) {
    return { configured: false, masked: null };
  }

  return {
    configured: true,
    masked: value.length > 4 ? `.${value.slice(-4)}` : '.',
  };
}

export function toPublicSettings(resolved: ResolvedWhatsappSettings): WhatsappSettings {
  return {
    promotional_words: resolved.promotional_words,
    short_link_domains: resolved.short_link_domains,
    optout_words: resolved.optout_words,
    optin_words: resolved.optin_words,
    optout_template_id: resolved.optout_template_id,
    optin_template_id: resolved.optin_template_id,
    send_rate_per_second: resolved.send_rate_per_second,
    send_burst: resolved.send_burst,
    drip_interval_ms: resolved.drip_interval_ms,
    window_hours: resolved.window_hours,
    same_number_min_gap_seconds: resolved.same_number_min_gap_seconds,
    marketing_cap_hours: resolved.marketing_cap_hours,
    warmup_day1_cap: resolved.warmup_day1_cap,
    warmup_day2_cap: resolved.warmup_day2_cap,
    warmup_mid_cap: resolved.warmup_mid_cap,
    warmup_started_at: resolved.warmup_started_at?.toISOString() ?? null,
    whatsapp_phone_number_id: resolved.whatsapp_phone_number_id,
    whatsapp_waba_id: resolved.whatsapp_waba_id,
    whatsapp_access_token: maskCredential(resolved.whatsapp_access_token),
    whatsapp_app_secret: maskCredential(resolved.whatsapp_app_secret),
    whatsapp_verify_token: maskCredential(resolved.whatsapp_verify_token),
    meta_graph_version: resolved.meta_graph_version,
    sources: resolved.sources,
    updated_at: resolved.updated_at?.toISOString() ?? null,
  };
}

export async function getResolvedWhatsappSettings(
  db: Db,
  accountId: string = getWhatsappAccountId(),
): Promise<ResolvedWhatsappSettings> {
  const [row, account] = await Promise.all([
    db.wa_settings.findUnique({ where: { account_id: accountId } }),
    db.wa_accounts.findUnique({ where: { id: accountId }, select: { timezone: true } }),
  ]);
  return resolve(row, account?.timezone ?? 'Asia/Kolkata');
}

export async function getPublicWhatsappSettings(
  db: Db,
  accountId: string = getWhatsappAccountId(),
): Promise<WhatsappSettings> {
  return toPublicSettings(await getResolvedWhatsappSettings(db, accountId));
}

async function validateAcknowledgementTemplate(
  db: Db,
  templateId: string,
  field: string,
  accountId: string,
): Promise<void> {
  const template = await db.wa_templates.findFirst({
    where: { id: templateId, account_id: accountId },
    select: { status: true, category: true, name: true, language: true, version: true },
  });

  if (template === null) {
    throw ApiError.validation([{ field, issue: 'must reference an existing template' }]);
  }

  if (template.status !== 'approved' || template.category !== 'UTILITY') {
    throw ApiError.validation([
      {
        field,
        issue: 'must reference an approved UTILITY template',
      },
    ]);
  }

  const pending = await db.wa_templates.findFirst({
    where: {
      account_id: accountId,
      name: template.name,
      language: template.language,
      status: 'pending',
      version: { gt: template.version },
    },
    select: { id: true },
  });

  if (pending !== null) {
    throw ApiError.validation([
      {
        field,
        issue: 'must reference the latest approved template with no version waiting for Meta review',
      },
    ]);
  }
}

function normalizeWords(words: string[] | undefined, field: string): string[] | undefined {
  if (words === undefined) {
    return undefined;
  }

  const seen = new Set<string>();
  const normalized = words
    .map((word) => word.trim())
    .filter((word) => {
      if (word.length === 0) {
        return false;
      }

      const key = word.toLowerCase();

      if (seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    });

  if (normalized.length === 0) {
    throw ApiError.validation([{ field, issue: 'must contain at least one word' }]);
  }

  return normalized;
}

function normalizeStringList(values: string[] | undefined, field: string): string[] | undefined {
  if (values === undefined) {
    return undefined;
  }

  const normalized = [...new Set(values.map((value) => value.trim()).filter(Boolean))];

  if (normalized.length === 0) {
    throw ApiError.validation([{ field, issue: 'must contain at least one value' }]);
  }

  return normalized;
}

export async function updateWhatsappSettings(
  db: Db,
  input: WhatsappSettingsUpdate,
  updatedBy: string | undefined,
  accountId: string = getWhatsappAccountId(),
): Promise<WhatsappSettings> {
  if (input.optout_template_id != null) {
    await validateAcknowledgementTemplate(
      db,
      input.optout_template_id,
      'optout_template_id',
      accountId,
    );
  }

  if (input.optin_template_id != null) {
    await validateAcknowledgementTemplate(
      db,
      input.optin_template_id,
      'optin_template_id',
      accountId,
    );
  }

  const data: Record<string, unknown> = {};

  const words = (
    field: keyof WhatsappSettingsUpdate,
    value: string[] | undefined,
    listField: string,
  ) => {
    if (value === undefined) {
      return;
    }

    data[field] = normalizeWords(value, listField);
  };

  if (input.promotional_words !== undefined) {
    data['promotional_words'] = normalizeStringList(input.promotional_words, 'promotional_words');
  }

  if (input.short_link_domains !== undefined) {
    data['short_link_domains'] = normalizeStringList(
      input.short_link_domains,
      'short_link_domains',
    );
  }

  words('optout_words', input.optout_words, 'optout_words');
  words('optin_words', input.optin_words, 'optin_words');

  const copy = <Key extends keyof WhatsappSettingsUpdate>(key: Key) => {
    if (input[key] !== undefined) {
      data[key] = input[key];
    }
  };

  copy('optout_template_id');
  copy('optin_template_id');
  copy('send_rate_per_second');
  copy('send_burst');
  copy('drip_interval_ms');
  copy('window_hours');
  copy('same_number_min_gap_seconds');
  copy('marketing_cap_hours');
  copy('warmup_day1_cap');
  copy('warmup_day2_cap');
  copy('warmup_mid_cap');
  copy('warmup_started_at');
  copy('whatsapp_phone_number_id');
  copy('whatsapp_waba_id');
  copy('meta_graph_version');

  if (input.warmup_started_at !== undefined && input.warmup_started_at !== null) {
    data['warmup_started_at'] = new Date(input.warmup_started_at);
  }

  if (input.warmup_started_at === null) {
    data['warmup_started_at'] = null;
  }

  for (const credential of [
    'whatsapp_access_token',
    'whatsapp_app_secret',
    'whatsapp_verify_token',
  ] as const) {
    if (input[credential] === undefined) {
      continue;
    }

    const value = input[credential];
    data[credential] =
      value === null || value === '' ? null : encryptWhatsappCredential(value as string);
  }

  if (updatedBy !== undefined) {
    data['updated_by'] = updatedBy;
  }

  const existing = await db.wa_settings.findUnique({ where: { account_id: accountId } });

  if (existing === null) {
    await db.wa_settings.create({
      data: { ...data, account_id: accountId } as never,
    });
  } else {
    await db.wa_settings.update({ where: { id: existing.id }, data: data as never });
  }

  return getPublicWhatsappSettings(db, accountId);
}

export async function encryptLegacyWhatsappCredentials(db: Db): Promise<number> {
  const rows = await db.wa_settings.findMany({
    select: {
      id: true,
      whatsapp_access_token: true,
      whatsapp_app_secret: true,
      whatsapp_verify_token: true,
    },
  });

  let migrated = 0;

  for (const row of rows) {
    const data: Record<string, string> = {};

    for (const credential of [
      'whatsapp_access_token',
      'whatsapp_app_secret',
      'whatsapp_verify_token',
    ] as const) {
      const value = row[credential];

      if (value !== null && value.length > 0 && !isEncryptedWhatsappCredential(value)) {
        data[credential] = encryptWhatsappCredential(value);
      }
    }

    if (Object.keys(data).length > 0) {
      await db.wa_settings.update({ where: { id: row.id }, data: data as never });
      migrated += 1;
    }
  }

  return migrated;
}
