-- CreateEnum
CREATE TYPE "rfq_status" AS ENUM ('OPEN', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "rfq_quote_status" AS ENUM ('SUBMITTED', 'ACCEPTED', 'REJECTED');

-- CreateTable
CREATE TABLE "rfq_requests" (
    "id" UUID NOT NULL,
    "requester_user_id" UUID NOT NULL,
    "subject" VARCHAR(200) NOT NULL,
    "description" VARCHAR(4000),
    "status" "rfq_status" NOT NULL DEFAULT 'OPEN',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rfq_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfq_quotes" (
    "id" UUID NOT NULL,
    "rfq_id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "submitted_by_user_id" UUID NOT NULL,
    "price" DECIMAL(19,4) NOT NULL,
    "message" VARCHAR(2000),
    "status" "rfq_quote_status" NOT NULL DEFAULT 'SUBMITTED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "rfq_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rfq_requests_requester_user_id_idx" ON "rfq_requests"("requester_user_id");

-- CreateIndex
CREATE INDEX "rfq_requests_status_idx" ON "rfq_requests"("status");

-- CreateIndex
CREATE UNIQUE INDEX "rfq_quotes_rfq_id_vendor_id_key" ON "rfq_quotes"("rfq_id", "vendor_id");

-- CreateIndex
CREATE INDEX "rfq_quotes_rfq_id_idx" ON "rfq_quotes"("rfq_id");

-- CreateIndex
CREATE INDEX "rfq_quotes_vendor_id_idx" ON "rfq_quotes"("vendor_id");

-- AddForeignKey
ALTER TABLE "rfq_requests" ADD CONSTRAINT "rfq_requests_requester_user_id_fkey" FOREIGN KEY ("requester_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfq_quotes" ADD CONSTRAINT "rfq_quotes_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "rfq_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfq_quotes" ADD CONSTRAINT "rfq_quotes_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfq_quotes" ADD CONSTRAINT "rfq_quotes_submitted_by_user_id_fkey" FOREIGN KEY ("submitted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;