-- Estilo das mensagens por celebração e por anúncio (antes, um só para a empresa toda).
ALTER TABLE "celebration_template"
    ADD COLUMN "ai_length" VARCHAR(10) NOT NULL DEFAULT 'LONG',
    ADD COLUMN "ai_tones" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "notice"
    ADD COLUMN "ai_length" VARCHAR(10) NOT NULL DEFAULT 'LONG',
    ADD COLUMN "ai_tones" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- O estilo que a empresa já tinha passa para cada celebração e anúncio existente.
-- As orientações da empresa entram onde a celebração ainda não tinha instruções próprias.
UPDATE "celebration_template" t
SET "ai_length" = s."length",
    "ai_tones" = s."tones",
    "ai_instructions" = COALESCE(t."ai_instructions", s."instructions")
FROM "ai_settings" s
WHERE s."organization_id" = t."organization_id";

UPDATE "notice" n
SET "ai_length" = s."length",
    "ai_tones" = s."tones",
    "ai_instructions" = COALESCE(n."ai_instructions", s."instructions")
FROM "ai_settings" s
WHERE s."organization_id" = n."organization_id";
