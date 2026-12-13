import { emailSchema } from '@rbm/contracts';
import pino from 'pino';

import { config } from '../config.js';
import { closeDb } from '../lib/db.js';
import { ApiError } from '../lib/errors.js';
import { bootstrapFirstAdmin } from '../services/auth.js';

const logger = pino({ level: config.LOG_LEVEL });

function operatorIdentity(): string {
  return process.env.USERNAME ?? process.env.USER ?? 'unknown';
}

function emailArgument(argv: string[]): string | undefined {
  const index = argv.indexOf('--email');
  return index === -1 ? undefined : argv[index + 1];
}

async function main(): Promise<void> {
  const parsed = emailSchema.safeParse(emailArgument(process.argv.slice(2)));

  if (!parsed.success) {
    throw new Error('Usage: pnpm auth:bootstrap-admin --email <email>');
  }

  const invite = await bootstrapFirstAdmin(parsed.data);

  logger.info(
    {
      event: 'admin_bootstrap',
      operator: operatorIdentity(),
      email: invite.email,
      user_id: invite.user_id,
      invite_expires_at: invite.invite_expires_at.toISOString(),
    },
    'first admin invite created',
  );

  process.stdout.write(`Accept URL: ${invite.invite_url}\n`);
}

main()
  .catch((error: unknown) => {
    const message =
      error instanceof ApiError
        ? `${error.code}: ${error.message}`
        : error instanceof Error
          ? error.message
          : 'Unknown error';

    logger.error(
      {
        event: 'admin_bootstrap_failed',
        operator: operatorIdentity(),
        message,
      },
      'first admin bootstrap failed',
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
