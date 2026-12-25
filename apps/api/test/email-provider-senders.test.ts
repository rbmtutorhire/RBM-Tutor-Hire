import { afterEach, describe, expect, it, vi } from 'vitest';

import { config } from '../src/config.js';
import type { ResolvedEmailDeliverySettings } from '../src/services/email-delivery-settings.js';
import { createConfiguredEmailSender, type OutboxEmail } from '../src/services/outbox.js';

const sesMocks = vi.hoisted(() => ({
  constructor: vi.fn(),
  send: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock('@aws-sdk/client-sesv2', () => {
  class SESv2Client {
    constructor(options: unknown) {
      sesMocks.constructor(options);
    }

    send(command: unknown, options?: unknown) {
      return sesMocks.send(command, options);
    }

    destroy() {
      sesMocks.destroy();
    }
  }

  class SendEmailCommand {
    input: unknown;

    constructor(input: unknown) {
      this.input = input;
    }
  }

  return { SESv2Client, SendEmailCommand };
});

function resolved(
  overrides: Partial<ResolvedEmailDeliverySettings> = {},
): ResolvedEmailDeliverySettings {
  const merged: ResolvedEmailDeliverySettings = {
    provider: 'resend',
    from_address: 'RBMTutorHire <no-reply@example.com>',
    resend_api_key: 're_test_key',
    ses_region: null,
    ses_access_key_id: null,
    ses_secret_access_key: null,
    is_configured: true,
    sources: {},
    updated_at: null,
    ...overrides,
  };
  const configured =
    merged.from_address !== null &&
    (merged.provider === 'resend'
      ? merged.resend_api_key !== null
      : merged.ses_region !== null &&
        merged.ses_access_key_id !== null &&
        merged.ses_secret_access_key !== null);

  return { ...merged, is_configured: overrides.is_configured ?? configured };
}

const email: OutboxEmail = {
  to: 'teacher@example.com',
  subject: 'Verify your RBMTutorHire email',
  html: '<p>Hello teacher</p>',
  idempotencyKey: 'notification-123',
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('configured email provider senders', () => {
  it('sends through Resend with the resolved settings and idempotency key', async () => {
    const fetchMock = vi.fn(
      async (_url: string | URL | Request, _init?: RequestInit) =>
        new Response(JSON.stringify({ id: 'email_123' }), {
          status: 202,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const sender = createConfiguredEmailSender(resolved());
    expect(sender).toBeDefined();
    const result = await sender!(email);

    expect(result).toEqual({ id: 'email_123' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe(config.RESEND_API_URL);
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer re_test_key',
      'Content-Type': 'application/json',
      'Idempotency-Key': 'notification-123',
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      from: 'RBMTutorHire <no-reply@example.com>',
      to: ['teacher@example.com'],
      subject: 'Verify your RBMTutorHire email',
      html: '<p>Hello teacher</p>',
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects non-accepted Resend responses without a provider id', async () => {
    const fetchMock = vi.fn(
      async () => new Response(null, { status: 429 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(createConfiguredEmailSender(resolved())!(email)).rejects.toThrow(
      'Resend returned HTTP 429.',
    );
  });

  it('sends through SES with resolved credentials and payload, then closes the client', async () => {
    sesMocks.send.mockResolvedValueOnce({ MessageId: 'ses-message-123' });
    const settings = resolved({
      provider: 'ses',
      resend_api_key: 'resend-key-that-must-not-be-used',
      ses_region: 'ap-south-1',
      ses_access_key_id: 'AKIAEXAMPLE',
      ses_secret_access_key: 'ses-secret-example',
    });

    const sender = createConfiguredEmailSender(settings);
    expect(sender).toBeDefined();
    const result = await sender!(email);

    expect(result).toEqual({ id: 'ses-message-123' });
    expect(sesMocks.constructor).toHaveBeenCalledWith({
      region: 'ap-south-1',
      credentials: {
        accessKeyId: 'AKIAEXAMPLE',
        secretAccessKey: 'ses-secret-example',
      },
    });
    expect(sesMocks.send).toHaveBeenCalledTimes(1);
    const [command, options] = sesMocks.send.mock.calls[0]!;
    expect((command as { input: unknown }).input).toEqual({
      FromEmailAddress: 'RBMTutorHire <no-reply@example.com>',
      Destination: { ToAddresses: ['teacher@example.com'] },
      Content: {
        Simple: {
          Subject: { Data: 'Verify your RBMTutorHire email', Charset: 'UTF-8' },
          Body: {
            Html: { Data: '<p>Hello teacher</p>', Charset: 'UTF-8' },
          },
        },
      },
    });
    expect(options).toMatchObject({ abortSignal: expect.any(AbortSignal) });
    expect(sesMocks.destroy).toHaveBeenCalledTimes(1);
  });

  it('closes the SES client when sending fails', async () => {
    sesMocks.send.mockRejectedValueOnce(new Error('SES access denied'));
    const sender = createConfiguredEmailSender(
      resolved({
        provider: 'ses',
        ses_region: 'ap-south-1',
        ses_access_key_id: 'AKIAEXAMPLE',
        ses_secret_access_key: 'ses-secret-example',
      }),
    );

    await expect(sender!(email)).rejects.toThrow('SES access denied');
    expect(sesMocks.destroy).toHaveBeenCalledTimes(1);
  });

  it('returns no sender when the active provider is unconfigured, without using another provider', () => {
    expect(createConfiguredEmailSender(resolved({ resend_api_key: null }))).toBeUndefined();
    expect(
      createConfiguredEmailSender(
        resolved({
          provider: 'ses',
          resend_api_key: 'another-provider-key',
          ses_region: 'ap-south-1',
          ses_access_key_id: 'AKIAEXAMPLE',
          ses_secret_access_key: null,
        }),
      ),
    ).toBeUndefined();
    expect(sesMocks.send).not.toHaveBeenCalled();
  });
});
