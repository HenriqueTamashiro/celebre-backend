-- Azure OpenAI: cada empresa tem o próprio endereço de recurso, salvo junto com a chave.
ALTER TABLE "ai_provider_key" ADD COLUMN "endpoint" VARCHAR(255);
