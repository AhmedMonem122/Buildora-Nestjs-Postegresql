import { Prisma } from '../../generated/prisma/client.js';
import {
  allocateDiscount,
  currencyExponent,
  fromMinorUnits,
  maxMinorUnits,
  percentageOfFloor,
  rateOfFloor,
  toMinorUnits,
} from './money.js';

describe('ISO 4217 currency exponents', () => {
  it('uses two decimals for USD and EUR', () => {
    expect(currencyExponent('USD')).toBe(2);
    expect(currencyExponent('eur')).toBe(2);
    expect(toMinorUnits('10.25', currencyExponent('USD'))).toBe(1025n);
    expect(toMinorUnits('10.25', currencyExponent('EUR'))).toBe(1025n);
  });

  it('uses no decimals for JPY', () => {
    expect(currencyExponent('JPY')).toBe(0);
    expect(toMinorUnits('100', 0)).toBe(100n);
    expect(fromMinorUnits(100n, 0).toString()).toBe('100');
  });

  it('uses three decimals for KWD', () => {
    expect(currencyExponent('KWD')).toBe(3);
    expect(toMinorUnits('1.234', 3)).toBe(1234n);
    expect(fromMinorUnits(1234n, 3).toString()).toBe('1.234');
  });

  it('uses four decimals for CLF', () => {
    expect(currencyExponent('CLF')).toBe(4);
    expect(toMinorUnits('1.2345', 4)).toBe(12345n);
    expect(fromMinorUnits(12345n, 4).toString()).toBe('1.2345');
  });

  it('handles four-decimal source values exactly at the currency precision', () => {
    expect(toMinorUnits(new Prisma.Decimal('10.2500'), 2)).toBe(1025n);
    expect(toMinorUnits(new Prisma.Decimal('1.2340'), 3)).toBe(1234n);
  });

  it('rejects values that exceed the currency precision', () => {
    expect(() => toMinorUnits('10.255', 2)).toThrow(/cannot be represented/);
    expect(() => toMinorUnits('100.5', 0)).toThrow(/cannot be represented/);
    expect(() => toMinorUnits('1.2345', 3)).toThrow(/cannot be represented/);
    expect(() => toMinorUnits('1.23456', 4)).toThrow(/cannot be represented/);
  });

  it('rejects unknown currency codes instead of assuming two decimals', () => {
    expect(() => currencyExponent('ZZZ')).toThrow(/ISO 4217/);
    expect(() => currencyExponent('US')).toThrow(/ISO 4217/);
    expect(() => currencyExponent('')).toThrow(/ISO 4217/);
  });

  it('rejects XDR because it has no ordinary minor unit', () => {
    expect(() => currencyExponent('XDR')).toThrow(/ISO 4217/);
  });
});

describe('DECIMAL(19,4) range limits', () => {
  it('computes the per-exponent minor-unit ceiling', () => {
    expect(maxMinorUnits(0)).toBe(10n ** 15n - 1n);
    expect(maxMinorUnits(2)).toBe(10n ** 17n - 1n);
    expect(maxMinorUnits(3)).toBe(10n ** 18n - 1n);
    expect(maxMinorUnits(4)).toBe(10n ** 19n - 1n);
  });

  it('accepts the largest representable amount for each exponent', () => {
    expect(toMinorUnits('999999999999999', 0)).toBe(10n ** 15n - 1n);
    expect(toMinorUnits('999999999999999.99', 2)).toBe(10n ** 17n - 1n);
    expect(toMinorUnits('999999999999999.999', 3)).toBe(10n ** 18n - 1n);
    expect(toMinorUnits('999999999999999.9999', 4)).toBe(10n ** 19n - 1n);
  });

  it('rejects amounts one unit above the representable range', () => {
    expect(() => toMinorUnits('1000000000000000', 0)).toThrow(/supported monetary range/);
    expect(() => toMinorUnits('1000000000000000', 2)).toThrow(/supported monetary range/);
    expect(() => toMinorUnits('1000000000000000', 3)).toThrow(/supported monetary range/);
    expect(() => toMinorUnits('1000000000000000', 4)).toThrow(/supported monetary range/);
  });

  it('rejects an absurd amount instead of overflowing the database', () => {
    expect(() => toMinorUnits('100000000000000000000', 2)).toThrow(/supported monetary range/);
  });
});

describe('proportional discount allocation', () => {
  it('floors each share and distributes the remainder to the largest fraction', () => {
    const allocations = allocateDiscount(1000n, [
      { vendorOrderId: 'order-a', subtotalMinor: 3333n },
      { vendorOrderId: 'order-b', subtotalMinor: 3333n },
      { vendorOrderId: 'order-c', subtotalMinor: 3334n },
    ]);

    expect(allocations.get('order-a')).toBe(333n);
    expect(allocations.get('order-b')).toBe(333n);
    expect(allocations.get('order-c')).toBe(334n);
    expect([...allocations.values()].reduce((a, b) => a + b, 0n)).toBe(1000n);
  });

  it('tie-breaks equal fractions by VendorOrder id, not vendor id', () => {
    const allocations = allocateDiscount(101n, [
      { vendorOrderId: 'zzzz-order', subtotalMinor: 500n },
      { vendorOrderId: 'aaaa-order', subtotalMinor: 500n },
    ]);

    expect(allocations.get('aaaa-order')).toBe(51n);
    expect(allocations.get('zzzz-order')).toBe(50n);
  });

  it('rejects a discount that exceeds the eligible product amount', () => {
    expect(() =>
      allocateDiscount(1001n, [
        { vendorOrderId: 'order-a', subtotalMinor: 500n },
        { vendorOrderId: 'order-b', subtotalMinor: 500n },
      ]),
    ).toThrow(/exceeds eligible amount/);
  });

  it('never allocates more than a vendor order subtotal', () => {
    const allocations = allocateDiscount(1000n, [
      { vendorOrderId: 'order-a', subtotalMinor: 1000n },
      { vendorOrderId: 'order-b', subtotalMinor: 0n },
    ]);

    expect(allocations.get('order-a')).toBe(1000n);
    expect(allocations.has('order-b')).toBe(false);
  });

  it('keeps a zero-subtotal vendor out of a mixed allocation', () => {
    const allocations = allocateDiscount(101n, [
      { vendorOrderId: 'order-empty', subtotalMinor: 0n },
      { vendorOrderId: 'order-a', subtotalMinor: 500n },
      { vendorOrderId: 'order-b', subtotalMinor: 500n },
    ]);

    expect(allocations.has('order-empty')).toBe(false);
    expect([...allocations.values()].reduce((a, b) => a + b, 0n)).toBe(101n);
  });

  it('returns no allocations when every subtotal is zero', () => {
    const allocations = allocateDiscount(0n, [
      { vendorOrderId: 'order-a', subtotalMinor: 0n },
      { vendorOrderId: 'order-b', subtotalMinor: 0n },
    ]);

    expect(allocations.size).toBe(0);
  });
});

describe('currency-aware percentage arithmetic', () => {
  it('floors percentages at minor-unit precision', () => {
    expect(percentageOfFloor(10000n, new Prisma.Decimal('10.0000'))).toBe(1000n);
    expect(percentageOfFloor(999n, new Prisma.Decimal('10.0000'))).toBe(99n);
    expect(percentageOfFloor(100n, new Prisma.Decimal('33.3333'))).toBe(33n);
  });
});

describe('approved commission floor policy', () => {
  const cases = [
    { exponent: 0, base: 999n, commission: 99n },
    { exponent: 2, base: 3333n, commission: 333n },
    { exponent: 3, base: 1234n, commission: 123n },
    { exponent: 4, base: 12345n, commission: 1234n },
  ];

  it.each(cases)(
    'floors 10% at exponent $exponent and keeps payout exact',
    ({ base, commission }) => {
      const actual = rateOfFloor(base, new Prisma.Decimal('0.1'));
      const payout = base - actual;

      expect(actual).toBe(commission);
      expect(actual * 10n).toBeLessThanOrEqual(base);
      expect(actual + payout).toBe(base);
    },
  );

  it('returns zero commission for a zero base', () => {
    expect(rateOfFloor(0n, new Prisma.Decimal('0.1'))).toBe(0n);
  });
});
