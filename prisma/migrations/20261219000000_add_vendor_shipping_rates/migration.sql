-- Vendor-defined shipping fees (Decision: one authoritative fee per vendor and
-- currency). Not applied by this change; reviewed SQL only.

-- CreateTable
CREATE TABLE "vendor_shipping_rates" (
    "id" UUID NOT NULL,
    "vendor_id" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "fee" DECIMAL(19,4) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vendor_shipping_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vendor_shipping_rates_vendor_id_currency_key" ON "vendor_shipping_rates"("vendor_id", "currency");

-- AddForeignKey
ALTER TABLE "vendor_shipping_rates" ADD CONSTRAINT "vendor_shipping_rates_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
-- Add the VendorOrder currency snapshot in a nullable state, backfill it from
-- the parent Order, verify that every row now has a non-empty currency, and
-- only then enforce NOT NULL. No default is left behind, so the column matches
-- the Prisma schema (required, no default).
ALTER TABLE "vendor_orders" ADD COLUMN "currency" VARCHAR(3);

-- Backfill: every VendorOrder belongs to an Order, whose currency is the
-- authoritative checkout currency.
UPDATE "vendor_orders" vo
SET "currency" = o."currency"
FROM "orders" o
WHERE vo."order_id" = o."id";

-- Fail the migration explicitly if any row still has no usable currency.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "vendor_orders"
        WHERE "currency" IS NULL OR "currency" = ''
    ) THEN
        RAISE EXCEPTION 'vendor_orders.currency backfill left rows without a currency; aborting migration';
    END IF;
END
$$;

-- Only enforce NOT NULL after the backfill succeeded.
ALTER TABLE "vendor_orders" ALTER COLUMN "currency" SET NOT NULL;
