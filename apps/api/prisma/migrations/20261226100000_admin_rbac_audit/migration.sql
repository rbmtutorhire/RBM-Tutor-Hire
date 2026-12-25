CREATE TABLE "admin_roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "builtin_key" TEXT,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "admin_roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "admin_role_permissions" (
    "role_id" UUID NOT NULL,
    "permission" TEXT NOT NULL,
    CONSTRAINT "admin_role_permissions_pkey" PRIMARY KEY ("role_id", "permission")
);

CREATE TABLE "admin_audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID,
    "actor_email" TEXT,
    "actor_name" TEXT,
    "action" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "summary" TEXT NOT NULL,
    "before_data" JSONB,
    "after_data" JSONB,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "request_id" TEXT,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "admin_roles_name_key" ON "admin_roles"("name");
CREATE UNIQUE INDEX "admin_roles_builtin_key_key" ON "admin_roles"("builtin_key");
CREATE INDEX "admin_roles_is_archived_name_idx" ON "admin_roles"("is_archived", "name");
CREATE INDEX "admin_audit_logs_created_at_idx" ON "admin_audit_logs"("created_at" DESC);
CREATE INDEX "admin_audit_logs_category_created_at_idx" ON "admin_audit_logs"("category", "created_at" DESC);
CREATE INDEX "admin_audit_logs_actor_user_id_created_at_idx" ON "admin_audit_logs"("actor_user_id", "created_at" DESC);
CREATE INDEX "admin_audit_logs_entity_type_entity_id_idx" ON "admin_audit_logs"("entity_type", "entity_id");

ALTER TABLE "users"
    ADD COLUMN "full_name" TEXT,
    ADD COLUMN "admin_role_id" UUID,
    ADD COLUMN "member_status" TEXT,
    ADD COLUMN "must_change_password" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "access_version" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "revoked_at" TIMESTAMP(6);

INSERT INTO "admin_roles" ("id", "name", "description", "builtin_key", "is_archived")
VALUES
    ('00000000-0000-4000-8000-000000000001', 'Owner', 'Permanent full-access owner role.', 'owner', false),
    ('00000000-0000-4000-8000-000000000002', 'Admin', 'Built-in administrator role.', 'admin', false)
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "admin_role_permissions" ("role_id", "permission")
SELECT role.id, page.permission
FROM "admin_roles" role
CROSS JOIN (
    VALUES
        ('dashboard'),
        ('teachers_pending'),
        ('teachers'),
        ('onboarding_funnel'),
        ('schools'),
        ('requirements'),
        ('pipeline'),
        ('commissions'),
        ('invoices'),
        ('master_data'),
        ('terms'),
        ('templates'),
        ('channel_settings'),
        ('delivery_failures'),
        ('email_delivery'),
        ('admin_notifications'),
        ('admin_messages'),
        ('whatsapp_marketing')
) AS page(permission)
WHERE role.builtin_key IN ('owner', 'admin')
ON CONFLICT ("role_id", "permission") DO NOTHING;

UPDATE "users" user_row
SET
    "admin_role_id" = '00000000-0000-4000-8000-000000000002',
    "member_status" = CASE
        WHEN user_row."account_status" = 'active' THEN 'active'
        WHEN user_row."account_status" = 'suspended' THEN 'suspended'
        WHEN EXISTS (
            SELECT 1
            FROM "auth_tokens" token_row
            WHERE token_row."user_id" = user_row."id"
              AND token_row."kind" = 'admin_invite'
              AND token_row."used_at" IS NULL
              AND token_row."expires_at" > CURRENT_TIMESTAMP
        ) THEN 'invited'
        ELSE 'revoked'
    END,
    "revoked_at" = CASE
        WHEN user_row."account_status" = 'active'
          OR user_row."account_status" = 'suspended'
          OR EXISTS (
              SELECT 1
              FROM "auth_tokens" token_row
              WHERE token_row."user_id" = user_row."id"
                AND token_row."kind" = 'admin_invite'
                AND token_row."used_at" IS NULL
                AND token_row."expires_at" > CURRENT_TIMESTAMP
          ) THEN NULL
        ELSE CURRENT_TIMESTAMP
    END
WHERE user_row."role" = 'admin';

CREATE INDEX "users_admin_role_id_idx" ON "users"("admin_role_id");
CREATE INDEX "users_role_member_status_idx" ON "users"("role", "member_status");

ALTER TABLE "admin_role_permissions"
    ADD CONSTRAINT "admin_role_permissions_role_id_fkey"
    FOREIGN KEY ("role_id") REFERENCES "admin_roles"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "users"
    ADD CONSTRAINT "users_admin_role_id_fkey"
    FOREIGN KEY ("admin_role_id") REFERENCES "admin_roles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "admin_audit_logs"
    ADD CONSTRAINT "admin_audit_logs_actor_user_id_fkey"
    FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
