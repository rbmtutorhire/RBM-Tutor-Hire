import type {
  EmailDeliveryCredential,
  EmailDeliverySettings,
  EmailDeliverySettingsUpdate,
  EmailDeliverySettingSource,
  EmailProvider,
} from '@rbm/contracts';

import { config } from '../config.js';
import { getDb, type Db } from '../lib/db.js';
import {
  decryptEmailCredential,
  encryptEmailCredential,
  isEncryptedEmailCredential,
} from '../lib/email-credentials.js';

export interface ResolvedEmailDeliverySettings {
  provider: EmailProvider;
  from_address: string | null;
  resend_api_key: string | null;
  ses_region: string | null;
  ses_access_key_id: string | null;
  ses_secret_access_key: string | null;
  is_configured: boolean;
  sources: Record<string, EmailDeliverySettingSource>;
  updated_at: Date | null;
}

type SettingsRow = Awaited<ReturnType<Db['email_delivery_settings']['findUnique']>>;

function chooseString(
  settingsValue: string | null | undefined,
  environmentValue: string | undefined,
  field: string,
  sources: Record<string, EmailDeliverySettingSource>,
): string | null {
  if (settingsValue != null && settingsValue.trim().length > 0) {
    sources[field] = 'settings';
    return settingsValue.trim();
  }

  if (environmentValue !== undefined && environmentValue.trim().length > 0) {
    sources[field] = 'env';
    return environmentValue.trim();
  }

  sources[field] = 'default';
  return null;
}

function chooseCredential(
  settingsValue: string | null | undefined,
  environmentValue: string | undefined,
  field: string,
  sources: Record<string, EmailDeliverySettingSource>,
): string | null {
  if (settingsValue != null && settingsValue.trim().length > 0) {
    sources[field] = 'settings';
    return settingsValue.trim();
  }

  if (environmentValue !== undefined && environmentValue.trim().length > 0) {
    sources[field] = 'env';
    return environmentValue.trim();
  }

  sources[field] = 'default';
  return null;
}

function providerConfigured(
  provider: EmailProvider,
  settings: Pick<
    ResolvedEmailDeliverySettings,
    | 'from_address'
    | 'resend_api_key'
    | 'ses_region'
    | 'ses_access_key_id'
    | 'ses_secret_access_key'
  >,
): boolean {
  if (settings.from_address === null) {
    return false;
  }

  if (provider === 'resend') {
    return settings.resend_api_key !== null;
  }

  return (
    settings.ses_region !== null &&
    settings.ses_access_key_id !== null &&
    settings.ses_secret_access_key !== null
  );
}

function resolve(settings: SettingsRow | null): ResolvedEmailDeliverySettings {
  const sources: Record<string, EmailDeliverySettingSource> = {};
  const provider: EmailProvider =
    settings?.provider === 'ses' || settings?.provider === 'resend'
      ? settings.provider
      : 'resend';
  sources['provider'] = settings === null ? 'default' : 'settings';

  const fromAddress = chooseString(
    settings?.from_address,
    config.EMAIL_FROM,
    'from_address',
    sources,
  );
  const resendApiKey = chooseCredential(
    settings?.resend_api_key == null || settings.resend_api_key.length === 0
      ? null
      : decryptEmailCredential(settings.resend_api_key),
    config.RESEND_API_KEY,
    'resend_api_key',
    sources,
  );
  const sesRegion = chooseString(settings?.ses_region, undefined, 'ses_region', sources);
  const sesAccessKeyId = chooseCredential(
    settings?.ses_access_key_id == null || settings.ses_access_key_id.length === 0
      ? null
      : decryptEmailCredential(settings.ses_access_key_id),
    undefined,
    'ses_access_key_id',
    sources,
  );
  const sesSecretAccessKey = chooseCredential(
    settings?.ses_secret_access_key == null || settings.ses_secret_access_key.length === 0
      ? null
      : decryptEmailCredential(settings.ses_secret_access_key),
    undefined,
    'ses_secret_access_key',
    sources,
  );

  const resolved = {
    provider,
    from_address: fromAddress,
    resend_api_key: resendApiKey,
    ses_region: sesRegion,
    ses_access_key_id: sesAccessKeyId,
    ses_secret_access_key: sesSecretAccessKey,
    sources,
    updated_at: settings?.updated_at ?? null,
  };

  return {
    ...resolved,
    is_configured: providerConfigured(provider, resolved),
  };
}

function maskCredential(value: string | null): EmailDeliveryCredential {
  if (value === null) {
    return { configured: false, masked: null };
  }

  return {
    configured: true,
    masked: value.length > 4 ? `.${value.slice(-4)}` : '.',
  };
}

export function toPublicEmailDeliverySettings(
  resolved: ResolvedEmailDeliverySettings,
): EmailDeliverySettings {
  return {
    provider: resolved.provider,
    from_address: resolved.from_address,
    resend_api_key: maskCredential(resolved.resend_api_key),
    ses_region: resolved.ses_region,
    ses_access_key_id: maskCredential(resolved.ses_access_key_id),
    ses_secret_access_key: maskCredential(resolved.ses_secret_access_key),
    is_configured: resolved.is_configured,
    sources: resolved.sources,
    updated_at: resolved.updated_at?.toISOString() ?? null,
  };
}

export async function getResolvedEmailDeliverySettings(
  db: Db = getDb(),
): Promise<ResolvedEmailDeliverySettings> {
  const settings = await db.email_delivery_settings.findUnique({ where: { id: 1 } });

  return resolve(settings);
}

export async function getPublicEmailDeliverySettings(
  db: Db = getDb(),
): Promise<EmailDeliverySettings> {
  return toPublicEmailDeliverySettings(await getResolvedEmailDeliverySettings(db));
}

function optionalTrimmed(value: string | null | undefined): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function encryptedCredential(value: string | null | undefined): string | null | undefined {
  const normalized = optionalTrimmed(value);

  if (normalized == null) {
    return normalized;
  }

  return isEncryptedEmailCredential(normalized)
    ? normalized
    : encryptEmailCredential(normalized);
}

export async function updateEmailDeliverySettings(
  input: EmailDeliverySettingsUpdate,
  updatedBy: string | undefined,
  db: Db = getDb(),
): Promise<EmailDeliverySettings> {
  const data: {
    provider: EmailProvider;
    from_address?: string | null;
    resend_api_key?: string | null;
    ses_region?: string | null;
    ses_access_key_id?: string | null;
    ses_secret_access_key?: string | null;
    updated_by?: string;
    updated_at: Date;
  } = {
    provider: input.provider,
    updated_at: new Date(),
  };

  const fromAddress = optionalTrimmed(input.from_address);
  if (fromAddress !== undefined) {
    data.from_address = fromAddress;
  }

  const resendApiKey = encryptedCredential(input.resend_api_key);
  if (resendApiKey !== undefined) {
    data.resend_api_key = resendApiKey;
  }

  const sesRegion = optionalTrimmed(input.ses_region);
  if (sesRegion !== undefined) {
    data.ses_region = sesRegion;
  }

  const sesAccessKeyId = encryptedCredential(input.ses_access_key_id);
  if (sesAccessKeyId !== undefined) {
    data.ses_access_key_id = sesAccessKeyId;
  }

  const sesSecretAccessKey = encryptedCredential(input.ses_secret_access_key);
  if (sesSecretAccessKey !== undefined) {
    data.ses_secret_access_key = sesSecretAccessKey;
  }

  if (updatedBy !== undefined) {
    data.updated_by = updatedBy;
  }

  await db.email_delivery_settings.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });

  return getPublicEmailDeliverySettings(db);
}
