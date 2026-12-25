import type { Prisma } from '../generated/prisma/client.js';
import { webBaseUrl } from '../config.js';
import { getDb } from '../lib/db.js';
import { purgeExpiredAdminAuditLogs } from './audit.js';
import { notificationChannelAllowed } from './notifications.js';

const otpRetentionMs = 48 * 60 * 60 * 1000;
const rateEventRetentionMs = 24 * 60 * 60 * 1000;
const retentionWindowMs = 30 * 24 * 60 * 60 * 1000;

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

export type DailyJobResult = {
  job: 'daily';
  started_at: Date;
  finished_at: Date;
  counts: {
    expired_requests: number;
    retention_completed: number;
    reminders_enqueued: number;
    audit_logs_purged: number;
  };
};

type OverdueInvoice = {
  id: string;
  invoice_number: string;
  amount: string;
  due_date: string;
  teacher_user_id: string;
  teacher_email: string;
  teacher_mobile: string | null;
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

export async function runDailyJob(): Promise<DailyJobResult> {
  const db = getDb();
  const startedAt = new Date();
  const now = new Date();
  const retentionCutoff = new Date(now.getTime() - retentionWindowMs);

  const expiredRequests = await db.$transaction((tx) =>
    tx.requirement_teachers.updateMany({
      where: { status: 'sent', expires_at: { lt: now } },
      data: { status: 'expired' },
    }),
  );

  const retention = await db.$transaction((tx) =>
    tx.commissions.updateMany({
      where: {
        joined_at: { lte: retentionCutoff },
        retention_period_completed: false,
        status: { not: 'cancelled' },
      },
      data: {
        retention_period_completed: true,
        retention_completed_at: now,
      },
    }),
  );

  const remindersEnqueued = await db.$transaction(async (tx) => {
    const dateRows = await tx.$queryRaw<Array<{ today: string }>>`
      SELECT to_char(CURRENT_DATE, 'YYYY-MM-DD') AS today
    `;
    const reminderDate = dateRows[0]?.today;

    if (reminderDate === undefined) {
      return 0;
    }

    const invoices = await tx.$queryRaw<OverdueInvoice[]>`
      SELECT
        i.id,
        i.invoice_number,
        i.amount::text AS amount,
        to_char(i.due_date, 'YYYY-MM-DD') AS due_date,
        t.user_id AS teacher_user_id,
        u.email AS teacher_email,
        u.mobile AS teacher_mobile
      FROM invoices i
      INNER JOIN teachers t ON t.id = i.teacher_id
      INNER JOIN users u ON u.id = t.user_id
      WHERE i.status = 'issued'
        AND i.due_date < CURRENT_DATE
      ORDER BY i.due_date ASC, i.created_at ASC
    `;

    let inserted = 0;

    for (const invoice of invoices) {
      const entityRef = `${invoice.id}:${reminderDate}`;
      const payload: Prisma.InputJsonObject = {
        invoice_no: invoice.invoice_number,
        amount: Number(invoice.amount),
        due_date: invoice.due_date,
        url: `${webBaseUrl()}/teacher/invoices`,
      };
      const rows: Prisma.notification_logsCreateManyInput[] = [];

      if (
        invoice.teacher_mobile !== null &&
        invoice.teacher_mobile.length > 0 &&
        (await notificationChannelAllowed(tx, {
          role: 'teacher',
          channel: 'whatsapp',
          templateKey: 'teacher_commission_reminder',
        }))
      ) {
        rows.push({
          user_id: invoice.teacher_user_id,
          channel: 'whatsapp',
          template_key: 'teacher_commission_reminder',
          to_address: invoice.teacher_mobile,
          payload,
          status: 'pending',
          entity_ref: entityRef,
          created_at: now,
        });
      }

      if (
        invoice.teacher_email.length > 0 &&
        (await notificationChannelAllowed(tx, {
          role: 'teacher',
          channel: 'email',
          templateKey: 'teacher_commission_reminder',
        }))
      ) {
        rows.push({
          user_id: invoice.teacher_user_id,
          channel: 'email',
          template_key: 'teacher_commission_reminder',
          to_address: invoice.teacher_email,
          payload,
          status: 'pending',
          entity_ref: entityRef,
          created_at: now,
        });
      }

      if (
        await notificationChannelAllowed(tx, {
          role: 'teacher',
          channel: 'in_app',
          templateKey: 'teacher_commission_reminder',
        })
      ) {
        rows.push({
          user_id: invoice.teacher_user_id,
          channel: 'in_app',
          template_key: 'teacher_commission_reminder',
          to_address: invoice.teacher_user_id,
          payload,
          status: 'pending',
          entity_ref: entityRef,
          created_at: now,
        });
      }

      const result = await tx.notification_logs.createMany({
        data: rows,
        skipDuplicates: true,
      });
      inserted += result.count;
    }

    return inserted;
  });

  const auditLogsPurged = await purgeExpiredAdminAuditLogs(now);

  return {
    job: 'daily',
    started_at: startedAt,
    finished_at: new Date(),
    counts: {
      expired_requests: expiredRequests.count,
      retention_completed: retention.count,
      reminders_enqueued: remindersEnqueued,
      audit_logs_purged: auditLogsPurged,
    },
  };
}
