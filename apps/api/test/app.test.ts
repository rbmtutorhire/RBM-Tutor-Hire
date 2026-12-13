import pino from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import { ApiError } from '../src/lib/errors.js';

const logger = pino({ level: 'silent' });

function testApp() {
  return createApp({ logger });
}

describe('API foundation', () => {
  it('serves the liveness contract without leaking environment details', async () => {
    const response = await request(testApp()).get('/healthz').expect(200);

    expect(response.body).toEqual({ success: true, data: { status: 'ok' } });
    expect(response.headers['x-request-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('echoes a supplied valid request id', async () => {
    const requestId = '11111111-1111-4111-8111-111111111111';
    const response = await request(testApp())
      .get('/healthz')
      .set('X-Request-Id', requestId)
      .expect(200);

    expect(response.headers['x-request-id']).toBe(requestId);
  });

  it('returns the registered error envelope for unknown routes', async () => {
    const response = await request(testApp()).get('/missing').expect(404);

    expect(response.body).toEqual({
      success: false,
      error: {
        code: 'NOT_FOUND',
        message: 'Resource not found.',
      },
    });
    expect(response.body.error).not.toHaveProperty('request_id');
  });

  it('rejects malformed JSON as a validation error', async () => {
    const response = await request(testApp())
      .post('/missing')
      .set('Content-Type', 'application/json')
      .send('{"broken"')
      .expect(400);

    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.fields).toEqual([{ field: 'body', issue: 'must be valid JSON' }]);
  });

  it('hides unhandled errors and correlates them with the request id', async () => {
    const app = createApp({
      logger,
      register: (instance) => {
        instance.get('/__boom', () => {
          throw new Error('secret database detail');
        });
      },
    });

    const response = await request(app).get('/__boom').expect(500);
    const requestId = response.headers['x-request-id'];

    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(response.body.error.request_id).toBe(requestId);
    expect(JSON.stringify(response.body)).not.toContain('secret database detail');
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });

  it('keeps field details only on 400 responses', async () => {
    const app = createApp({
      logger,
      register: (instance) => {
        instance.get('/__conflict', () => {
          throw new ApiError('ALREADY_EXISTS', 'Account already exists.', {
            fields: [{ field: 'email', issue: 'already registered' }],
          });
        });
      },
    });

    const response = await request(app).get('/__conflict').expect(409);

    expect(response.body).toEqual({
      success: false,
      error: { code: 'ALREADY_EXISTS', message: 'Account already exists.' },
    });
  });
});
