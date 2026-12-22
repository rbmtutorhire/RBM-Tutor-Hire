import { describe, expect, it } from 'vitest';

import { config } from '../src/config.js';
import { createLeaderLock } from '../src/services/whatsapp/scheduler-lock.js';

const dbEnabled = config.DATABASE_URL !== undefined;
const lockKey = 724100199;

describe.skipIf(!dbEnabled)('WhatsApp scheduler leader lock', () => {
  it('allows one holder at a time and reacquires after release', async () => {
    const first = createLeaderLock(config.DATABASE_URL!, lockKey);
    const second = createLeaderLock(config.DATABASE_URL!, lockKey);

    try {
      expect(await first.acquire()).toBe(true);
      expect(await second.acquire()).toBe(false);
      await first.release();
      expect(await second.acquire()).toBe(true);
    } finally {
      await first.end();
      await second.end();
    }
  });
});
