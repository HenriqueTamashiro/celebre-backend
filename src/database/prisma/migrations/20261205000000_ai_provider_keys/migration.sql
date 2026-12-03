-- Várias API keys por empresa: uma por provedor de IA (Anthropic, OpenAI, Gemini...).
ALTER TABLE "ai_settings" ADD COLUMN "provider" VARCHAR(20) NOT NULL DEFAULT 'anthropic';

CREATE TABLE "ai_provider_key" (
    "organization_id" UUID NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "encrypted_api_key" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "auth_tag" TEXT NOT NULL,
    "key_hint" VARCHAR(32) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_provider_key_pkey" PRIMARY KEY ("organization_id", "provider")
);

ALTER TABLE "ai_provider_key" ADD CONSTRAINT "ai_provider_key_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A chave que já estava salva era da Anthropic: muda de tabela sem precisar ser digitada de novo.
INSERT INTO "ai_provider_key" ("organization_id", "provider", "encrypted_api_key", "iv", "auth_tag", "key_hint", "updated_at")
SELECT "organization_id", 'anthropic', "encrypted_api_key", "iv", "auth_tag", COALESCE("key_hint", '••••'), "updated_at"
FROM "ai_settings"
WHERE "encrypted_api_key" IS NOT NULL AND "iv" IS NOT NULL AND "auth_tag" IS NOT NULL;

ALTER TABLE "ai_settings"
    DROP COLUMN "encrypted_api_key",
    DROP COLUMN "iv",
    DROP COLUMN "auth_tag",
    DROP COLUMN "key_hint";
