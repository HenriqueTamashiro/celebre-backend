-- Celebre por funcionários (ver docs/funcionarios-e-celebracoes.md).
--
-- Antes: cada linha de "celebration" era uma pessoa + uma data ("aniversário da Maria, 15/03").
-- Agora:
--   employee              → a pessoa e as datas dela (nascimento, admissão, campos extras)
--   celebration_template  → a regra ("Aniversário: todo ano na Data de Nascimento, 09:00")
--   notice                → datas fixas e avisos sem pessoa ("Dia da Consciência Negra")
--   post                  → o que já foi publicado (substitui celebration_announcement)
--
-- Os modelos padrão (Aniversário, Anos de empresa, Boas-vindas, Fim da experiência) são
-- criados pelo código, na primeira vez que cada empresa precisa deles.

CREATE TYPE "EmployeeFieldType" AS ENUM ('TEXT', 'DATE');
CREATE TYPE "CelebrationRule" AS ENUM ('ANNUAL', 'AFTER_DAYS');
CREATE TYPE "NoticeRecurrence" AS ENUM ('YEARLY', 'ONCE');

-- Sincronização com a Microsoft
ALTER TABLE "organization"
    ADD COLUMN "directory_sync_enabled" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "directory_synced_at" TIMESTAMPTZ(3),
    ADD COLUMN "directory_sync_error" VARCHAR(500);

CREATE TABLE "directory_sync_exclusion" (
    "organization_id" UUID NOT NULL,
    "aad_object_id" VARCHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "directory_sync_exclusion_pkey" PRIMARY KEY ("organization_id", "aad_object_id")
);
ALTER TABLE "directory_sync_exclusion" ADD CONSTRAINT "directory_sync_exclusion_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Funcionários
CREATE TABLE "employee" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "email" VARCHAR(254),
    "aad_object_id" VARCHAR(64),
    "job_title" VARCHAR(150),
    "birth_date" VARCHAR(10),
    "hire_date" VARCHAR(10),
    "custom_fields" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "employee_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "employee_organization_id_aad_object_id_key" ON "employee"("organization_id", "aad_object_id");
CREATE INDEX "employee_organization_id_idx" ON "employee"("organization_id");
ALTER TABLE "employee" ADD CONSTRAINT "employee_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "employee_field" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "type" "EmployeeFieldType" NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_field_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "employee_field_organization_id_name_key" ON "employee_field"("organization_id", "name");
ALTER TABLE "employee_field" ADD CONSTRAINT "employee_field_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Modelos de celebração
CREATE TABLE "celebration_template" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "preset" VARCHAR(32),
    "emoji" VARCHAR(16) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "rule" "CelebrationRule" NOT NULL,
    "date_field" VARCHAR(64) NOT NULL,
    "min_years" INTEGER NOT NULL DEFAULT 0,
    "milestones" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "offset_days" INTEGER NOT NULL DEFAULT 0,
    "channel_id" UUID,
    "time" VARCHAR(5) NOT NULL DEFAULT '09:00',
    "use_ai" BOOLEAN NOT NULL DEFAULT true,
    "ai_instructions" VARCHAR(500),
    "base_text" VARCHAR(1000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "celebration_template_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "celebration_template_organization_id_preset_key" ON "celebration_template"("organization_id", "preset");
ALTER TABLE "celebration_template" ADD CONSTRAINT "celebration_template_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "celebration_template" ADD CONSTRAINT "celebration_template_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "announcement_channel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Datas fixas e avisos
CREATE TABLE "notice" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "emoji" VARCHAR(16) NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "recurrence" "NoticeRecurrence" NOT NULL,
    "day" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER,
    "time" VARCHAR(5) NOT NULL DEFAULT '09:00',
    "channel_id" UUID,
    "use_ai" BOOLEAN NOT NULL DEFAULT false,
    "ai_instructions" VARCHAR(500),
    "base_text" VARCHAR(1000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "notice_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "notice_organization_id_month_day_idx" ON "notice"("organization_id", "month", "day");
ALTER TABLE "notice" ADD CONSTRAINT "notice_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notice" ADD CONSTRAINT "notice_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "announcement_channel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Publicações
CREATE TABLE "post" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "subject_key" VARCHAR(100) NOT NULL,
    "template_id" UUID,
    "employee_id" UUID,
    "notice_id" UUID,
    "channel_id" UUID NOT NULL,
    "occurs_on" DATE NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "post_subject_key_channel_id_occurs_on_key" ON "post"("subject_key", "channel_id", "occurs_on");
CREATE INDEX "post_organization_id_occurs_on_idx" ON "post"("organization_id", "occurs_on");
ALTER TABLE "post" ADD CONSTRAINT "post_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "post" ADD CONSTRAINT "post_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "celebration_template"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "post" ADD CONSTRAINT "post_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "post" ADD CONSTRAINT "post_notice_id_fkey" FOREIGN KEY ("notice_id") REFERENCES "notice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "post" ADD CONSTRAINT "post_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "announcement_channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ─── Dados antigos ───────────────────────────────────────────────────────────

-- Aniversários e tempos de casa viram funcionários. A mesma pessoa (mesmo Object ID ou,
-- sem ele, mesmo nome) junta as duas datas numa linha só.
-- Data: "1990-03-15", ou "--03-15" quando o aniversário não tem ano.
WITH dated AS (
    SELECT
        c.*,
        COALESCE(c.person_aad_object_id, 'nome:' || lower(btrim(c.person_name))) AS person_key,
        CASE WHEN c.year IS NULL
            THEN '--' || lpad(c.month::text, 2, '0') || '-' || lpad(c.day::text, 2, '0')
            ELSE lpad(c.year::text, 4, '0') || '-' || lpad(c.month::text, 2, '0') || '-' || lpad(c.day::text, 2, '0')
        END AS stored_date
    FROM "celebration" c
    WHERE c.type IN ('BIRTHDAY', 'WORK_ANNIVERSARY') AND c.person_name IS NOT NULL
),
people AS (
    SELECT
        organization_id,
        (array_agg(btrim(person_name) ORDER BY created_at))[1] AS name,
        max(person_aad_object_id) AS aad_object_id,
        (array_agg(stored_date ORDER BY created_at) FILTER (WHERE type = 'BIRTHDAY'))[1] AS birth_date,
        (array_agg(stored_date ORDER BY created_at) FILTER (WHERE type = 'WORK_ANNIVERSARY' AND year IS NOT NULL))[1] AS hire_date
    FROM dated
    GROUP BY organization_id, person_key
)
INSERT INTO "employee" ("id", "organization_id", "name", "aad_object_id", "birth_date", "hire_date", "updated_at")
SELECT gen_random_uuid(), organization_id, left(name, 150), aad_object_id, birth_date, hire_date, CURRENT_TIMESTAMP
FROM people;

-- Datas especiais viram anúncios anuais. A frase do admin continua valendo ({anos} → {Anos});
-- sem frase, a IA escreve, como antes.
INSERT INTO "notice" ("id", "organization_id", "emoji", "title", "recurrence", "day", "month", "year", "use_ai", "base_text", "created_at", "updated_at")
SELECT
    gen_random_uuid(),
    c.organization_id,
    '📅',
    c.title,
    'YEARLY',
    c.day,
    c.month,
    c.year,
    c.headline IS NULL,
    left(
        COALESCE(
            replace(c.headline, '{anos}', '{Anos}'),
            CASE WHEN c.year IS NULL
                THEN 'Hoje celebramos ' || c.title || '! 🎉'
                ELSE 'Hoje celebramos {Anos} de ' || c.title || '! 🎉'
            END
        ) || COALESCE(E'\n💬 ' || c.message, ''),
        1000
    ),
    c.created_at,
    CURRENT_TIMESTAMP
FROM "celebration" c
WHERE c.type = 'CUSTOM' AND c.title IS NOT NULL;

DROP TABLE "celebration_announcement";
DROP TABLE "celebration";
DROP TYPE "CelebrationType";
