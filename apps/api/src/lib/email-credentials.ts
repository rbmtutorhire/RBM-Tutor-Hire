import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { emailCredentialsKey } from '../config.js';

const encryptedPrefix = 'enc:v1:';
const additionalData = Buffer.from('rbm-email-credential-v1', 'utf8');

function credentialError(): Error {
  return new Error(
    'Email provider credentials cannot be decrypted. Check EMAIL_CREDENTIALS_KEY or WHATSAPP_CREDENTIALS_KEY.',
  );
}

export function isEncryptedEmailCredential(value: string): boolean {
  return value.startsWith(encryptedPrefix);
}

export function encryptEmailCredential(plainText: string): string {
  if (isEncryptedEmailCredential(plainText)) {
    return plainText;
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', emailCredentialsKey(), iv);
  cipher.setAAD(additionalData);
  const ciphertext = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${encryptedPrefix}${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptEmailCredential(value: string): string {
  if (!isEncryptedEmailCredential(value)) {
    return value;
  }

  const parts = value.slice(encryptedPrefix.length).split(':');

  if (parts.length !== 3) {
    throw credentialError();
  }

  try {
    const [ivEncoded, tagEncoded, ciphertextEncoded] = parts as [string, string, string];
    const iv = Buffer.from(ivEncoded, 'base64');
    const authTag = Buffer.from(tagEncoded, 'base64');
    const ciphertext = Buffer.from(ciphertextEncoded, 'base64');

    if (iv.length !== 12 || authTag.length !== 16) {
      throw credentialError();
    }

    const decipher = createDecipheriv('aes-256-gcm', emailCredentialsKey(), iv);
    decipher.setAAD(additionalData);
    decipher.setAuthTag(authTag);

    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch (error) {
    if (error instanceof Error && error.message.includes('cannot be decrypted')) {
      throw error;
    }

    throw credentialError();
  }
}
