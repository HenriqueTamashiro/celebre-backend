-- Configuração da IA editável pelo painel (linha única, id = 1).
CREATE TABLE "ai_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "model" VARCHAR(64) NOT NULL DEFAULT 'claude-haiku-5-5',
    "instructions" VARCHAR(500),
    "tones" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "encrypted_api_key" TEXT,
    "iv" TEXT,
    "auth_tag" TEXT,
    "key_hint" VARCHAR(32),
    "last_success_at" TIMESTAMPTZ(3),
    "last_error_at" TIMESTAMPTZ(3),
    "last_error" VARCHAR(500),
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ai_settings_single_row" CHECK ("id" = 1)
);
