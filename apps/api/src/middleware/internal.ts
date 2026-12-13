import { createHash, timingSafeEqual } from 'node:crypto';

import type { RequestHandler } from 'express';

import { internalJobToken } from '../config.js';
import { ApiError } from '../lib/errors.js';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export const requireInternalToken: RequestHandler = (request, _response, next) => {
  const provided = request.get('x-internal-token');

  if (provided === undefined || !timingSafeEqual(digest(provided), digest(internalJobToken()))) {
    next(ApiError.forbidden('Internal access is required.'));
    return;
  }

  next();
};
