import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { Algorithm, hash, verify } from '@node-rs/argon2';
import type { CookieOptions, Request, Response } from 'express';
import { errors, SignJWT, jwtVerify, type JWTPayload } from 'jose';

import { allowedWebOrigins, config, jwtSigningKey, webBaseUrl } from '../config.js';
import { ApiError } from './errors.js';

const argonOptions = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export async function hashPassword(password: string): Promise<string> {
  return hash(password, argonOptions);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return verify(passwordHash, password, argonOptions);
}

export function newOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function newFamilyId(): string {
  return randomUUID();
}

export function humanCode(prefix: 'TCH' | 'SCH'): string {
  return `${prefix}-${randomBytes(5).toString('hex').toUpperCase()}`;
}

export async function signAccessToken(userId: string, accessVersion?: number): Promise<string> {
  const issuedAt = Math.floor(Date.now() / 1000);

  return new SignJWT(accessVersion === undefined ? {} : { av: accessVersion })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(config.AUTH_JWT_ISSUER)
    .setAudience(config.AUTH_JWT_AUDIENCE)
    .setSubject(userId)
    .setIssuedAt(issuedAt)
    .setExpirationTime(issuedAt + config.AUTH_ACCESS_TTL_SECONDS)
    .sign(jwtSigningKey());
}

export async function verifyAccessToken(token: string): Promise<JWTPayload> {
  try {
    const { payload } = await jwtVerify(token, jwtSigningKey(), {
      issuer: config.AUTH_JWT_ISSUER,
      audience: config.AUTH_JWT_AUDIENCE,
    });
    return payload;
  } catch (error) {
    if (error instanceof errors.JWTExpired) {
      throw new ApiError('AUTH_EXPIRED', 'Your session has expired.');
    }
    throw new ApiError('AUTH_INVALID', 'Authentication is required.');
  }
}

export function refreshCookieOptions(
  maxAge = config.AUTH_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
): CookieOptions {
  return {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/v1/auth',
    maxAge,
  };
}

export function setRefreshCookie(response: Response, token: string, maxAge?: number): void {
  response.cookie(config.AUTH_COOKIE_NAME, token, refreshCookieOptions(maxAge));
}

export function clearRefreshCookie(response: Response): void {
  response.clearCookie(config.AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/v1/auth',
  });
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.get('cookie');

  if (header === undefined) {
    return undefined;
  }

  for (const part of header.split(';')) {
    const separator = part.indexOf('=');

    if (separator === -1) {
      continue;
    }

    if (part.slice(0, separator).trim() !== name) {
      continue;
    }

    const value = part.slice(separator + 1).trim();

    try {
      return decodeURIComponent(value);
    } catch {
      return undefined;
    }
  }

  return undefined;
}

export function bearerToken(request: Request): string | undefined {
  const authorization = request.get('authorization');

  if (authorization === undefined) {
    return undefined;
  }

  const [scheme, token] = authorization.split(' ');

  if (scheme?.toLowerCase() !== 'bearer' || token === undefined || token.length === 0) {
    return undefined;
  }

  return token;
}

export function assertAllowedOrigin(request: Request): void {
  const origin = request.get('origin');

  if (origin === undefined || !allowedWebOrigins().includes(origin)) {
    throw ApiError.forbidden('Request origin is not allowed.');
  }
}

export function verificationUrl(token: string): string {
  const url = new URL('/auth/verify-email', webBaseUrl());
  url.searchParams.set('token', token);
  return url.toString();
}

export function passwordResetUrl(token: string): string {
  const url = new URL('/auth/reset-password', webBaseUrl());
  url.searchParams.set('token', token);
  return url.toString();
}

export function adminInviteUrl(token: string): string {
  const url = new URL('/auth/invite', webBaseUrl());
  url.searchParams.set('token', token);
  return url.toString();
}

export function refreshSessionExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + config.AUTH_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
}
