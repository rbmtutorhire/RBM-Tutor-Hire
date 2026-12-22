import type { Logger } from 'pino';

import type { Db } from '../../lib/db.js';
import { ApiError } from '../../lib/errors.js';
import { putObject } from '../../lib/storage.js';
import {
  downloadMedia,
  getMedia,
  GraphRequestError,
  type GraphMediaDownload,
} from './graph.js';
import { getWhatsappAccountId } from './account-context.js';
import { publishWhatsappInboxEvent } from './events.js';
import { getResolvedWhatsappSettings } from './settings.js';

export type InboundMediaFetch = (mediaId: string) => Promise<GraphMediaDownload>;
export type InboundMediaStore = (
  key: string,
  bytes: Uint8Array,
  contentType: string | null,
) => Promise<void>;

export type InboundMediaJobOptions = {
  fetchMedia?: InboundMediaFetch;
  storeMedia?: InboundMediaStore;
  now?: Date;
  batchSize?: number;
};

export type InboundMediaJobResult = {
  processed: number;
  stored: number;
  failed: number;
  expired: number;
  retried: number;
};

type PendingMediaMessage = {
  id: string;
  conversation_id: string;
  media_id: string | null;
  download_attempts: number;
};

const mediaBatchSize = 20;
const mediaPendingAgeMs = 5 * 1000;
const mediaMaxAttempts = 3;

export async function fetchInboundMedia(
  db: Db,
  mediaId: string,
): Promise<GraphMediaDownload> {
  const settings = await getResolvedWhatsappSettings(db, getWhatsappAccountId());

  if (settings.whatsapp_access_token === null) {
    throw new ApiError(
      'WHATSAPP_NOT_CONFIGURED',
      'WhatsApp is not configured. Add the access token in Settings.',
    );
  }

  const media = await getMedia(
    {
      version: settings.meta_graph_version,
      accessToken: settings.whatsapp_access_token,
    },
    mediaId,
  );

  const download = await downloadMedia(media.url);

  return {
    bytes: download.bytes,
    contentType: download.contentType ?? media.mimeType,
  };
}

export function inboundMediaStorageKey(
  conversationId: string,
  messageId: string,
): string {
  return `wa/inbound/${getWhatsappAccountId()}/${conversationId}/${messageId}`;
}

async function retryOrFail(
  db: Db,
  message: PendingMediaMessage,
): Promise<'retried' | 'failed'> {
  const attempts = message.download_attempts + 1;

  if (attempts >= mediaMaxAttempts) {
    await db.wa_messages.update({
      where: { id: message.id, account_id: getWhatsappAccountId() },
      data: { download_attempts: attempts, download_status: 'failed' },
    });
    return 'failed';
  }

  await db.wa_messages.update({
    where: { id: message.id, account_id: getWhatsappAccountId() },
    data: { download_attempts: attempts, download_status: 'pending' },
  });
  return 'retried';
}

async function downloadPendingMessage(
  db: Db,
  message: PendingMediaMessage,
  options: InboundMediaJobOptions,
): Promise<'stored' | 'failed' | 'expired' | 'retried'> {
  if (message.media_id === null) {
    return 'failed';
  }

  let download: GraphMediaDownload;

  try {
    download = await (options.fetchMedia ?? ((mediaId) => fetchInboundMedia(db, mediaId)))(
      message.media_id,
    );
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (error instanceof GraphRequestError && error.status === 404) {
      await db.wa_messages.update({
        where: { id: message.id, account_id: getWhatsappAccountId() },
        data: {
          download_status: 'expired',
          download_error_code: null,
          storage_key: null,
        },
      });
      return 'expired';
    }

    if (error instanceof GraphRequestError && error.code === 'MEDIA_TOO_LARGE') {
      await db.wa_messages.update({
        where: { id: message.id, account_id: getWhatsappAccountId() },
        data: {
          download_status: 'failed',
          download_error_code: 'MEDIA_TOO_LARGE',
        },
      });
      return 'failed';
    }

    return retryOrFail(db, message);
  }

  try {
    await (options.storeMedia ?? putObject)(
      inboundMediaStorageKey(message.conversation_id, message.id),
      download.bytes,
      download.contentType,
    );
  } catch {
    return retryOrFail(db, message);
  }

  await db.wa_messages.update({
    where: { id: message.id, account_id: getWhatsappAccountId() },
    data: {
      storage_key: inboundMediaStorageKey(message.conversation_id, message.id),
      mime_type: download.contentType,
      download_status: 'stored',
      download_error_code: null,
    },
  });

  return 'stored';
}

export async function fetchPendingInboundMedia(
  db: Db,
  options: InboundMediaJobOptions = {},
): Promise<InboundMediaJobResult> {
  const now = options.now ?? new Date();
  const batchSize = options.batchSize ?? mediaBatchSize;
  const pendingBefore = new Date(now.getTime() - mediaPendingAgeMs);

  const accountId = getWhatsappAccountId();
  const messages = await db.wa_messages.findMany({
    where: {
      account_id: accountId,
      direction: 'inbound',
      download_status: 'pending',
      media_id: { not: null },
      download_attempts: { lt: mediaMaxAttempts },
      sent_at: { lt: pendingBefore },
    },
    orderBy: [{ sent_at: 'asc' }, { id: 'asc' }],
    take: batchSize,
    select: {
      id: true,
      conversation_id: true,
      media_id: true,
      download_attempts: true,
    },
  });

  const result: InboundMediaJobResult = {
    processed: 0,
    stored: 0,
    failed: 0,
    expired: 0,
    retried: 0,
  };

  for (const message of messages) {
    result.processed += 1;
    const outcome = await downloadPendingMessage(db, message, options);
    result[outcome] += 1;

    if (outcome !== 'retried') {
      publishWhatsappInboxEvent({
        account_id: accountId,
        conversation_id: message.conversation_id,
        scope: 'thread',
      });
    }
  }

  return result;
}

export async function runInboundMediaFetch(
  db: Db,
  logger: Logger,
): Promise<void> {
  const started = Date.now();

  try {
    const result = await fetchPendingInboundMedia(db);
    logger.info(
      {
        job: 'W-J3',
        processed: result.processed,
        failed: result.failed,
        expired: result.expired,
        retried: result.retried,
        duration_ms: Date.now() - started,
      },
      'WhatsApp inbound media fetch finished',
    );
  } catch (error) {
    logger.error(
      {
        err: error,
        job: 'W-J3',
        duration_ms: Date.now() - started,
      },
      'WhatsApp inbound media fetch failed',
    );
  }
}
