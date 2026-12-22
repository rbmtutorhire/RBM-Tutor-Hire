import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { whatsappCredentialsKey } from '../config.js';
import { ApiError } from './errors.js';

const encryptedPrefix = 'enc:v1:';
const additionalData = Buffer.from('rbm-whatsapp-credential-v1', 'utf8');

function credentialError(): ApiError {
  return new ApiError(
    'WHATSAPP_NOT_CONFIGURED',
    'WhatsApp credentials cannot be decrypted. Check WHATSAPP_CREDENTIALS_KEY.',
  );
}

export function isEncryptedWhatsappCredential(value: string): boolean {
  return value.startsWith(encryptedPrefix);
}

export function encryptWhatsappCredential(plainText: string): string {
  if (isEncryptedWhatsappCredential(plainText)) {
    return plainText;
  }

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', whatsappCredentialsKey(), iv);
  cipher.setAAD(additionalData);
  const ciphertext = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${encryptedPrefix}${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptWhatsappCredential(value: string): string {
  if (!isEncryptedWhatsappCredential(value)) {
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

    const decipher = createDecipheriv('aes-256-gcm', whatsappCredentialsKey(), iv);
    decipher.setAAD(additionalData);
    decipher.setAuthTag(authTag);

    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    throw credentialError();
  }
}
