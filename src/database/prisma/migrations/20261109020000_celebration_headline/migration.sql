-- Frase principal personalizada do card. NULL: escrita na hora pela IA ou pelo texto padrão.
ALTER TABLE "celebration" ADD COLUMN "headline" VARCHAR(300);
