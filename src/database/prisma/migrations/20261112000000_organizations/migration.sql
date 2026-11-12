-- Celebre multiempresa, etapa 1 (ver docs/multiempresa.md).
-- Cria a tabela de organizações, uma "Organização padrão" que recebe todos os dados
-- já existentes, e prende cada tabela a uma organização.

CREATE TYPE "OrganizationStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED');

CREATE TABLE "organization" (
    "id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "tenant_id" VARCHAR(64),
    "status" "OrganizationStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "organization_tenant_id_key" ON "organization"("tenant_id");

-- O tenant fica vazio aqui: o OrganizationBootstrap preenche com TEAMS_APP_TENANT_ID ao subir.
INSERT INTO "organization" ("id", "name")
VALUES ('00000000-0000-4000-8000-000000000001', 'Organização padrão');

-- Cada ALTER: adiciona a coluna já preenchida com a organização padrão (DEFAULT) e,
-- em seguida, remove o DEFAULT — daqui para frente o código sempre informa a organização.

-- app_user
ALTER TABLE "app_user" ADD COLUMN "organization_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "app_user" ALTER COLUMN "organization_id" DROP DEFAULT;
DROP INDEX "app_user_aad_object_id_key";
CREATE UNIQUE INDEX "app_user_organization_id_aad_object_id_key" ON "app_user"("organization_id", "aad_object_id");
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- celebration
ALTER TABLE "celebration" ADD COLUMN "organization_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "celebration" ALTER COLUMN "organization_id" DROP DEFAULT;
DROP INDEX "celebration_month_day_idx";
CREATE INDEX "celebration_organization_id_month_day_idx" ON "celebration"("organization_id", "month", "day");
ALTER TABLE "celebration" ADD CONSTRAINT "celebration_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- announcement_channel
ALTER TABLE "announcement_channel" ADD COLUMN "organization_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "announcement_channel" ALTER COLUMN "organization_id" DROP DEFAULT;
DROP INDEX "announcement_channel_channel_id_key";
CREATE UNIQUE INDEX "announcement_channel_organization_id_channel_id_key" ON "announcement_channel"("organization_id", "channel_id");
ALTER TABLE "announcement_channel" ADD CONSTRAINT "announcement_channel_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ai_settings: deixa de ser "linha única id = 1" e passa a ter uma linha por organização.
ALTER TABLE "ai_settings" ADD COLUMN "organization_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "ai_settings" ALTER COLUMN "organization_id" DROP DEFAULT;
ALTER TABLE "ai_settings" DROP CONSTRAINT "ai_settings_single_row";
ALTER TABLE "ai_settings" DROP CONSTRAINT "ai_settings_pkey";
ALTER TABLE "ai_settings" DROP COLUMN "id";
ALTER TABLE "ai_settings" ADD CONSTRAINT "ai_settings_pkey" PRIMARY KEY ("organization_id");
ALTER TABLE "ai_settings" ADD CONSTRAINT "ai_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
