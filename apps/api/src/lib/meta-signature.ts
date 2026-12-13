import { createHmac, timingSafeEqual } from 'node:crypto';

export function metaSignature(rawBody: Buffer, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

export function verifyMetaSignature(
  rawBody: Buffer,
  header: string | undefined,
  secret: string,
): boolean {
  if (header === undefined || header.length === 0) {
    return false;
  }

  const expected = Buffer.from(metaSignature(rawBody, secret), 'utf8');
  const received = Buffer.from(header.trim().toLowerCase(), 'utf8');

  return expected.length === received.length && timingSafeEqual(expected, received);
}
