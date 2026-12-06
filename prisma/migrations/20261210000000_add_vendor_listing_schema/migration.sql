-- CreateEnum
CREATE TYPE "vendor_listing_status" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateTable
CREATE TABLE "vendor_listings" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "status" "vendor_listing_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vendor_listings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vendor_listings_vendor_id_variant_id_key" ON "vendor_listings"("vendor_id", "variant_id");

-- CreateIndex
CREATE INDEX "vendor_listings_variant_id_idx" ON "vendor_listings"("variant_id");

-- CreateIndex
CREATE INDEX "vendor_listings_status_idx" ON "vendor_listings"("status");

-- AddForeignKey
ALTER TABLE "vendor_listings" ADD CONSTRAINT "vendor_listings_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vendor_listings" ADD CONSTRAINT "vendor_listings_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;