import { emailSchema } from '@rbm/contracts';
import pino from 'pino';

import { config } from '../config.js';
import { closeDb } from '../lib/db.js';
import { assignAdminOwnerByEmail } from '../services/admin-owner.js';

const logger = pino({ level: config.LOG_LEVEL });

function emailArgument(argv: string[]): string | undefined {
  const index = argv.indexOf('--email');
  return index === -1 ? undefined : argv[index + 1];
}

async function main(): Promise<void> {
  const parsed = emailSchema.safeParse(emailArgument(process.argv.slice(2)) ?? config.ADMIN_OWNER_EMAIL);

  if (!parsed.success) {
    throw new Error(
      'Usage: ADMIN_OWNER_EMAIL=<email> pnpm --filter @rbm/api admin:assign-owner -- --email <email>',
    );
  }

  const result = await assignAdminOwnerByEmail(parsed.data);

  logger.info(
    {
      event: 'admin_owner_assigned',
      email: parsed.data,
      result: result.role,
    },
    'admin owner assignment checked',
  );
}

main()
  .catch((error: unknown) => {
    logger.error(
      { event: 'admin_owner_assignment_failed', message: error instanceof Error ? error.message : 'Unknown error' },
      'admin owner assignment failed',
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
