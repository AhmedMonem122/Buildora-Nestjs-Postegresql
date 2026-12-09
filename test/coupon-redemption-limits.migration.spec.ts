import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const sql = readFileSync(
  resolve(
    process.cwd(),
    'prisma/migrations/20261220000000_coupon_redemption_limits/migration.sql',
  ),
  'utf8',
);

describe('coupon redemption limits migration SQL', () => {
  it('adds a nullable per-user limit with a positive-value check', () => {
    expect(sql).toContain('ADD COLUMN "per_user_limit" INTEGER');
    expect(sql).toContain('CHECK ("per_user_limit" IS NULL OR "per_user_limit" > 0)');
    expect(sql).not.toContain('"per_user_limit" INTEGER NOT NULL');
    expect(sql).not.toContain('DEFAULT 1');
  });

  it('adds release tracking without deleting existing redemptions', () => {
    expect(sql).toContain('CREATE TYPE "coupon_redemption_status"');
    expect(sql).toContain('ADD COLUMN "status" "coupon_redemption_status" NOT NULL DEFAULT \'ACTIVE\'');
    expect(sql).toContain('ADD COLUMN "released_at" TIMESTAMPTZ(3)');
    expect(sql.toUpperCase()).not.toContain('DELETE');
    expect(sql.toUpperCase()).not.toContain('TRUNCATE');
  });

  it('enforces one redemption per coupon and order, not per user', () => {
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "coupon_redemptions_coupon_id_order_id_key"',
    );
    expect(sql).toContain('ON "coupon_redemptions"("coupon_id", "order_id")');
    expect(sql).not.toMatch(/UNIQUE INDEX[^;]*\("coupon_id", "user_id"\)/);
  });

  it('repairs counter drift from active redemptions and forbids a negative counter', () => {
    expect(sql).toContain('SET "redemption_count" = (');
    expect(sql).toContain('r."status" = \'ACTIVE\'');
    expect(sql).toContain('CHECK ("redemption_count" >= 0)');
  });

  it('aborts before changing anything when duplicate coupon/order rows exist', () => {
    const preflightAt = sql.indexOf('RAISE EXCEPTION');
    const firstAlterAt = sql.indexOf('ALTER TABLE "coupons"');

    expect(preflightAt).toBeGreaterThan(-1);
    expect(preflightAt).toBeLessThan(firstAlterAt);
    expect(sql).toContain('GROUP BY "coupon_id", "order_id"');
    expect(sql).toContain('HAVING COUNT(*) > 1');
  });
});
