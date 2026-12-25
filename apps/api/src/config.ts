import { createHash } from 'node:crypto';
import { loadEnvFile } from 'node:process';

import { z } from 'zod';

try {
  loadEnvFile(new URL('../.env.local', import.meta.url));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw error;
  }
}

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().max(65535).default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    ADMIN_OWNER_EMAIL: z.email().optional(),
    WEB_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    APP_ORIGINS: z
      .string()
      .optional()
      .transform((value) =>
        value === undefined
          ? undefined
          : value
              .split(',')
              .map((origin) => origin.trim())
              .filter(Boolean),
      ),
    AUTH_WEB_ORIGINS: z
      .string()
      .optional()
      .transform((value) =>
        value === undefined
          ? undefined
          : value
              .split(',')
              .map((origin) => origin.trim())
              .filter(Boolean),
      ),
    AUTH_WEB_BASE_URL: z.url().optional(),
    DATABASE_URL: z.string().min(1).optional(),
    TEST_DATABASE_URL: z.string().min(1).optional(),
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_BUCKET: z.string().min(1).optional(),
    S3_ACCESS_KEY_ID: z.string().min(1).optional(),
    S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    S3_FORCE_PATH_STYLE: z
      .string()
      .optional()
      .transform((value) => value !== 'false'),
    AUTH_JWT_SECRET: z.string().min(32).optional(),
    AUTH_JWT_ISSUER: z.string().min(1).default('rbm-api'),
    AUTH_JWT_AUDIENCE: z.string().min(1).default('rbm-web'),
    AUTH_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    AUTH_REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    AUTH_COOKIE_NAME: z.string().min(1).default('rbm_refresh'),
    RESEND_API_KEY: z.string().min(1).optional(),
    RESEND_API_URL: z.url().default('https://api.resend.com/emails'),
    EMAIL_FROM: z.string().min(3).optional(),
    EMAIL_CREDENTIALS_KEY: z.string().min(1).optional(),
    OUTBOX_DRAIN_INTERVAL_MS: z.coerce.number().int().min(1000).default(15_000),
    OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(20),
    INTERNAL_JOB_TOKEN: z.string().min(1).optional(),
    AUTH_DEV_BYPASS: z
      .string()
      .optional()
      .transform((value) => value === 'true'),
    WHATSAPP_PHONE_NUMBER_ID: z.string().min(1).optional(),
    WHATSAPP_WABA_ID: z.string().min(1).optional(),
    WHATSAPP_ACCESS_TOKEN: z.string().min(1).optional(),
    WHATSAPP_APP_SECRET: z.string().min(1).optional(),
    WHATSAPP_VERIFY_TOKEN: z.string().min(1).optional(),
    WHATSAPP_CREDENTIALS_KEY: z.string().min(1).optional(),
    META_GRAPH_VERSION: z
      .string()
      .regex(/^v[0-9]+\.[0-9]+$/)
      .optional(),
    WA_GRAPH_MODE: z.enum(['live', 'simulator']).default('live'),
    WA_SEND_RATE_PER_SECOND: z.coerce.number().int().min(1).max(80).optional(),
    WA_SEND_BURST: z.coerce.number().int().min(1).max(80).optional(),
    WA_DRIP_INTERVAL_MS: z.coerce.number().int().min(1000).max(30_000).optional(),
    WA_WINDOW_HOURS: z.coerce.number().int().min(1).max(168).optional(),
    WA_SAME_NUMBER_MIN_GAP_SECONDS: z.coerce.number().int().min(1).max(300).optional(),
    WA_MARKETING_CAP_HOURS: z.coerce.number().int().min(1).max(168).optional(),
    WA_WARMUP_DAY1_CAP: z.coerce.number().int().min(1).max(100_000).optional(),
    WA_WARMUP_DAY2_CAP: z.coerce.number().int().min(1).max(100_000).optional(),
    WA_WARMUP_MID_CAP: z.coerce.number().int().min(1).max(100_000).optional(),
    WA_NUMBER_FIRST_USED_AT: z.iso.datetime({ offset: true }).optional(),
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV === 'production' && value.AUTH_JWT_SECRET === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['AUTH_JWT_SECRET'],
        message: 'is required in production',
      });
    }

    if (value.NODE_ENV === 'production' && value.INTERNAL_JOB_TOKEN === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['INTERNAL_JOB_TOKEN'],
        message: 'is required in production',
      });
    }

    if (value.NODE_ENV === 'production' && value.WA_GRAPH_MODE === 'simulator') {
      context.addIssue({
        code: 'custom',
        path: ['WA_GRAPH_MODE'],
        message: 'cannot be simulator in production',
      });
    }

    if (value.NODE_ENV === 'production' && value.WHATSAPP_CREDENTIALS_KEY === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['WHATSAPP_CREDENTIALS_KEY'],
        message: 'is required in production',
      });
    }

    if (
      value.WHATSAPP_CREDENTIALS_KEY !== undefined &&
      decodeWhatsappCredentialsKey(value.WHATSAPP_CREDENTIALS_KEY) === null
    ) {
      context.addIssue({
        code: 'custom',
        path: ['WHATSAPP_CREDENTIALS_KEY'],
        message: 'must be 32 bytes encoded as base64 or 64 hex characters',
      });
    }

    if (
      value.EMAIL_CREDENTIALS_KEY !== undefined &&
      decodeWhatsappCredentialsKey(value.EMAIL_CREDENTIALS_KEY) === null
    ) {
      context.addIssue({
        code: 'custom',
        path: ['EMAIL_CREDENTIALS_KEY'],
        message: 'must be 32 bytes encoded as base64 or 64 hex characters',
      });
    }
  });

export type Config = z.infer<typeof environmentSchema>;

export function decodeWhatsappCredentialsKey(value: string): Buffer | null {
  if (/^[0-9a-fA-F]{64}$/.test(value)) {
    return Buffer.from(value, 'hex');
  }

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    return null;
  }

  const decoded = Buffer.from(value, 'base64');

  return decoded.length === 32 ? decoded : null;
}

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): Config {
  const source =
    (environment.NODE_ENV === 'test' || environment.VITEST === 'true') &&
    environment.TEST_DATABASE_URL !== undefined
      ? { ...environment, DATABASE_URL: environment.TEST_DATABASE_URL }
      : environment;

  return environmentSchema.parse(source);
}

export const config = loadConfig();

const developmentJwtSecret = 'development-only-change-me-before-production';
const developmentInternalJobToken = 'development-only-internal-job-token';

export function jwtSigningKey(): Uint8Array {
  return new TextEncoder().encode(config.AUTH_JWT_SECRET ?? developmentJwtSecret);
}

export function internalJobToken(): string {
  return config.INTERNAL_JOB_TOKEN ?? developmentInternalJobToken;
}

const developmentWhatsappCredentialsKey = createHash('sha256')
  .update('development-only-whatsapp-credentials-key')
  .digest();

export function whatsappCredentialsKey(): Buffer {
  if (config.WHATSAPP_CREDENTIALS_KEY === undefined) {
    return developmentWhatsappCredentialsKey;
  }

  return decodeWhatsappCredentialsKey(config.WHATSAPP_CREDENTIALS_KEY) as Buffer;
}

export function emailCredentialsKey(): Buffer {
  if (config.EMAIL_CREDENTIALS_KEY === undefined) {
    return whatsappCredentialsKey();
  }

  return decodeWhatsappCredentialsKey(config.EMAIL_CREDENTIALS_KEY) as Buffer;
}

export function devAuthBypass(): boolean {
  return (
    config.AUTH_DEV_BYPASS && config.NODE_ENV === 'development' && process.env.VITEST !== 'true'
  );
}

export function allowedWebOrigins(): string[] {
  return config.AUTH_WEB_ORIGINS ?? config.APP_ORIGINS ?? config.WEB_ORIGINS;
}

export function webBaseUrl(): string {
  return config.AUTH_WEB_BASE_URL ?? allowedWebOrigins()[0] ?? 'http://localhost:3000';
}
