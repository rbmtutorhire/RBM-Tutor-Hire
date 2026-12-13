import { randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';

const otpLength = 6;
const saltBytes = 16;
const hashBytes = 32;

export function generateOtp(): string {
  return randomInt(0, 10 ** otpLength)
    .toString()
    .padStart(otpLength, '0');
}

export function hashOtp(otp: string): string {
  const salt = randomBytes(saltBytes);
  const hash = scryptSync(otp, salt, hashBytes);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

export function verifyOtpHash(otp: string, stored: string): boolean {
  const [saltHex, hashHex] = stored.split(':');

  if (saltHex === undefined || hashHex === undefined) {
    return false;
  }

  const salt = Buffer.from(saltHex, 'hex');
  const expected = Buffer.from(hashHex, 'hex');

  if (salt.length === 0 || expected.length === 0) {
    return false;
  }

  const actual = scryptSync(otp, salt, expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
