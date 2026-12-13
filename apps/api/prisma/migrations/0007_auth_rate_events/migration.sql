CREATE TABLE "auth_rate_events" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "scope" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);

CREATE INDEX "auth_rate_events_scope_key_created_at_idx" ON "auth_rate_events" ("scope", "key", "created_at");
