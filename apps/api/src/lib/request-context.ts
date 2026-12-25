import { AsyncLocalStorage } from 'node:async_hooks';

export type RequestAuditActor = {
  userId: string;
  email: string;
  full_name: string | null;
};

type RequestAuditStore = {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  actor: RequestAuditActor | null;
  explicitAudit: boolean;
};

const storage = new AsyncLocalStorage<RequestAuditStore>();

export function runWithRequestContext(
  input: Omit<RequestAuditStore, 'actor' | 'explicitAudit'>,
  callback: () => void,
): void {
  storage.run({ ...input, actor: null, explicitAudit: false }, callback);
}

export function currentRequestContext(): RequestAuditStore | undefined {
  return storage.getStore();
}

export function setRequestActor(actor: RequestAuditActor): void {
  const store = storage.getStore();

  if (store !== undefined) {
    store.actor = actor;
  }
}

export function markRequestAudited(): void {
  const store = storage.getStore();

  if (store !== undefined) {
    store.explicitAudit = true;
  }
}
