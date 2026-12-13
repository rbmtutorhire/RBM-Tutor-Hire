-- AlterTable
ALTER TABLE "wa_messages"
ADD COLUMN "download_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "download_error_code" TEXT;

-- AddCheckConstraint
ALTER TABLE "wa_messages"
ADD CONSTRAINT "chk_wa_messages_download_attempts" CHECK ("download_attempts" >= 0);
