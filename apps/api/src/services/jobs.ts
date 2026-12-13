import { getDb } from '../lib/db.js';

const otpRetentionMs = 48 * 60 * 60 * 1000;
const rateEventRetentionMs = 24 * 60 * 60 * 1000;

export type HourlyJobResult = {
  job: 'hourly';
  started_at: Date;
  finished_at: Date;
  counts: {
    otp_deleted: number;
    auth_tokens_deleted: number;
    auth_sessions_deleted: number;
  };
};

export async function runHourlyJob(): Promise<HourlyJobResult> {
  const db = getDb();
  const startedAt = new Date();
  const now = new Date();
  const otpCutoff = new Date(now.getTime() - otpRetentionMs);
  const rateEventCutoff = new Date(now.getTime() - rateEventRetentionMs);

  const counts = await db.$transaction(async (tx) => {
    const otp = await tx.otp_logs.deleteMany({
      where: { created_at: { lt: otpCutoff } },
    });
    const tokens = await tx.auth_tokens.deleteMany({
      where: {
        OR: [{ used_at: { not: null } }, { expires_at: { lt: now } }],
      },
    });
    const sessions = await tx.auth_sessions.deleteMany({
      where: {
        OR: [{ revoked_at: { not: null } }, { expires_at: { lt: now } }],
      },
    });

    await tx.auth_rate_events.deleteMany({
      where: { created_at: { lt: rateEventCutoff } },
    });

    return {
      otp_deleted: otp.count,
      auth_tokens_deleted: tokens.count,
      auth_sessions_deleted: sessions.count,
    };
  });

  return {
    job: 'hourly',
    started_at: startedAt,
    finished_at: new Date(),
    counts,
  };
}
