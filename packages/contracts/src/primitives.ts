import { z } from 'zod';

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email());
export const mobileSchema = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, 'must be a 10-digit Indian mobile number');

const commonPasswords = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '11111111',
  'password',
  'password1',
  'password123',
  'qwerty123',
  'qwertyuiop',
  'admin123',
  'admin@123',
  'letmein',
  'welcome',
  'welcome1',
  'iloveyou',
  'abc12345',
  'football',
  'baseball',
  'sunshine',
  'princess',
  'dragon',
  'monkey',
  'teacher123',
  'school123',
]);

export const passwordSchema = z
  .string()
  .min(8)
  .max(128)
  .refine((value) => !commonPasswords.has(value.toLowerCase()), 'is too common');
