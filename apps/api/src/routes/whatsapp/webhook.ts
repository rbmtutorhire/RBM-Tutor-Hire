import express, { Router } from 'express';

import { getDb } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';
import { verifyMetaSignature } from '../../lib/meta-signature.js';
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

whatsappWebhookRouter.get('/', async (request, response) => {
  const settings = await getResolvedWhatsappSettings(getDb());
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
});

whatsappWebhookRouter.post(
  '/',
  express.raw({ type: 'application/json', limit: '1mb' }),
  async (request, response) => {
    const settings = await getResolvedWhatsappSettings(getDb());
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

    response.status(200).json({ received: true });
  },
);
