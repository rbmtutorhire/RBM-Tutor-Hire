import { AsyncLocalStorage } from 'node:async_hooks';

import type { wa_audiences } from '../../generated/prisma/client.js';

interface WhatsappAudienceContext {
  audienceId: string;
  audience?: wa_audiences;
}

const storage = new AsyncLocalStorage<WhatsappAudienceContext>();

export function runWithWhatsappAudience<T>(
  audience: Pick<wa_audiences, 'id'> &
    Partial<
      Pick<wa_audiences, 'account_id' | 'name' | 'is_default' | 'is_active' | 'created_at' | 'updated_at'>
    >,
  callback: () => T,
): T {
  return storage.run({ audienceId: audience.id, audience: audience as wa_audiences }, callback);
}

export function getWhatsappAudience(): wa_audiences | undefined {
  return storage.getStore()?.audience;
}

export function getWhatsappAudienceId(): string {
  const auditId = storage.getStore()?.audienceId;

  if (auditId === undefined) {
    throw new Error('No WhatsApp audience context is available.');
  }

  return auditId;
}
