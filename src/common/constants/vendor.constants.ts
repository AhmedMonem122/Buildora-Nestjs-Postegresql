/** Approved rate limits for the vendor-creation endpoint. */
export const VENDOR_CREATE_RATE_LIMITS = [
  {
    scope: 'vendor-create-user',
    subject: 'auth.user',
    limit: 5,
    windowMs: 15 * 60_000,
  },
  {
    scope: 'vendor-create-ip',
    subject: 'ip',
    limit: 20,
    windowMs: 15 * 60_000,
  },
] as const;
