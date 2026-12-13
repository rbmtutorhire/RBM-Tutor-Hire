import { PrismaPg } from '@prisma/adapter-pg';

import { config } from '../config.js';
import { PrismaClient } from '../generated/prisma/client.js';

export type Db = PrismaClient;

let client: Db | undefined;

export function getDb(): Db {
  if (client !== undefined) {
    return client;
  }

  if (config.DATABASE_URL === undefined) {
    throw new Error('DATABASE_URL is required for database-backed routes.');
  }

  client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: config.DATABASE_URL }),
  });

  return client;
}

export async function closeDb(): Promise<void> {
  if (client === undefined) {
    return;
  }

  await client.$disconnect();
  client = undefined;
}
