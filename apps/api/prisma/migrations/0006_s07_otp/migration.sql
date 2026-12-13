DELETE FROM "otp_logs";

ALTER TABLE "otp_logs" DROP COLUMN "otp";

ALTER TABLE "otp_logs"
  ADD COLUMN "kind" TEXT NOT NULL,
  ADD COLUMN "otp_hash" TEXT NOT NULL,
  ADD COLUMN "created_at" TIMESTAMP(6) NOT NULL DEFAULT now();

ALTER TABLE "otp_logs"
  ADD CONSTRAINT "otp_logs_kind_check" CHECK ("kind" IN ('issued', 'verify_attempt'));

CREATE INDEX "otp_logs_user_id_created_at_idx" ON "otp_logs" ("user_id", "created_at");
