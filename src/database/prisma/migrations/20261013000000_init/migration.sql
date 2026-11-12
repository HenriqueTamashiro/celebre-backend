-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN');

-- CreateEnum
CREATE TYPE "CelebrationType" AS ENUM ('BIRTHDAY', 'WORK_ANNIVERSARY', 'CUSTOM');

-- CreateTable
CREATE TABLE "app_user" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "celebration" (
    "id" UUID NOT NULL,
    "type" "CelebrationType" NOT NULL,
    "title" VARCHAR(150),
    "person_name" VARCHAR(150),
    "person_aad_object_id" VARCHAR(64),
    "day" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER,
    "message" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "celebration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_channel" (
    "id" UUID NOT NULL,
    "channel_id" TEXT NOT NULL,
    "channel_name" TEXT,
    "team_id" TEXT,
    "team_name" TEXT,
    "conversation_reference" JSONB NOT NULL,
    "registered_by" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcement_channel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "celebration_announcement" (
    "id" UUID NOT NULL,
    "celebration_id" UUID NOT NULL,
    "channel_id" UUID NOT NULL,
    "celebrated_on" DATE NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "celebration_announcement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_user_email_key" ON "app_user"("email");

-- CreateIndex
CREATE INDEX "celebration_month_day_idx" ON "celebration"("month", "day");

-- CreateIndex
CREATE UNIQUE INDEX "announcement_channel_channel_id_key" ON "announcement_channel"("channel_id");

-- CreateIndex
CREATE UNIQUE INDEX "celebration_announcement_celebration_id_channel_id_celebrat_key" ON "celebration_announcement"("celebration_id", "channel_id", "celebrated_on");

-- AddForeignKey
ALTER TABLE "celebration_announcement" ADD CONSTRAINT "celebration_announcement_celebration_id_fkey" FOREIGN KEY ("celebration_id") REFERENCES "celebration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "celebration_announcement" ADD CONSTRAINT "celebration_announcement_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "announcement_channel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

