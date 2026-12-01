-- Backups da tabela de funcionários (para voltar ao que era antes de sincronizar, importar ou apagar).
CREATE TABLE "employee_backup" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "employee_count" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employee_backup_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "employee_backup_organization_id_created_at_idx" ON "employee_backup"("organization_id", "created_at");

ALTER TABLE "employee_backup" ADD CONSTRAINT "employee_backup_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
