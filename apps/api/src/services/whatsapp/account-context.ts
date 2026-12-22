import { AsyncLocalStorage } from 'node:async_hooks';

import type { wa_accounts } from '../../generated/prisma/client.js';

export const DEFAULT_WHATSAPP_ACCOUNT_ID = '00000000-0000-4000-8000-000000000001';

interface WhatsappAccountContext {
  accountId: string;
  account?: wa_accounts;
}

const storage = new AsyncLocalStorage<WhatsappAccountContext>();

export function runWithWhatsappAccount<T>(
  account: Pick<wa_accounts, 'id'> & Partial<Pick<wa_accounts, 'name' | 'timezone' | 'is_active' | 'is_default' | 'webhook_key' | 'created_at' | 'updated_at'>>,
  callback: () => T,
): T {
  return storage.run({ accountId: account.id, account: account as wa_accounts }, callback);
}

export function getWhatsappAccount(): wa_accounts | undefined {
  return storage.getStore()?.account;
}

export function getWhatsappAccountId(): string {
  return storage.getStore()?.accountId ?? DEFAULT_WHATSAPP_ACCOUNT_ID;
}
