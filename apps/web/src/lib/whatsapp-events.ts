import {
  whatsappInboxEventSchema,
  type WhatsappInboxEvent,
} from '@rbm/contracts';

import {
  apiOrigin,
  clearAccessToken,
  getAccessToken,
  getWhatsappAccountId,
  refreshAccessToken,
  SESSION_EXPIRED_EVENT,
} from './api-client';

export type WhatsappEventsStatus = 'connecting' | 'connected' | 'disconnected';

type EventListener = (event: WhatsappInboxEvent) => void;
type ReconnectListener = () => void;
type StatusListener = () => void;

const eventListeners = new Set<EventListener>();
const reconnectListeners = new Set<ReconnectListener>();
const statusListeners = new Set<StatusListener>();

let status: WhatsappEventsStatus = 'disconnected';
let controller: AbortController | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;
let hadConnection = false;
let generation = 0;
let running = false;

function notifyStatus(listeners: ReadonlySet<StatusListener>): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch {
      continue;
    }
  }
}

function setStatus(next: WhatsappEventsStatus): void {
  if (status === next) {
    return;
  }

  status = next;
  notifyStatus(statusListeners);
}

export function getWhatsappEventsStatus(): WhatsappEventsStatus {
  return status;
}

export function subscribeWhatsappEventsStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);

  return () => {
    statusListeners.delete(listener);
  };
}

function notifyEvent(event: WhatsappInboxEvent): void {
  for (const listener of [...eventListeners]) {
    try {
      listener(event);
    } catch {
      continue;
    }
  }
}

function notifyReconnect(): void {
  for (const listener of [...reconnectListeners]) {
    try {
      listener();
    } catch {
      continue;
    }
  }
}

async function refreshedAccessToken(): Promise<string> {
  try {
    return await refreshAccessToken();
  } catch (error) {
    clearAccessToken();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }

    throw error;
  }
}

function eventStreamUrl(): string {
  const accountId = getWhatsappAccountId();

  return accountId === null
    ? `${apiOrigin()}/v1/admin/whatsapp/events`
    : `${apiOrigin()}/v1/admin/whatsapp/events?account_id=${encodeURIComponent(accountId)}`;
}

async function openEventStream(token: string, signal: AbortSignal): Promise<Response> {
  const response = await fetch(eventStreamUrl(), {
    method: 'GET',
    headers: {
      Accept: 'text/event-stream',
      Authorization: `Bearer ${token}`,
    },
    credentials: 'include',
    cache: 'no-store',
    signal,
  });

  if (response.status !== 401) {
    return response;
  }

  try {
    await response.body?.cancel();
  } catch {
    // The body may already be closed.
  }

  const nextToken = await refreshedAccessToken();

  return fetch(eventStreamUrl(), {
    method: 'GET',
    headers: {
      Accept: 'text/event-stream',
      Authorization: `Bearer ${nextToken}`,
    },
    credentials: 'include',
    cache: 'no-store',
    signal,
  });
}

function handleEventBlock(block: string, attempt: number): void {
  const dataLines: string[] = [];

  for (const rawLine of block.split(/\r?\n/)) {
    if (rawLine.startsWith(':')) {
      continue;
    }

    const colon = rawLine.indexOf(':');
    const field = colon === -1 ? rawLine : rawLine.slice(0, colon);
    let value = colon === -1 ? '' : rawLine.slice(colon + 1);

    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    if (field === 'data') {
      dataLines.push(value);
    }
  }

  if (dataLines.length === 0) {
    return;
  }

  let decoded: unknown;

  try {
    decoded = JSON.parse(dataLines.join('\n'));
  } catch {
    return;
  }

  const parsed = whatsappInboxEventSchema.safeParse(decoded);

  if (!parsed.success || attempt !== generation || !running) {
    return;
  }

  notifyEvent(parsed.data);
}

async function readEventStream(body: ReadableStream<Uint8Array>, attempt: number): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    for (;;) {
      const { value, done } = await reader.read();

      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });

      for (;;) {
        const boundary = /\r?\n\r?\n/.exec(buffer);

        if (boundary === null) {
          break;
        }

        const block = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        handleEventBlock(block, attempt);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function scheduleReconnect(): void {
  if (!running || reconnectTimer !== null) {
    return;
  }

  failures += 1;
  const delay = Math.min(30_000, 1_000 * 2 ** Math.min(failures - 1, 5));
  const jitter = Math.floor(Math.random() * 250);

  setStatus('disconnected');
  reconnectTimer = setTimeout(
    () => {
      reconnectTimer = null;

      if (running) {
        void connect();
      }
    },
    delay + jitter,
  );
}

async function connect(): Promise<void> {
  if (!running) {
    return;
  }

  const attempt = ++generation;
  const abortController = new AbortController();
  controller = abortController;
  setStatus('connecting');

  try {
    let token = getAccessToken();

    if (token === null) {
      token = await refreshedAccessToken();
    }

    if (attempt !== generation || !running) {
      return;
    }

    const response = await openEventStream(token, abortController.signal);

    if (response.status === 401) {
      try {
        await response.body?.cancel();
      } catch {
        // The body may already be closed.
      }

      clearAccessToken();

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
      }

      throw new Error('WhatsApp event stream authentication failed.');
    }

    if (!response.ok || response.body === null) {
      throw new Error(`WhatsApp event stream failed with status ${response.status}.`);
    }

    if (attempt !== generation || !running) {
      abortController.abort();
      return;
    }

    failures = 0;
    const reconnected = hadConnection;
    hadConnection = true;
    setStatus('connected');

    if (reconnected) {
      notifyReconnect();
    }

    await readEventStream(response.body, attempt);
  } catch {
    // A failed or closed stream falls back to scheduled reconnect and polling.
  } finally {
    if (controller === abortController) {
      controller = null;
    }
  }

  if (attempt === generation) {
    scheduleReconnect();
  }
}

function start(): void {
  if (running) {
    return;
  }

  running = true;
  failures = 0;
  hadConnection = false;
  void connect();
}

function stop(): void {
  if (!running && controller === null && reconnectTimer === null) {
    setStatus('disconnected');
    return;
  }

  running = false;
  generation += 1;

  if (reconnectTimer !== null) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  if (controller !== null) {
    controller.abort();
    controller = null;
  }

  failures = 0;
  hadConnection = false;
  setStatus('disconnected');
}

export function subscribeWhatsappEvents(
  onEvent: EventListener,
  onReconnect?: ReconnectListener,
): () => void {
  eventListeners.add(onEvent);

  if (onReconnect !== undefined) {
    reconnectListeners.add(onReconnect);
  }

  start();

  return () => {
    eventListeners.delete(onEvent);

    if (onReconnect !== undefined) {
      reconnectListeners.delete(onReconnect);
    }

    if (eventListeners.size === 0) {
      stop();
    }
  };
}
