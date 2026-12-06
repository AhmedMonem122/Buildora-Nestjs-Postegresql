import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { SetInventoryDto } from './dto/set-inventory.dto.js';
import type { AdjustInventoryDto } from './dto/adjust-inventory.dto.js';
import type { InventoryResponseDto } from './dto/inventory-response.dto.js';

interface InventoryRow {
  id: string;
  listingId: string;
  quantity: number;
  reserved: number;
  createdAt: Date;
  updatedAt: Date;
}

function toResponse(row: InventoryRow): InventoryResponseDto {
  return {
    id: row.id,
    listingId: row.listingId,
    quantity: row.quantity,
    reserved: row.reserved,
    available: row.quantity - row.reserved,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertListingOwned(vendorId: string, listingId: string): Promise<void> {
    const listing = await this.prisma.vendorListing.findFirst({
      where: { id: listingId, vendorId },
      select: { id: true },
    });
    if (!listing) {
      throw this.listingNotFound();
    }
  }

  async get(vendorId: string, listingId: string): Promise<InventoryResponseDto> {
    await this.assertListingOwned(vendorId, listingId);

    const row = await this.prisma.inventoryItem.findUnique({
      where: { listingId },
    });

    if (!row) {
      throw this.notFound();
    }

    return toResponse(row as unknown as InventoryRow);
  }

  async set(vendorId: string, listingId: string, dto: SetInventoryDto): Promise<InventoryResponseDto> {
    await this.assertListingOwned(vendorId, listingId);

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string; quantity: number; reserved: number }[]>`
        SELECT id, quantity, reserved FROM inventory_items WHERE listing_id = ${listingId}::uuid FOR UPDATE
      `;

      const existing = locked[0];
      if (existing && dto.quantity < existing.reserved) {
        throw this.invalid('Quantity cannot be less than reserved stock.');
      }

      let row: InventoryRow;
      if (existing) {
        row = (await tx.inventoryItem.update({
          where: { listingId },
          data: { quantity: dto.quantity },
        })) as unknown as InventoryRow;
      } else {
        row = (await tx.inventoryItem.create({
          data: { listingId, quantity: dto.quantity, reserved: 0 },
        })) as unknown as InventoryRow;
      }

      return toResponse(row);
    });
  }

  async adjust(vendorId: string, listingId: string, dto: AdjustInventoryDto): Promise<InventoryResponseDto> {
    await this.assertListingOwned(vendorId, listingId);

    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string; quantity: number; reserved: number }[]>`
        SELECT id, quantity, reserved FROM inventory_items WHERE listing_id = ${listingId}::uuid FOR UPDATE
      `;

      const existing = locked[0];

      if (!existing) {
        if (dto.delta < 0) {
          throw this.invalid('Cannot reduce stock below zero.');
        }
        const created = (await tx.inventoryItem.create({
          data: { listingId, quantity: dto.delta, reserved: 0 },
        })) as unknown as InventoryRow;
        return toResponse(created);
      }

      const nextQuantity = existing.quantity + dto.delta;
      if (nextQuantity < existing.reserved) {
        throw this.invalid('Quantity cannot be less than reserved stock.');
      }
      if (nextQuantity < 0) {
        throw this.invalid('Quantity cannot be negative.');
      }

      const updated = (await tx.inventoryItem.update({
        where: { listingId },
        data: { quantity: nextQuantity },
      })) as unknown as InventoryRow;

      return toResponse(updated);
    });
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.INVENTORY_NOT_FOUND, message: 'The requested inventory item was not found.' });
  }

  private listingNotFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.VENDOR_LISTING_NOT_FOUND, message: 'The requested vendor listing was not found.' });
  }

  private invalid(message: string): BadRequestException {
    return new BadRequestException({ code: ERROR_CODES.INVENTORY_INVALID, message });
  }
}