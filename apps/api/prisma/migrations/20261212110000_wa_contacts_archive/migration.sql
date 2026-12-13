-- AlterTable
ALTER TABLE "wa_contacts" ADD COLUMN "archived_at" TIMESTAMP(6);

-- CreateIndex
CREATE INDEX "idx_wa_contacts_archived" ON "wa_contacts"("archived_at");
