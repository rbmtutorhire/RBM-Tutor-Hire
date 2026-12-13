import { closeDb, getDb } from '../lib/db.js';

async function main(): Promise<void> {
  const db = getDb();

  await db.auth_rate_events.deleteMany({
    where: {
      OR: [{ scope: 'auth.login.ip' }, { scope: 'auth.login.email' }],
    },
  });
}

main()
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'E2E login reset failed.'}\n`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
