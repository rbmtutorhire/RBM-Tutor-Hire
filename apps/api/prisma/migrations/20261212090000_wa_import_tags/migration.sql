-- AlterTable
ALTER TABLE "wa_imports" ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT '{}';
