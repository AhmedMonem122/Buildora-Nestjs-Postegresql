import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { findCurrencyExponent, normalizeCurrencyCode } from '../../common/money/iso-4217.js';
import { toMinorUnits } from '../../common/money/money.js';

/**
 * Stripe-owned amount and currency policy.
 *
 * Stripe's amount rules are NOT identical to ISO 4217: several currencies use
 * a different minor unit than the ISO exponent. This module is the only place
 * that converts an internal decimal amount into a Stripe `amount` value, so
 * payment creation, refunds, webhook validation and refund reconciliation all
 * use the same rules. Internal accounting still uses ISO 4217 exponents.
 *
 * Sources (public documentation, read on 2026-12-09, no API call):
 * - https://docs.stripe.com/currencies  (zero-decimal list, special cases,
 *   minimum amounts, maximum amount of 8 digits for PaymentIntents)
 * - Stripe SDK: PaymentIntents.create `amount` describes the smallest
 *   currency unit and supports up to eight digits.
 * - Stripe support: BHD, JOD, KWD, OMR and TND are chargeable three-decimal
 *   currencies.
 */

/** Stripe zero-decimal currencies: the amount is the whole currency unit. */
const STRIPE_ZERO_DECIMAL: ReadonlySet<string> = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'JPY',
  'KMF',
  'KRW',
  'MGA',
  'PYG',
  'RWF',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
]);

/**
 * Currencies that ISO 4217 gives exponent 0, but Stripe requires a
 * two-decimal amount whose decimal part is always `00` (for example 5 ISK is
 * sent as `500`).
 */
const STRIPE_TWO_DECIMAL_COMPAT: ReadonlySet<string> = new Set(['ISK', 'UGX']);

/** Chargeable Stripe three-decimal currencies. */
const STRIPE_THREE_DECIMAL: ReadonlySet<string> = new Set([
  'BHD',
  'JOD',
  'KWD',
  'OMR',
  'TND',
]);

/**
 * ISO 4217 codes that are units of account or funds, not payment currencies.
 * Stripe documents no PaymentIntent representation for them, so they are
 * rejected instead of being silently converted.
 */
const STRIPE_UNSUPPORTED: ReadonlySet<string> = new Set(['CLF', 'UYW', 'UYI', 'XDR']);

/**
 * Documented minimum charge amounts, in Stripe minor units. Currencies not in
 * this table have no published per-currency minimum in the Stripe currency
 * guide; their minimum depends on the account's settlement currency, so it is
 * left to Stripe instead of being guessed.
 */
const STRIPE_MINIMUM_CHARGE_MINOR: Readonly<Record<string, number>> = {
  AED: 200,
  ARS: 50,
  AUD: 50,
  BRL: 50,
  CAD: 50,
  CHF: 50,
  COP: 50,
  CZK: 1500,
  DKK: 250,
  EUR: 50,
  GBP: 30,
  HKD: 400,
  HUF: 17500,
  IDR: 50,
  ILS: 50,
  INR: 50,
  JPY: 50,
  KRW: 50,
  MXN: 1000,
  MYR: 200,
  NOK: 300,
  NZD: 50,
  PHP: 50,
  PLN: 200,
  RON: 200,
  RUB: 50,
  SEK: 300,
  SGD: 50,
  THB: 1000,
  USD: 50,
  ZAR: 50,
};

/**
 * PaymentIntent amount values support up to eight digits, so the largest
 * amount Stripe accepts for a PaymentIntent is 99,999,999 minor units.
 */
export const STRIPE_MAX_AMOUNT_MINOR = 99_999_999;

export interface StripeCurrencyPolicy {
  /** Uppercase ISO 4217 code. */
  currency: string;
  /** Exponent Stripe expects for its `amount` value. */
  exponent: number;
}

/**
 * Resolves the Stripe amount representation for a currency. Unknown ISO codes,
 * units of account and currencies whose Stripe representation is not
 * documented are rejected before any provider call.
 */
export function stripeCurrencyPolicy(currency: string): StripeCurrencyPolicy {
  const normalized = normalizeCurrencyCode(currency);
  const isoExponent = findCurrencyExponent(normalized);
  if (isoExponent === undefined) {
    throw new BadRequestException(
      `Currency ${JSON.stringify(currency)} is not a known ISO 4217 currency.`,
    );
  }
  if (STRIPE_UNSUPPORTED.has(normalized)) {
    throw new BadRequestException(
      `Currency ${normalized} is not supported by Stripe PaymentIntents.`,
    );
  }

  if (STRIPE_TWO_DECIMAL_COMPAT.has(normalized)) {
    return { currency: normalized, exponent: 2 };
  }
  if (STRIPE_ZERO_DECIMAL.has(normalized)) {
    return { currency: normalized, exponent: 0 };
  }
  if (STRIPE_THREE_DECIMAL.has(normalized)) {
    return { currency: normalized, exponent: 3 };
  }

  // Stripe documents two-decimal currencies as the default. ISO zero-decimal
  // currencies outside Stripe's list are rejected instead of being assumed to
  // be chargeable, and no four-decimal currency is chargeable.
  if (isoExponent === 0 || isoExponent === 2) {
    return { currency: normalized, exponent: isoExponent };
  }
  throw new BadRequestException(
    `Currency ${normalized} is not supported by Stripe PaymentIntents.`,
  );
}

/**
 * Converts an exact internal amount into Stripe's integer minor units using
 * the Stripe policy. Rejects unrepresentable values, negative amounts and
 * amounts above the PaymentIntent limit.
 */
export function stripeAmount(value: Prisma.Decimal | number, currency: string): number {
  const policy = stripeCurrencyPolicy(currency);
  const minor = toMinorUnits(value, policy.exponent);
  if (minor < 0n) {
    throw new BadRequestException('Payment amount must not be negative.');
  }
  if (minor > BigInt(STRIPE_MAX_AMOUNT_MINOR)) {
    throw new BadRequestException(
      'Payment amount exceeds the Stripe PaymentIntent maximum for this currency.',
    );
  }
  return Number(minor);
}

/**
 * Converts a charge amount and enforces the documented per-currency minimum.
 * Used only when a new PaymentIntent is created; refunds and webhook
 * validation use `stripeAmount`.
 */
export function stripeChargeAmount(value: Prisma.Decimal | number, currency: string): number {
  const policy = stripeCurrencyPolicy(currency);
  const amount = stripeAmount(value, policy.currency);
  const minimum = STRIPE_MINIMUM_CHARGE_MINOR[policy.currency];
  if (minimum !== undefined && amount < minimum) {
    throw new BadRequestException(
      `Amount is below Stripe's minimum charge for ${policy.currency}.`,
    );
  }
  return amount;
}

/** Lowercase currency code for the Stripe API. */
export function stripeCurrencyCode(currency: string): string {
  return stripeCurrencyPolicy(currency).currency.toLowerCase();
}
