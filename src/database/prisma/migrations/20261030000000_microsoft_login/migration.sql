-- Login Microsoft: o admin é identificado pelo Object ID; a senha vira opcional (acesso de emergência).
ALTER TABLE "app_user" ALTER COLUMN "password_hash" DROP NOT NULL;
ALTER TABLE "app_user" ADD COLUMN "aad_object_id" VARCHAR(64);
CREATE UNIQUE INDEX "app_user_aad_object_id_key" ON "app_user"("aad_object_id");
