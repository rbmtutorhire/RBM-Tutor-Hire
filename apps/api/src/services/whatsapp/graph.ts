const graphBaseUrl = 'https://graph.facebook.com';
const graphTimeoutMs = 15_000;
const graphRetryDelayMs = 500;

export interface GraphCredentials {
  version: string;
  accessToken: string;
}

export interface GraphTemplateStatus {
  id: string;
  name: string;
  language: string;
  status: string;
  category?: string;
  rejected_reason?: string | null;
}

export interface GraphTemplateSubmission {
  id: string;
  status?: string;
  category?: string;
}

export interface GraphTemplatePayload {
  name: string;
  language: string;
  category: string;
  components: Array<Record<string, unknown>>;
}

export interface GraphTemplateSendPayload {
  to: string;
  templateName: string;
  language: string;
  components: Array<Record<string, unknown>>;
}

export interface GraphTextSendPayload {
  to: string;
  body: string;
}

export interface GraphSendResult {
  messageId: string;
}

export interface GraphMediaInfo {
  url: string;
  mimeType: string | null;
  fileSize: number | null;
}

export interface GraphMediaDownload {
  bytes: Uint8Array;
  contentType: string | null;
}

const maximumMediaBytes = 16 * 1024 * 1024;

export interface GraphPhoneNumberHealth {
  qualityRating: string | null;
  messagingLimitTier: string | null;
  throughput: number | null;
}

export interface WhatsappTemplateSender {
  sendTemplate(payload: GraphTemplateSendPayload): Promise<GraphSendResult>;
}

export interface WhatsappSender extends WhatsappTemplateSender {
  sendText(payload: GraphTextSendPayload): Promise<GraphSendResult>;
}

interface GraphErrorBody {
  error?: {
    code?: number | string;
    message?: string;
    type?: string;
  };
}

export class GraphRequestError extends Error {
  readonly status: number;
  readonly code: number | string | null;
  readonly type: string | null;

  constructor(
    message: string,
    options: {
      status: number;
      code?: number | string | null;
      type?: string | null;
    },
  ) {
    super(message);
    this.name = 'GraphRequestError';
    this.status = options.status;
    this.code = options.code ?? null;
    this.type = options.type ?? null;
  }
}

function graphUrl(
  credentials: GraphCredentials,
  path: string,
  query?: Record<string, string | undefined>,
): string {
  const url = new URL(`${graphBaseUrl}/${credentials.version}/${path}`);

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) {
      url.searchParams.set(key, value);
    }
  }

  return url.toString();
}

function parseGraphError(body: string): GraphErrorBody {
  try {
    const parsed: unknown = JSON.parse(body);

    if (typeof parsed === 'object' && parsed !== null && 'error' in parsed) {
      return parsed as GraphErrorBody;
    }
  } catch {
    return {};
  }

  return {};
}

function errorMessage(status: number, body: string, parsed: GraphErrorBody): string {
  const message = parsed.error?.message?.trim();

  if (message !== undefined && message.length > 0) {
    return message;
  }

  return status >= 500 ? 'Meta is temporarily unavailable.' : 'Meta rejected the template request.';
}

async function wait(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function graphRequest<T>(
  credentials: GraphCredentials,
  path: string,
  options: {
    method: 'GET' | 'POST';
    query?: Record<string, string | undefined>;
    body?: unknown;
  },
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let response: Response;

    try {
      response = await fetch(graphUrl(credentials, path, options.query), {
        method: options.method,
        headers: {
          Authorization: `Bearer ${credentials.accessToken}`,
          Accept: 'application/json',
          ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(graphTimeoutMs),
      });
    } catch {
      if (attempt === 0) {
        await wait(graphRetryDelayMs);
        continue;
      }

      throw new GraphRequestError('Meta could not be reached.', { status: 0 });
    }

    const text = await response.text();

    if (response.ok) {
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new GraphRequestError('Meta returned an invalid response.', {
          status: response.status,
        });
      }
    }

    const parsed = parseGraphError(text);
    const error = new GraphRequestError(errorMessage(response.status, text, parsed), {
      status: response.status,
      code: parsed.error?.code ?? null,
      type: parsed.error?.type ?? null,
    });

    if (response.status >= 500 && attempt === 0) {
      await wait(graphRetryDelayMs);
      continue;
    }

    throw error;
  }

  throw new GraphRequestError('Meta could not be reached.', { status: 0 });
}

export async function submitTemplate(
  credentials: GraphCredentials,
  wabaId: string,
  payload: GraphTemplatePayload,
): Promise<GraphTemplateSubmission> {
  return graphRequest<GraphTemplateSubmission>(
    credentials,
    `${encodeURIComponent(wabaId)}/message_templates`,
    { method: 'POST', body: payload },
  );
}

export async function listTemplates(
  credentials: GraphCredentials,
  wabaId: string,
  name?: string,
): Promise<GraphTemplateStatus[]> {
  const response = await graphRequest<{ data?: GraphTemplateStatus[] }>(
    credentials,
    `${encodeURIComponent(wabaId)}/message_templates`,
    {
      method: 'GET',
      query: {
        fields: 'id,name,status,category,language,rejected_reason,components',
        ...(name === undefined ? {} : { name }),
      },
    },
  );

  return Array.isArray(response.data) ? response.data : [];
}

export function isRetryableGraphError(error: unknown): boolean {
  if (!(error instanceof GraphRequestError)) {
    return false;
  }

  return (
    error.status === 429 ||
    error.status >= 500 ||
    error.code === 130429 ||
    error.code === 131048 ||
    error.code === 131016
  );
}

export async function getMedia(
  credentials: GraphCredentials,
  mediaId: string,
): Promise<GraphMediaInfo> {
  const response = await graphRequest<{
    url?: string;
    mime_type?: string;
    file_size?: number;
  }>(credentials, encodeURIComponent(mediaId), { method: 'GET' });

  if (typeof response.url !== 'string' || response.url.length === 0) {
    throw new GraphRequestError('Meta did not return a media URL.', { status: 200 });
  }

  return {
    url: response.url,
    mimeType: typeof response.mime_type === 'string' ? response.mime_type : null,
    fileSize: typeof response.file_size === 'number' ? response.file_size : null,
  };
}

export async function downloadMedia(url: string): Promise<GraphMediaDownload> {
  const response = await fetch(url);

  if (!response.ok) {
    throw new GraphRequestError(`Media download failed with status ${response.status}.`, {
      status: response.status,
    });
  }

  const contentLength = Number(response.headers.get('content-length'));

  if (Number.isFinite(contentLength) && contentLength > maximumMediaBytes) {
    throw new GraphRequestError('Media is larger than 16 MB.', {
      status: 422,
      code: 'MEDIA_TOO_LARGE',
    });
  }

  const bytes = new Uint8Array(await response.arrayBuffer());

  if (bytes.byteLength > maximumMediaBytes) {
    throw new GraphRequestError('Media is larger than 16 MB.', {
      status: 422,
      code: 'MEDIA_TOO_LARGE',
    });
  }

  return {
    bytes,
    contentType: response.headers.get('content-type'),
  };
}

function sentMessageId(response: { messages?: Array<{ id?: string }> }): GraphSendResult {
  const messageId = response.messages?.[0]?.id;

  if (typeof messageId !== 'string' || messageId.length === 0) {
    throw new GraphRequestError('Meta did not return a message id.', { status: 200 });
  }

  return { messageId };
}

export async function sendText(
  credentials: GraphCredentials,
  phoneNumberId: string,
  payload: GraphTextSendPayload,
): Promise<GraphSendResult> {
  const response = await graphRequest<{ messages?: Array<{ id?: string }> }>(
    credentials,
    `${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: 'POST',
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: payload.to,
        type: 'text',
        text: { body: payload.body },
      },
    },
  );

  return sentMessageId(response);
}

export async function sendTemplate(
  credentials: GraphCredentials,
  phoneNumberId: string,
  payload: GraphTemplateSendPayload,
): Promise<GraphSendResult> {
  const response = await graphRequest<{ messages?: Array<{ id?: string }> }>(
    credentials,
    `${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: 'POST',
      body: {
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: payload.to,
        type: 'template',
        template: {
          name: payload.templateName,
          language: { code: payload.language },
          components: payload.components,
        },
      },
    },
  );

  return sentMessageId(response);
}

function numericThroughput(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.trunc(value);
  }

  if (typeof value === 'string' && /^[0-9]+$/.test(value)) {
    return Number(value);
  }

  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;

    for (const key of ['value', 'level', 'throughput']) {
      const parsed = numericThroughput(record[key]);

      if (parsed !== null) {
        return parsed;
      }
    }
  }

  return null;
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

function usesPortfolioMessagingLimit(version: string): boolean {
  const major = Number(version.replace(/^v/i, '').split('.')[0]);
  return Number.isFinite(major) && major >= 24;
}

export async function getPhoneNumberHealth(
  credentials: GraphCredentials,
  phoneNumberId: string,
): Promise<GraphPhoneNumberHealth> {
  const portfolioLimit = usesPortfolioMessagingLimit(credentials.version);
  const response = await graphRequest<{
    quality_rating?: unknown;
    messaging_limit_tier?: unknown;
    whatsapp_business_manager_messaging_limit?: unknown;
    throughput?: unknown;
  }>(credentials, encodeURIComponent(phoneNumberId), {
    method: 'GET',
    query: {
      fields: portfolioLimit
        ? 'quality_rating,whatsapp_business_manager_messaging_limit,throughput'
        : 'quality_rating,messaging_limit_tier,throughput',
    },
  });

  return {
    qualityRating: nonEmptyString(response.quality_rating),
    messagingLimitTier:
      nonEmptyString(response.whatsapp_business_manager_messaging_limit) ??
      nonEmptyString(response.messaging_limit_tier),
    throughput: numericThroughput(response.throughput),
  };
}

export function createGraphSender(
  credentials: GraphCredentials,
  phoneNumberId: string,
): WhatsappSender {
  return {
    sendTemplate: async (payload) => sendTemplate(credentials, phoneNumberId, payload),
    sendText: async (payload) => sendText(credentials, phoneNumberId, payload),
  };
}

let simulatorSequence = 0;

function simulatorMessageId(): GraphSendResult {
  simulatorSequence += 1;

  return {
    messageId: `wamid.simulator.${Date.now()}.${simulatorSequence}`,
  };
}

export function createSimulatorSender(): WhatsappSender {
  return {
    sendTemplate: async () => simulatorMessageId(),
    sendText: async () => simulatorMessageId(),
  };
}
