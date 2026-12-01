-- Pedido à IA editável por celebração e por anúncio. null: o pedido automático.
ALTER TABLE "celebration_template" ADD COLUMN "ai_prompt" VARCHAR(2000);
ALTER TABLE "notice" ADD COLUMN "ai_prompt" VARCHAR(2000);
