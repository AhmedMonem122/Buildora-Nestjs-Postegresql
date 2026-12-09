-- Coupon redemption limits, release tracking, and idempotency.
--
-- Preflight 1: duplicate (coupon_id, order_id) rows would break the new
-- uniqueness guarantee. Abort before any change; no history is rewritten.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "coupon_redemptions"
    GROUP BY "coupon_id", "order_id"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate coupon redemptions exist for the same coupon and order. Resolve them before applying this migration.';
  END IF;
END $$;

CREATE TYPE "coupon_redemption_status" AS ENUM ('ACTIVE', 'RELEASED');

-- NULL per_user_limit means unlimited redemptions per user. A positive value
-- is the maximum number of active redemptions by one user for the coupon.
ALTER TABLE "coupons" ADD COLUMN "per_user_limit" INTEGER;
ALTER TABLE "coupons"
  ADD CONSTRAINT "coupons_per_user_limit_positive"
  CHECK ("per_user_limit" IS NULL OR "per_user_limit" > 0);

-- Existing redemptions stay in the table and become ACTIVE history.
ALTER TABLE "coupon_redemptions"
  ADD COLUMN "status" "coupon_redemption_status" NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE "coupon_redemptions" ADD COLUMN "released_at" TIMESTAMPTZ(3);

-- Preflight 2: repair counter drift deterministically from active redemption
-- history. Only the counter is corrected; redemption rows are not changed.
UPDATE "coupons" c
SET "redemption_count" = (
  SELECT COUNT(*)::INTEGER
  FROM "coupon_redemptions" r
  WHERE r."coupon_id" = c."id" AND r."status" = 'ACTIVE'
);

ALTER TABLE "coupons"
  ADD CONSTRAINT "coupons_redemption_count_nonnegative"
  CHECK ("redemption_count" >= 0);

CREATE UNIQUE INDEX "coupon_redemptions_coupon_id_order_id_key"
  ON "coupon_redemptions"("coupon_id", "order_id");
CREATE INDEX "coupon_redemptions_coupon_id_user_id_status_idx"
  ON "coupon_redemptions"("coupon_id", "user_id", "status");
