-- Tamanho da mensagem escrita pela IA: SHORT, MEDIUM ou LONG.
ALTER TABLE "ai_settings" ADD COLUMN "length" VARCHAR(10) NOT NULL DEFAULT 'LONG';
