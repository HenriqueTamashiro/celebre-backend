-- Pessoas marcadas (@) e imagem do post, nas celebrações e nos anúncios.
ALTER TABLE "celebration_template" ADD COLUMN "mentions" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "image_file" VARCHAR(100);

ALTER TABLE "notice" ADD COLUMN "mentions" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN "image_file" VARCHAR(100);
