import {
  ERROR_STATUS,
  type ActiveErrorCode,
  type ErrorBody,
  type ErrorField,
} from '@rbm/contracts';
import type { ErrorRequestHandler, Response } from 'express';

import { getRequestId } from './request-id.js';

export class ApiError extends Error {
  readonly code: ActiveErrorCode;
  readonly status: number;
  readonly fields?: ErrorField[];
  readonly details?: Record<string, unknown>;
  readonly retryAfterSeconds?: number;

  constructor(
    code: ActiveErrorCode,
    message: string,
    options: {
      fields?: ErrorField[];
      details?: Record<string, unknown>;
      retryAfterSeconds?: number;
    } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = ERROR_STATUS[code];
    this.fields = options.fields;
    this.details = options.details;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }

  static validation(fields: ErrorField[], message = 'Request validation failed.'): ApiError {
    return new ApiError('VALIDATION_ERROR', message, { fields });
  }

  static notFound(message = 'Resource not found.'): ApiError {
    return new ApiError('NOT_FOUND', message);
  }

  static forbidden(message = 'You do not have permission to perform this action.'): ApiError {
    return new ApiError('FORBIDDEN', message);
  }
}

const fallbackMessages: Partial<Record<ActiveErrorCode, string>> = {
  INTERNAL_ERROR: 'An unexpected error occurred.',
  VALIDATION_ERROR: 'Request validation failed.',
  AUTH_INVALID: 'Authentication is required.',
  AUTH_EXPIRED: 'Your session has expired.',
  INVALID_CREDENTIALS: 'Email or password is incorrect.',
  EMAIL_NOT_VERIFIED: 'Verify your email before signing in.',
  ACCOUNT_SUSPENDED: 'This account is suspended.',
  ACCOUNT_LOCKED: 'Too many failed sign-in attempts. Try again later.',
  RATE_LIMITED: 'Too many requests. Try again later.',
  NOT_FOUND: 'Resource not found.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  ALREADY_EXISTS: 'The resource already exists.',
  NOTIFICATION_NOT_RETRYABLE: 'This notification cannot be retried.',
};

export function errorMessage(code: ActiveErrorCode): string {
  return fallbackMessages[code] ?? 'The request could not be completed.';
}

export function buildErrorBody(error: ApiError, requestId: string): ErrorBody {
  const body: ErrorBody = {
    code: error.code,
    message: error.message,
  };

  if (error.status === 400 && error.fields !== undefined) {
    body.fields = error.fields;
  }

  if (
    (error.code === 'INVOICE_EXISTS' || error.code === 'CONTACT_EXISTS') &&
    error.details !== undefined
  ) {
    body.details = error.details;
  }

  if (error.status === 500) {
    body.request_id = requestId;
  }

  return body;
}

export function sendError(response: Response, error: ApiError): void {
  const requestId = getRequestId(response);

  if (error.retryAfterSeconds !== undefined) {
    response.setHeader('Retry-After', String(error.retryAfterSeconds));
  }

  response.status(error.status).json({
    success: false,
    error: buildErrorBody(error, requestId),
  });
}

function isJsonSyntaxError(error: unknown): boolean {
  return (
    error instanceof SyntaxError &&
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    error.status === 400
  );
}

export const errorHandler: ErrorRequestHandler = (error, request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  if (isJsonSyntaxError(error)) {
    sendError(
      response,
      ApiError.validation([{ field: 'body', issue: 'must be valid JSON' }], 'Invalid JSON body.'),
    );
    return;
  }

  if (error instanceof ApiError) {
    if (error.status === 500) {
      request.log.error({ err: error }, 'request failed');
    }

    sendError(response, error);
    return;
  }

  request.log.error({ err: error }, 'unhandled request error');

  sendError(response, new ApiError('INTERNAL_ERROR', errorMessage('INTERNAL_ERROR')));
};
