import { getWhatsappAccountId, getWhatsappAudienceId } from '@/lib/api-client';

export function whatsappQueryKey(...parts: unknown[]): unknown[] {
  return [
    'admin',
    'whatsapp',
    ...parts,
    getWhatsappAccountId() ?? 'no-account',
    getWhatsappAudienceId() ?? 'no-audience',
  ];
}

export function whatsappAccountQueryKey(...parts: unknown[]): unknown[] {
  return ['admin', 'whatsapp', ...parts, getWhatsappAccountId() ?? 'no-account'];
}
