ALTER TABLE "users"
  ADD COLUMN "password_hash" TEXT,
  ADD COLUMN "email_verified_at" TIMESTAMPTZ,
  ADD COLUMN "password_changed_at" TIMESTAMPTZ,
  ADD COLUMN "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "locked_until" TIMESTAMPTZ,
  ADD COLUMN "last_login_at" TIMESTAMPTZ;

UPDATE "users" SET "email" = lower("email");

ALTER TABLE "users" DROP CONSTRAINT "chk_role_requires_auth";
DROP INDEX "idx_users_auth_user_id";
ALTER TABLE "users" DROP CONSTRAINT "users_auth_user_id_key";
ALTER TABLE "users" DROP COLUMN "auth_user_id";
ALTER TABLE "users" DROP CONSTRAINT "users_email_key";
CREATE UNIQUE INDEX "uq_users_email_lower" ON "users" (lower("email"));

CREATE TABLE "auth_sessions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "family_id" UUID NOT NULL,
  "refresh_token_hash" TEXT NOT NULL,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "revoked_at" TIMESTAMPTZ,
  "replaced_by_session_id" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "last_used_at" TIMESTAMPTZ,
  "ip" TEXT,
  "user_agent" TEXT,

  CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "auth_sessions_refresh_hash_key" UNIQUE ("refresh_token_hash"),
  CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT "auth_sessions_replaced_by_session_id_fkey" FOREIGN KEY ("replaced_by_session_id") REFERENCES "auth_sessions"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
  CONSTRAINT "auth_sessions_expires_after_created" CHECK ("expires_at" > "created_at")
);

CREATE INDEX "auth_sessions_user_id_expires_at_idx" ON "auth_sessions"("user_id", "expires_at");
CREATE INDEX "auth_sessions_family_id_idx" ON "auth_sessions"("family_id");

CREATE TABLE "auth_tokens" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "kind" TEXT NOT NULL,
  "token_hash" TEXT NOT NULL,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "used_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT "auth_tokens_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "auth_tokens_token_hash_key" UNIQUE ("token_hash"),
  CONSTRAINT "auth_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT "auth_tokens_kind_check" CHECK ("kind" IN ('email_verification', 'password_reset', 'admin_invite'))
);

CREATE INDEX "auth_tokens_user_id_kind_expires_at_idx" ON "auth_tokens"("user_id", "kind", "expires_at");
