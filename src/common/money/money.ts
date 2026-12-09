import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { findCurrencyExponent, normalizeCurrencyCode } from './iso-4217.js';

/**
 * Largest magnitude that fits the project's DECIMAL(19, 4) money columns, in
 * minor units for the given currency exponent. DECIMAL(19, 4) stores at most
 * 15 integer digits and 4 decimals, so the minor-unit ceiling is
 * 10^(15 + exponent) - 1. Any amount above this is rejected instead of being
 * sent to PostgreSQL, where it would fail with a numeric overflow.
 */
export function maxMinorUnits(exponent: number): bigint {
  factorFor(exponent);
  return 10n ** BigInt(15 + exponent) - 1n;
}

export type MoneyInput = Prisma.Decimal | string | number | bigint;

function toDecimal(value: MoneyInput): Prisma.Decimal {
  if (value instanceof Prisma.Decimal) return value;
  if (typeof value === 'bigint') return new Prisma.Decimal(value.toString());
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new BadRequestException('A monetary value is not a finite number.');
    }
    return new Prisma.Decimal(value);
  }
  return new Prisma.Decimal(value);
}

/** Resolves a currency's ISO 4217 exponent; rejects unknown codes. */
export function currencyExponent(currency: string): number {
  const exponent = findCurrencyExponent(currency);
  if (exponent === undefined) {
    throw new BadRequestException(
      `Currency ${JSON.stringify(currency)} is not a known ISO 4217 currency.`,
    );
  }
  return exponent;
}

/** Canonical uppercase ISO 4217 code, or a rejection for unknown codes. */
export function assertKnownCurrency(currency: string): string {
  currencyExponent(currency);
  return normalizeCurrencyCode(currency);
}

const POWERS_OF_TEN: readonly bigint[] = [1n, 10n, 100n, 1000n, 10000n];

function factorFor(exponent: number): bigint {
  const factor = POWERS_OF_TEN[exponent];
  if (factor === undefined) {
    throw new BadRequestException(`Currency exponent ${exponent} is not supported.`);
  }
  return factor;
}

/**
 * Converts an exact decimal amount into integer minor units for the given
 * ISO 4217 exponent. Values that need more precision than the currency allows
 * (for example 10.005 USD) and values that cannot fit the money columns are
 * rejected; no value is silently truncated or rounded.
 */
export function toMinorUnits(value: MoneyInput, exponent: number): bigint {
  const factor = factorFor(exponent);
  const decimal = toDecimal(value);
  const scaled = decimal.mul(factor.toString());

  if (!scaled.isInteger()) {
    throw new BadRequestException(
      `Amount ${decimal.toString()} cannot be represented with ${exponent} decimal place(s).`,
    );
  }

  const minor = BigInt(scaled.toFixed(0));
  const limit = maxMinorUnits(exponent);
  if (minor > limit || minor < -limit) {
    throw new BadRequestException('Amount exceeds the supported monetary range.');
  }
  return minor;
}

/** Converts integer minor units back to an exact decimal amount. */
export function fromMinorUnits(minor: bigint, exponent: number): Prisma.Decimal {
  return new Prisma.Decimal(minor.toString()).dividedBy(factorFor(exponent).toString());
}

/**
 * Converts a percentage (for example 10.0000 for 10%) into a scaled integer
 * with four decimal places of the percentage itself.
 */
function percentageToScaledInteger(percentage: MoneyInput): bigint {
  const scaled = toDecimal(percentage).mul('10000');
  if (!scaled.isInteger()) {
    throw new BadRequestException('Coupon percentage has more than four decimal places.');
  }
  const result = BigInt(scaled.toFixed(0));
  if (result < 0n) {
    throw new BadRequestException('Coupon percentage must not be negative.');
  }
  return result;
}

/**
 * Floor of `totalMinor * percentage / 100`, computed with integer arithmetic.
 * Flooring keeps the discount from exceeding the eligible product amount.
 */
export function percentageOfFloor(totalMinor: bigint, percentage: MoneyInput): bigint {
  if (totalMinor < 0n) {
    throw new BadRequestException('Percentage base must not be negative.');
  }
  const scaled = percentageToScaledInteger(percentage);
  return (totalMinor * scaled) / (100n * 10000n);
}

/**
 * Floor of `baseMinor * rate` where `rate` is a fraction (0.1 = 10%),
 * computed with integer arithmetic at the currency's minor-unit precision.
 */
export function rateOfFloor(baseMinor: bigint, rate: Prisma.Decimal): bigint {
  const scaled = rate.mul('10000');
  if (!scaled.isInteger()) {
    throw new BadRequestException('Commission rate has more than four decimal places.');
  }
  const rateScaled = BigInt(scaled.toFixed(0));
  if (rateScaled < 0n) {
    throw new BadRequestException('Commission rate must not be negative.');
  }
  return (baseMinor * rateScaled) / 10000n;
}

export interface DiscountAllocationInput {
  /** Stable VendorOrder identifier, used only as a tie-break. */
  vendorOrderId: string;
  /** Eligible product subtotal in minor units (shipping excluded). */
  subtotalMinor: bigint;
}

/**
 * Allocates `discountMinor` across VendorOrders proportionally to their
 * eligible product subtotals, using floor + largest-remainder distribution.
 * Ties are broken by the VendorOrder identifier, never by the vendor id.
 *
 * The returned map contains an entry for every eligible VendorOrder (a
 * subtotal of zero is not eligible) and its allocations sum to exactly
 * `discountMinor`.
 */
export function allocateDiscount(
  discountMinor: bigint,
  entries: readonly DiscountAllocationInput[],
): Map<string, bigint> {
  if (discountMinor < 0n) {
    throw new BadRequestException('Discount must not be negative.');
  }

  const eligible = entries.filter((entry) => {
    if (entry.subtotalMinor < 0n) {
      throw new BadRequestException('A vendor order subtotal must not be negative.');
    }
    return entry.subtotalMinor > 0n;
  });

  const totalEligible = eligible.reduce((sum, entry) => sum + entry.subtotalMinor, 0n);
  if (discountMinor > totalEligible) {
    throw new BadRequestException('Coupon discount exceeds eligible amount.');
  }

  const allocations = new Map<string, bigint>(eligible.map((entry) => [entry.vendorOrderId, 0n]));
  if (discountMinor === 0n || eligible.length === 0) {
    return allocations;
  }

  let allocated = 0n;
  const remainders = new Map<string, bigint>();

  for (const entry of eligible) {
    const numerator = discountMinor * entry.subtotalMinor;
    const floor = numerator / totalEligible;
    allocations.set(entry.vendorOrderId, floor);
    remainders.set(entry.vendorOrderId, numerator % totalEligible);
    allocated += floor;
  }

  let remainder = discountMinor - allocated;

  const order = [...eligible].sort((a, b) => {
    const left = remainders.get(a.vendorOrderId) ?? 0n;
    const right = remainders.get(b.vendorOrderId) ?? 0n;
    if (left !== right) return left > right ? -1 : 1;
    if (a.vendorOrderId === b.vendorOrderId) return 0;
    return a.vendorOrderId < b.vendorOrderId ? -1 : 1;
  });

  let index = 0;
  while (remainder > 0n) {
    const entry = order[index % order.length];
    const current = allocations.get(entry.vendorOrderId) ?? 0n;
    const cap = entry.subtotalMinor;
    if (current < cap) {
      allocations.set(entry.vendorOrderId, current + 1n);
      remainder -= 1n;
    }
    index += 1;
    if (index > Number(discountMinor) + order.length + 10) {
      throw new BadRequestException('Coupon discount could not be allocated.');
    }
  }

  return allocations;
}
