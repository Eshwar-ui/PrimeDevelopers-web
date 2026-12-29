-- What a page, property or news post looked like before each change, and who made it.
CREATE TABLE "website_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "entity" TEXT NOT NULL,
    "entity_key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "changed" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "actor_id" TEXT NOT NULL,
    "actor_name" TEXT NOT NULL,
    "actor_via" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "website_versions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "website_versions_entity_idx" ON "website_versions"("entity", "entity_key", "created_at" DESC);
CREATE INDEX "website_versions_created_idx" ON "website_versions"("created_at" DESC);
