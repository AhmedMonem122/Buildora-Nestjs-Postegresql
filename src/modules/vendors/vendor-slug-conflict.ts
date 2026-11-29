import { Prisma } from '../../generated/prisma/client.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Prisma 7.10.1 with @prisma/adapter-pg exposes the physical constraint name
 * at meta.driverAdapterError.cause.constraint.index. Only that exact slug
 * constraint is retryable; anything else must surface as a generic conflict.
 */
export function isVendorSlugConflict(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }

  const meta = error.meta;
  if (!isRecord(meta)) {
    return false;
  }

  const driverAdapterError = meta.driverAdapterError;
  if (!isRecord(driverAdapterError)) {
    return false;
  }

  const cause = driverAdapterError.cause;
  if (!isRecord(cause)) {
    return false;
  }

  const constraint = cause.constraint;
  if (!isRecord(constraint)) {
    return false;
  }

  return constraint.index === 'vendors_slug_key';
}
