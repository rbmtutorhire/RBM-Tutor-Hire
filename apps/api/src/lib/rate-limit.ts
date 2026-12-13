import { getDb } from './db.js';
import { ApiError } from './errors.js';

type TransactionClient = Parameters<Parameters<ReturnType<typeof getDb>['$transaction']>[0]>[0];

export type RateLimitPolicy = {
  scope: string;
  key: string;
  limit: number;
  windowMs: number;
};

export async function consumeRateLimit(policy: RateLimitPolicy): Promise<void> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - policy.windowMs);
  const lockKey = `${policy.scope}:${policy.key}`;

  const result = await getDb().$transaction(async (tx: TransactionClient) => {
    await tx.$queryRaw`SELECT count(*)::int AS acquired FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS lock`;

    const [count, oldest] = await Promise.all([
      tx.auth_rate_events.count({
        where: {
          scope: policy.scope,
          key: policy.key,
          created_at: { gt: windowStart },
        },
      }),
      tx.auth_rate_events.findFirst({
        where: {
          scope: policy.scope,
          key: policy.key,
          created_at: { gt: windowStart },
        },
        orderBy: { created_at: 'asc' },
        select: { created_at: true },
      }),
    ]);

    if (count >= policy.limit) {
      if (oldest === null) {
        return { allowed: true as const };
      }

      return {
        allowed: false as const,
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((oldest.created_at.getTime() + policy.windowMs - now.getTime()) / 1000),
        ),
      };
    }

    await tx.auth_rate_events.create({
      data: { scope: policy.scope, key: policy.key, created_at: now },
    });

    return { allowed: true as const };
  });

  if (!result.allowed) {
    throw new ApiError('RATE_LIMITED', 'Too many requests. Try again later.', {
      retryAfterSeconds: result.retryAfterSeconds,
    });
  }
}
