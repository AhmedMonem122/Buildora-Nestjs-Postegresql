import { describe, expect, it, vi } from 'vitest';
import { releaseCouponRedemption } from './coupon-redemption-release.js';

function makeTx(overrides: Record<string, any> = {}): any {
  return {
    couponRedemption: {
      findFirst: vi.fn().mockResolvedValue(null),
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    $executeRaw: vi.fn().mockResolvedValue(1),
    ...overrides,
  };
}

describe('releaseCouponRedemption', () => {
  it('releases an active redemption and decrements the counter', async () => {
    const tx = makeTx();
    tx.couponRedemption.findFirst.mockResolvedValue({ id: 'redemption-1', couponId: 'coupon-1' });
    tx.couponRedemption.updateMany.mockResolvedValue({ count: 1 });

    const released = await releaseCouponRedemption(tx, 'order-1');

    expect(released).toBe(true);
    expect(tx.couponRedemption.findFirst).toHaveBeenCalledWith({
      where: { orderId: 'order-1', status: 'ACTIVE' },
      select: { id: true, couponId: true },
    });
    expect(tx.couponRedemption.updateMany).toHaveBeenCalledWith({
      where: { id: 'redemption-1', status: 'ACTIVE' },
      data: { status: 'RELEASED', releasedAt: expect.any(Date) },
    });
    const decrement = tx.$executeRaw.mock.calls[0][0].join(' ');
    expect(decrement).toContain('UPDATE coupons');
    expect(decrement).toContain('GREATEST(redemption_count - 1, 0)');
  });

  it('does nothing when the order has no active redemption', async () => {
    const tx = makeTx();

    const released = await releaseCouponRedemption(tx, 'order-1');

    expect(released).toBe(false);
    expect(tx.couponRedemption.updateMany).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('does not decrement when the conditional release finds no active row', async () => {
    const tx = makeTx();
    tx.couponRedemption.findFirst.mockResolvedValue({ id: 'redemption-1', couponId: 'coupon-1' });
    tx.couponRedemption.updateMany.mockResolvedValue({ count: 0 });

    const released = await releaseCouponRedemption(tx, 'order-1');

    expect(released).toBe(false);
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('decrements at most once across repeated release calls', async () => {
    const tx = makeTx();
    tx.couponRedemption.findFirst
      .mockResolvedValueOnce({ id: 'redemption-1', couponId: 'coupon-1' })
      .mockResolvedValue(null);
    tx.couponRedemption.updateMany.mockResolvedValue({ count: 1 });

    const first = await releaseCouponRedemption(tx, 'order-1');
    const second = await releaseCouponRedemption(tx, 'order-1');

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(tx.couponRedemption.updateMany).toHaveBeenCalledTimes(1);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });
});
