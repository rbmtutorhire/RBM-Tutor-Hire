-- CreateTable
CREATE TABLE "wa_tags" (
    "tag" TEXT NOT NULL,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_tags_pkey" PRIMARY KEY ("tag"),
    CONSTRAINT "wa_tags_tag_check" CHECK ("tag" = lower(btrim("tag")) AND char_length("tag") BETWEEN 1 AND 40)
);
