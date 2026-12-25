-- Own in-app notification history read/unread state (API 10.1/10.1a/10.1b).

ALTER TABLE "notification_logs" ADD COLUMN "read_at" TIMESTAMP(6);
