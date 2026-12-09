/**
 * ISO 4217 minor-unit exponents for the active currency codes.
 *
 * This table is currency metadata only. It is NOT the platform's
 * supported-market or supported-currency allowlist: listing and checkout
 * currency acceptance is unchanged. It exists so financial arithmetic uses
 * the correct number of decimal places instead of assuming two.
 *
 * Source: ISO 4217 (list of currency codes and minor units). No runtime
 * network call is made; the table is compiled into the application.
 */

/** Currencies whose minor unit is 0 (no decimal places). */
const EXPONENT_ZERO: ReadonlySet<string> = new Set([
  'BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF',
  'UGX', 'UYI', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
]);
// XDR is intentionally absent: ISO 4217 gives it no ordinary minor unit, so it
// is rejected for transactional conversion instead of being treated as an
// integer currency.

/** Currencies whose minor unit is 3 (three decimal places). */
const EXPONENT_THREE: ReadonlySet<string> = new Set([
  'BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND',
]);

/** Currencies whose minor unit is 4 (four decimal places). */
const EXPONENT_FOUR: ReadonlySet<string> = new Set(['CLF', 'UYW']);

/** Currencies whose minor unit is 2 (two decimal places). */
const EXPONENT_TWO: ReadonlySet<string> = new Set([
  'AED', 'AFN', 'ALL', 'AMD', 'ANG', 'AOA', 'ARS', 'AUD', 'AWG', 'AZN',
  'BAM', 'BBD', 'BDT', 'BGN', 'BMD', 'BND', 'BOB', 'BRL', 'BSD', 'BTN',
  'BWP', 'BYN', 'BZD', 'CAD', 'CDF', 'CHF', 'CNY', 'COP', 'CRC', 'CUP',
  'CVE', 'CZK', 'DKK', 'DOP', 'DZD', 'EGP', 'ERN', 'ETB', 'EUR', 'FJD',
  'FKP', 'GBP', 'GEL', 'GHS', 'GIP', 'GMD', 'GTQ', 'GYD', 'HKD', 'HNL',
  'HTG', 'HUF', 'IDR', 'ILS', 'INR', 'IRR', 'JMD', 'KES', 'KGS', 'KHR',
  'KPW', 'KYD', 'KZT', 'LAK', 'LBP', 'LKR', 'LRD', 'LSL', 'MAD', 'MDL',
  'MGA', 'MKD', 'MMK', 'MNT', 'MOP', 'MRU', 'MUR', 'MVR', 'MWK', 'MXN',
  'MYR', 'MZN', 'NAD', 'NGN', 'NIO', 'NOK', 'NPR', 'NZD', 'PAB', 'PEN',
  'PGK', 'PHP', 'PKR', 'PLN', 'QAR', 'RON', 'RSD', 'RUB', 'SAR', 'SBD',
  'SCR', 'SDG', 'SEK', 'SGD', 'SHP', 'SLE', 'SOS', 'SRD', 'SSP', 'STN',
  'SVC', 'SYP', 'SZL', 'THB', 'TJS', 'TMT', 'TOP', 'TRY', 'TTD', 'TWD',
  'TZS', 'UAH', 'USD', 'UYU', 'UZS', 'VES', 'WST', 'XCD', 'YER', 'ZAR',
  'ZMW', 'ZWG',
]);

function normalize(code: string): string {
  return code.trim().toUpperCase();
}

/**
 * Returns the ISO 4217 minor-unit exponent for a currency code, or
 * `undefined` when the code is not a known ISO 4217 currency. Unknown codes
 * are never assumed to be two-decimal currencies.
 */
export function findCurrencyExponent(code: string): number | undefined {
  if (typeof code !== 'string') return undefined;
  const normalized = normalize(code);
  if (!/^[A-Z]{3}$/.test(normalized)) return undefined;

  if (EXPONENT_ZERO.has(normalized)) return 0;
  if (EXPONENT_TWO.has(normalized)) return 2;
  if (EXPONENT_THREE.has(normalized)) return 3;
  if (EXPONENT_FOUR.has(normalized)) return 4;
  return undefined;
}

/** Normalizes a currency code for storage (ISO 4217 codes are uppercase). */
export function normalizeCurrencyCode(code: string): string {
  return normalize(code);
}
