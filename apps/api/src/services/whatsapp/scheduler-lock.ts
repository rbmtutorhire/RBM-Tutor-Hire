import pg from 'pg';

export interface LeaderLock {
  acquire(): Promise<boolean>;
  release(): Promise<void>;
  end(): Promise<void>;
  setLostHandler(handler: (() => void) | null): void;
}

export function createLeaderLock(
  connectionString: string,
  key: number,
): LeaderLock {
  let client: pg.Client | null = null;
  let holding = false;
  let lostHandler: (() => void) | null = null;

  const dropClient = async (): Promise<void> => {
    const current = client;
    client = null;
    holding = false;

    if (current !== null) {
      await current.end().catch(() => undefined);
    }
  };

  const release = async (): Promise<void> => {
    const current = client;

    if (current === null) {
      return;
    }

    client = null;
    const wasHolding = holding;
    holding = false;

    try {
      if (wasHolding) {
        await current.query('SELECT pg_advisory_unlock($1::bigint)', [key]);
      }
    } catch {
      // The connection is already gone; Postgres releases its locks with the session.
    }

    await current.end().catch(() => undefined);
  };

  return {
    async acquire() {
      try {
        if (client === null) {
          const next = new pg.Client({ connectionString });
          next.on('error', () => {
            if (client !== next) {
              return;
            }

            client = null;
            const wasHolding = holding;
            holding = false;
            void next.end().catch(() => undefined);

            if (wasHolding) {
              lostHandler?.();
            }
          });
          await next.connect();
          client = next;
        }

        const result = await client.query<{ locked: boolean }>(
          'SELECT pg_try_advisory_lock($1::bigint) AS locked',
          [key],
        );
        holding = result.rows[0]?.locked === true;

        return holding;
      } catch (error) {
        await dropClient();
        throw error;
      }
    },
    release,
    end: release,
    setLostHandler(handler) {
      lostHandler = handler;
    },
  };
}
