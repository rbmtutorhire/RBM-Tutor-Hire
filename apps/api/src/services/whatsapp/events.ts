import {
  whatsappInboxEventSchema,
  type WhatsappInboxEvent,
  type WhatsappInboxEventScope,
} from '@rbm/contracts';

import { getWhatsappAccountId } from './account-context.js';

type InboxEventListener = (event: WhatsappInboxEvent) => void;
type StreamCloser = () => void;

const listeners = new Set<InboxEventListener>();
const streamClosers = new Set<StreamCloser>();

export function publishWhatsappInboxEvent(input: {
  account_id?: string;
  conversation_id: string;
  scope: WhatsappInboxEventScope;
  occurred_at?: Date;
}): void {
  const event = whatsappInboxEventSchema.parse({
    type: 'inbox.updated',
    account_id: input.account_id ?? getWhatsappAccountId(),
    conversation_id: input.conversation_id,
    scope: input.scope,
    occurred_at: (input.occurred_at ?? new Date()).toISOString(),
  });

  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      continue;
    }
  }
}

export function subscribeWhatsappInboxEvents(listener: InboxEventListener): () => void {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

export function registerWhatsappEventStream(closer: StreamCloser): () => void {
  streamClosers.add(closer);

  return () => {
    streamClosers.delete(closer);
  };
}

export function closeWhatsappEventStreams(): void {
  for (const closer of [...streamClosers]) {
    streamClosers.delete(closer);

    try {
      closer();
    } catch {
      continue;
    }
  }
}

export function activeWhatsappEventStreamCount(): number {
  return streamClosers.size;
}

export function resetWhatsappEventHub(): void {
  listeners.clear();
  streamClosers.clear();
}
