import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const sql = readFileSync(
  resolve(process.cwd(), 'prisma/migrations/20261219000000_add_vendor_shipping_rates/migration.sql'),
  'utf8',
);

describe('vendor shipping rates migration SQL', () => {
  it('creates the rate table with a per-vendor, per-currency unique index', () => {
    expect(sql).toContain('CREATE TABLE "vendor_shipping_rates"');
    expect(sql).toContain(
      'CREATE UNIQUE INDEX "vendor_shipping_rates_vendor_id_currency_key" ON "vendor_shipping_rates"("vendor_id", "currency")',
    );
    expect(sql).toContain(
      'ALTER TABLE "vendor_shipping_rates" ADD CONSTRAINT "vendor_shipping_rates_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE',
    );
  });

  it('adds the VendorOrder currency column without a permanent default', () => {
    expect(sql).toContain('ADD COLUMN "currency" VARCHAR(3);');
    expect(sql).not.toContain('DEFAULT \'\'');
    expect(sql).not.toMatch(/ADD COLUMN "currency"[^;]*NOT NULL/);
  });

  it('backfills every VendorOrder from its parent Order', () => {
    expect(sql).toContain('UPDATE "vendor_orders" vo');
    expect(sql).toContain('SET "currency" = o."currency"');
    expect(sql).toContain('FROM "orders" o');
    expect(sql).toContain('WHERE vo."order_id" = o."id"');
  });

  it('fails explicitly when a backfilled currency is missing', () => {
    expect(sql).toContain('RAISE EXCEPTION');
    expect(sql).toContain('WHERE "currency" IS NULL OR "currency" = \'\'');
  });

  it('adds the column, backfills, verifies, and only then enforces NOT NULL', () => {
    const addAt = sql.indexOf('ADD COLUMN "currency" VARCHAR(3);');
    const backfillAt = sql.indexOf('UPDATE "vendor_orders" vo');
    const verifyAt = sql.indexOf('RAISE EXCEPTION');
    const notNullAt = sql.indexOf('ALTER COLUMN "currency" SET NOT NULL');

    expect(addAt).toBeGreaterThan(-1);
    expect(backfillAt).toBeGreaterThan(addAt);
    expect(verifyAt).toBeGreaterThan(backfillAt);
    expect(notNullAt).toBeGreaterThan(verifyAt);
  });
});
