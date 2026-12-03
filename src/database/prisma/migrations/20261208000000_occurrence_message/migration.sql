-- CreateTable
CREATE TABLE "occurrence_message" (
    "organization_id" UUID NOT NULL,
    "subject_key" VARCHAR(100) NOT NULL,
    "occurs_on" DATE NOT NULL,
    "text" VARCHAR(4000) NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "occurrence_message_pkey" PRIMARY KEY ("organization_id","subject_key","occurs_on")
);

-- AddForeignKey
ALTER TABLE "occurrence_message" ADD CONSTRAINT "occurrence_message_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

