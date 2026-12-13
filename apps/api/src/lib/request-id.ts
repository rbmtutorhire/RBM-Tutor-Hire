import { randomUUID } from 'node:crypto';

import type { Request, Response } from 'express';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function requestIdMiddleware(request: Request, response: Response, next: () => void): void {
  const supplied = request.header('x-request-id');
  const requestId = supplied && uuidPattern.test(supplied) ? supplied : randomUUID();

  response.locals.requestId = requestId;
  response.setHeader('X-Request-Id', requestId);
  next();
}

export function getRequestId(response: Response): string {
  const value: unknown = response.locals.requestId;
  return typeof value === 'string' ? value : randomUUID();
}
