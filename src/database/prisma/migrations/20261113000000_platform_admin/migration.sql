-- Área da plataforma: usuários ativos/inativos e admins da plataforma.
ALTER TABLE "app_user" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "app_user" ADD COLUMN "platform_admin" BOOLEAN NOT NULL DEFAULT false;

-- Quem já administrava a organização padrão (a empresa que opera o Celebre) vira admin
-- da plataforma. Clientes cadastrados depois começam sem esse acesso.
UPDATE "app_user"
SET "platform_admin" = true
WHERE "organization_id" = '00000000-0000-4000-8000-000000000001' AND "role" = 'ADMIN';
