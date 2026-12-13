CREATE TABLE "legal_documents" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "document_type" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "content_hash" TEXT,
  "effective_at" TIMESTAMPTZ NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT "legal_documents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "legal_documents_document_type_version_key" UNIQUE ("document_type", "version"),
  CONSTRAINT "legal_documents_document_type_check" CHECK ("document_type" IN ('terms', 'privacy'))
);

CREATE INDEX "legal_documents_document_type_effective_at_idx" ON "legal_documents"("document_type", "effective_at" DESC);

CREATE TABLE "user_consents" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "legal_document_id" UUID NOT NULL,
  "accepted_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "ip" TEXT,
  "user_agent" TEXT,

  CONSTRAINT "user_consents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "user_consents_user_id_legal_document_id_key" UNIQUE ("user_id", "legal_document_id"),
  CONSTRAINT "user_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT "user_consents_legal_document_id_fkey" FOREIGN KEY ("legal_document_id") REFERENCES "legal_documents"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
);

CREATE INDEX "user_consents_user_id_idx" ON "user_consents"("user_id");
CREATE INDEX "user_consents_legal_document_id_idx" ON "user_consents"("legal_document_id");

INSERT INTO "legal_documents" ("id", "document_type", "version", "url", "content_hash", "effective_at")
VALUES
  ('00000000-0000-4000-8000-000000000001', 'terms', '2026-12-01', '/legal/terms', NULL, '2026-12-01T00:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', 'privacy', '2026-12-01', '/legal/privacy', NULL, '2026-12-01T00:00:00Z');
