import type { Prisma } from '../../generated/prisma/client.js';

/**
 * Releases the coupon redemption of an order exactly once, inside the caller's
 * transaction.
 *
 * The conditional update on `status = 'ACTIVE'` is the guard: only the caller
 * that changes ACTIVE to RELEASED decrements `Coupon.redemptionCount`, so
 * repeated cancellation, refund, and reconciliation calls cannot decrement
 * twice. The decrement is clamped at zero and the migration adds a CHECK
 * constraint, so the counter can never become negative.
 *
 * A released redemption stays in the table as history and no longer counts
 * toward the global or per-user limits.
 *
 * @returns true when this call changed an active redemption to released.
 */
export async function releaseCouponRedemption(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<boolean> {
  const redemption = await tx.couponRedemption.findFirst({
    where: { orderId, status: 'ACTIVE' },
    select: { id: true, couponId: true },
  });
  if (!redemption) return false;

  const released = await tx.couponRedemption.updateMany({
    where: { id: redemption.id, status: 'ACTIVE' },
    data: { status: 'RELEASED', releasedAt: new Date() },
  });
  if (released.count === 0) return false;

  await tx.$executeRaw`
    UPDATE coupons
    SET redemption_count = GREATEST(redemption_count - 1, 0), updated_at = NOW()
    WHERE id = ${redemption.couponId}::uuid
  `;
  return true;
}
