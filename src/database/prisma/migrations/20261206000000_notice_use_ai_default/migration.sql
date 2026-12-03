-- Anúncios novos também nascem escritos pela IA (como as celebrações). Os que já existem não mudam.
ALTER TABLE "notice" ALTER COLUMN "use_ai" SET DEFAULT true;
