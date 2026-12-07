import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

type CartWithItems = Prisma.CartGetPayload<{ include: { items: true } }>;

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async getCart(userId: string): Promise<CartWithItems> {
    const cart = await this.prisma.cart.upsert({
      where: { userId },
      create: { userId },
      update: {},
      include: { items: true },
    });
    return cart;
  }

  async addItem(userId: string, listingId: string, quantity: number): Promise<CartWithItems> {
    const listing = await this.prisma.vendorListing.findUnique({
      where: { id: listingId },
      include: { inventory: true },
    });
    if (!listing || listing.status !== 'ACTIVE') {
      throw new NotFoundException('Listing not found or inactive.');
    }
    if (listing.inventory) {
      const available = listing.inventory.quantity - listing.inventory.reserved;
      if (quantity > available) {
        throw new BadRequestException('Insufficient stock.');
      }
    }

    const cart = await this.getCart(userId);
    const existing = cart.items.find((i) => i.listingId === listingId);
    if (existing) {
      const newQty = existing.quantity + quantity;
      if (listing.inventory) {
        const available = listing.inventory.quantity - listing.inventory.reserved;
        if (newQty > available) throw new BadRequestException('Insufficient stock.');
      }
      await this.prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: newQty },
      });
    } else {
      await this.prisma.cartItem.create({
        data: { cartId: cart.id, listingId, quantity },
      });
    }
    return this.getCart(userId);
  }

  async updateItem(userId: string, itemId: string, quantity: number): Promise<CartWithItems> {
    const cart = await this.getCart(userId);
    const item = cart.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundException('Cart item not found.');
    const listing = await this.prisma.vendorListing.findUnique({
      where: { id: item.listingId },
      include: { inventory: true },
    });
    if (listing?.inventory) {
      const available = listing.inventory.quantity - listing.inventory.reserved;
      if (quantity > available) throw new BadRequestException('Insufficient stock.');
    }
    await this.prisma.cartItem.update({ where: { id: itemId }, data: { quantity } });
    return this.getCart(userId);
  }

  async removeItem(userId: string, itemId: string): Promise<CartWithItems> {
    const cart = await this.getCart(userId);
    const item = cart.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundException('Cart item not found.');
    await this.prisma.cartItem.delete({ where: { id: itemId } });
    return this.getCart(userId);
  }

  async clear(userId: string): Promise<CartWithItems> {
    const cart = await this.getCart(userId);
    await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    return this.getCart(userId);
  }
}