import express, { Router } from 'express';

import type { wa_accounts } from '../../generated/prisma/client.js';
import { getDb } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';
import { verifyMetaSignature } from '../../lib/meta-signature.js';
import { runWithWhatsappAccount } from '../../services/whatsapp/account-context.js';
import { getDefaultWhatsappAccount } from '../../services/whatsapp/accounts.js';
import { getResolvedWhatsappSettings } from '../../services/whatsapp/settings.js';
import {
  processMetaWebhook,
  UnknownWamidError,
  type MetaWebhookPayload,
} from '../../services/whatsapp/webhook.js';

export const whatsappWebhookRouter: ReturnType<typeof Router> = Router();

function queryString(value: unknown): string | null {
  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0];
  }

  return null;
}

async function resolveWebhookAccount(webhookKey: string | undefined): Promise<wa_accounts> {
  const db = getDb();

  if (webhookKey === undefined) {
    return getDefaultWhatsappAccount(db);
  }

  const account = await db.wa_accounts.findUnique({ where: { webhook_key: webhookKey } });

  if (account === null) {
    throw new ApiError('ACCOUNT_NOT_FOUND', 'WhatsApp account not found.');
  }

  return account;
}

async function verifyWebhook(
  request: express.Request,
  response: express.Response,
  webhookKey: string | undefined,
): Promise<void> {
  const account = await resolveWebhookAccount(webhookKey);
  const settings = await runWithWhatsappAccount(account, () =>
    getResolvedWhatsappSettings(getDb(), account.id),
  );
  const verifyToken = settings.whatsapp_verify_token;
  const mode = queryString(request.query['hub.mode']);
  const token = queryString(request.query['hub.verify_token']);
  const challenge = queryString(request.query['hub.challenge']);

  if (verifyToken === null) {
    throw new ApiError(
      'WHATSAPP_NOT_CONFIGURED',
      'Add the WhatsApp verify token in Settings before verifying the webhook.',
    );
  }

  if (mode !== 'subscribe' || token !== verifyToken || challenge === null) {
    throw ApiError.forbidden('Webhook verification failed.');
  }

  response.status(200).type('text/plain').send(challenge);
}

whatsappWebhookRouter.get('/', async (request, response) => {
  await verifyWebhook(request, response, undefined);
});

whatsappWebhookRouter.get('/:webhookKey', async (request, response) => {
  await verifyWebhook(request, response, request.params.webhookKey);
});

async function receiveWebhook(
  request: express.Request,
  response: express.Response,
  webhookKey: string | undefined,
): Promise<void> {
  const account = await resolveWebhookAccount(webhookKey);

  if (!account.is_active) {
    throw new ApiError('ACCOUNT_INACTIVE', 'This WhatsApp account is inactive.');
  }

  await runWithWhatsappAccount(account, async () => {
    const settings = await getResolvedWhatsappSettings(getDb(), account.id);
    const secret = settings.whatsapp_app_secret;
    const signature = request.header('x-hub-signature-256');
    const body = Buffer.isBuffer(request.body) ? request.body : Buffer.from('');

    if (
      secret === null ||
      !verifyMetaSignature(body, signature ?? undefined, secret)
    ) {
      throw ApiError.forbidden('Webhook signature verification failed.');
    }

    let payload: MetaWebhookPayload;

    try {
      payload = JSON.parse(body.toString('utf8')) as MetaWebhookPayload;
    } catch {
      throw ApiError.validation(
        [{ field: 'body', issue: 'must be valid JSON' }],
        'Invalid JSON body.',
      );
    }

    try {
      await processMetaWebhook(getDb(), payload, { logger: request.log });
    } catch (error) {
      if (error instanceof UnknownWamidError) {
        throw new ApiError(
          'META_SEND_FAILED',
          'The message referenced by this status is not known yet.',
        );
      }

      throw error;
    }
  });

  response.status(200).json({ received: true });
}

whatsappWebhookRouter.post(
  '/',
  express.raw({ type: 'application/json', limit: '1mb' }),
  async (request, response) => {
    await receiveWebhook(request, response, undefined);
  },
);

whatsappWebhookRouter.post(
  '/:webhookKey',
  express.raw({ type: 'application/json', limit: '1mb' }),
  async (request, response) => {
    await receiveWebhook(request, response, request.params.webhookKey);
  },
);
