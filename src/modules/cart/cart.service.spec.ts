import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { CartService } from './cart.service.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const LISTING_A = '22222222-2222-4222-8222-222222222222';

function makeListing(overrides: Record<string, unknown> = {}): any {
  return {
    id: LISTING_A,
    vendorId: 'vendor-a',
    status: 'ACTIVE',
    price: new Prisma.Decimal('15.0000'),
    currency: 'USD',
    inventory: { quantity: 10, reserved: 2 },
    ...overrides,
  };
}

function makePrisma(listing: any): any {
  let cartId: string | null = null;
  const items: Record<string, any> = {};
  const prisma: any = {
    vendorListing: { findUnique: vi.fn().mockResolvedValue(listing) },
    cart: {
      upsert: vi.fn().mockImplementation(({ where: _where, create }: any) => {
        if (!cartId) cartId = create.userId;
        return {
          id: 'cart-' + cartId,
          userId: cartId,
          items: Object.values(items),
        };
      }),
    },
    cartItem: {
      update: vi.fn().mockImplementation(({ where, data }: any) => {
        const existing = items[where.id];
        if (!existing) throw new NotFoundException('Cart item not found.');
        existing.quantity = data.quantity;
        return existing;
      }),
      create: vi.fn().mockImplementation(({ data }: any) => {
        const id = 'cart-item-' + data.listingId;
        items[id] = { id, cartId: data.cartId, listingId: data.listingId, quantity: data.quantity };
        return items[id];
      }),
      delete: vi.fn().mockImplementation(({ where }: any) => {
        const deleted = items[where.id];
        delete items[where.id];
        return deleted;
      }),
      deleteMany: vi.fn().mockImplementation(({ where }: any) => {
        if (where.cartId) {
          for (const id of Object.keys(items)) {
            if (items[id].cartId === where.cartId) delete items[id];
          }
        }
        return { count: 0 };
      }),
    },
  };
  return { prisma, cartId: () => cartId, items: () => items };
}

function serviceFor(prisma: any): CartService {
  return new CartService(prisma);
}

describe('CartService', () => {
  let prisma: any;
  let service: CartService;

  beforeEach(() => {
    const { prisma: p } = makePrisma(makeListing());
    prisma = p;
    service = serviceFor(prisma);
  });

  it('creates a cart on first access and returns it', async () => {
    const cart = await service.getCart(USER_ID);
    expect(cart.id).toBe('cart-' + USER_ID);
    expect(prisma.cart.upsert).toHaveBeenCalledWith({
      where: { userId: USER_ID },
      create: { userId: USER_ID },
      update: {},
      include: { items: true },
    });
  });

  it('adds an item to an empty cart', async () => {
    const cart = await service.addItem(USER_ID, LISTING_A, 2);
    expect(cart.items.length).toBe(1);
    expect(prisma.cartItem.create).toHaveBeenCalledWith({
      data: { cartId: expect.any(String), listingId: LISTING_A, quantity: 2 },
    });
  });

  it('increments quantity when the same listing is added again', async () => {
    await service.addItem(USER_ID, LISTING_A, 2);
    await service.addItem(USER_ID, LISTING_A, 3);
    expect(prisma.cartItem.update).toHaveBeenCalledWith({
      where: { id: 'cart-item-' + LISTING_A },
      data: { quantity: 5 },
    });
  });

  it('rejects adding more than available stock', async () => {
    await expect(service.addItem(USER_ID, LISTING_A, 9)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.cartItem.create).not.toHaveBeenCalled();
  });

  it('updates an existing cart item quantity', async () => {
    await service.addItem(USER_ID, LISTING_A, 2);
    await service.updateItem(USER_ID, 'cart-item-' + LISTING_A, 4);
    expect(prisma.cartItem.update).toHaveBeenCalledWith({
      where: { id: 'cart-item-' + LISTING_A },
      data: { quantity: 4 },
    });
  });

  it('rejects updating a cart item that does not exist', async () => {
    await expect(service.updateItem(USER_ID, 'cart-item-missing', 1)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects updating beyond available stock', async () => {
    await service.addItem(USER_ID, LISTING_A, 2);
    await expect(service.updateItem(USER_ID, 'cart-item-' + LISTING_A, 9)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('removes a cart item', async () => {
    await service.addItem(USER_ID, LISTING_A, 2);
    await service.removeItem(USER_ID, 'cart-item-' + LISTING_A);
    expect(prisma.cartItem.delete).toHaveBeenCalledWith({
      where: { id: 'cart-item-' + LISTING_A },
    });
  });

  it('clears the cart', async () => {
    await service.addItem(USER_ID, LISTING_A, 2);
    await service.clear(USER_ID);
    expect(prisma.cartItem.deleteMany).toHaveBeenCalledWith({
      where: { cartId: expect.any(String) },
    });
  });

  it('rejects a non-existent listing', async () => {
    prisma.vendorListing.findUnique.mockResolvedValueOnce(null);
    await expect(service.addItem(USER_ID, LISTING_A, 1)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects an inactive listing', async () => {
    prisma.vendorListing.findUnique.mockResolvedValueOnce(makeListing({ status: 'INACTIVE' }));
    await expect(service.addItem(USER_ID, LISTING_A, 1)).rejects.toBeInstanceOf(NotFoundException);
  });
});
