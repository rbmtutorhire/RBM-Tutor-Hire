DROP INDEX "uq_wa_templates_live";

CREATE UNIQUE INDEX "uq_wa_templates_pending" ON "wa_templates"("name", "language") WHERE (status = 'pending');

CREATE UNIQUE INDEX "uq_wa_templates_approved" ON "wa_templates"("name", "language") WHERE (status = 'approved');
