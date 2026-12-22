-- AlterTable
ALTER TABLE "wa_messages"
ADD COLUMN "buttons" JSONB NOT NULL DEFAULT '[]';
