-- CreateTable
CREATE TABLE "inventory_items" (
    "id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "reserved" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_listing_id_key" ON "inventory_items"("listing_id");

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "vendor_listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Custom SQL: non-negative guards.
ALTER TABLE "inventory_items"
  ADD CONSTRAINT "inventory_items_quantity_non_negative" CHECK ("quantity" >= 0),
  ADD CONSTRAINT "inventory_items_reserved_non_negative" CHECK ("reserved" >= 0),
  ADD CONSTRAINT "inventory_items_reserved_lte_quantity" CHECK ("reserved" <= "quantity");