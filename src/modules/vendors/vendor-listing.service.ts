import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { CreateVendorListingDto } from './dto/create-vendor-listing.dto.js';
import type { UpdateVendorListingStatusDto } from './dto/update-vendor-listing-status.dto.js';
import type { VendorListingResponseDto } from './dto/vendor-listing-response.dto.js';

interface ListingRow {
  id: string;
  vendorId: string;
  variantId: string;
  price: unknown;
  currency: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

function toResponse(row: ListingRow): VendorListingResponseDto {
  return {
    id: row.id,
    vendorId: row.vendorId,
    variantId: row.variantId,
    price: Number(row.price),
    currency: row.currency,
    status: row.status as VendorListingResponseDto['status'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class VendorListingService {
  constructor(private readonly prisma: PrismaService) {}

  async create(vendorId: string, dto: CreateVendorListingDto): Promise<VendorListingResponseDto> {
    const variant = await this.prisma.productVariant.findUnique({
      where: { id: dto.variantId },
      select: { id: true },
    });
    if (!variant) {
      throw this.variantNotFound();
    }

    try {
      const created = await this.prisma.vendorListing.create({
        data: {
          vendorId,
          variantId: dto.variantId,
          price: dto.price,
          currency: dto.currency,
          status: 'ACTIVE',
        },
      });

      return toResponse(created);
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw this.conflict();
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw this.variantNotFound();
      }
      throw error;
    }
  }

  async findAll(vendorId: string): Promise<VendorListingResponseDto[]> {
    const rows = await this.prisma.vendorListing.findMany({
      where: { vendorId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });

    return rows.map((row) => toResponse(row as unknown as ListingRow));
  }

  async findOne(vendorId: string, listingId: string): Promise<VendorListingResponseDto> {
    const row = await this.prisma.vendorListing.findFirst({
      where: { id: listingId, vendorId },
    });

    if (!row) {
      throw this.notFound();
    }

    return toResponse(row);
  }

  async updateStatus(
    vendorId: string,
    listingId: string,
    dto: UpdateVendorListingStatusDto,
  ): Promise<VendorListingResponseDto> {
    const existing = await this.prisma.vendorListing.findFirst({
      where: { id: listingId, vendorId },
      select: { id: true },
    });
    if (!existing) {
      throw this.notFound();
    }

    const updated = await this.prisma.vendorListing.update({
      where: { id: listingId },
      data: { status: dto.status },
    });

    return toResponse(updated);
  }

  async remove(vendorId: string, listingId: string): Promise<void> {
    const existing = await this.prisma.vendorListing.findFirst({
      where: { id: listingId, vendorId },
      select: { id: true },
    });
    if (!existing) {
      throw this.notFound();
    }

    await this.prisma.vendorListing.delete({
      where: { id: listingId },
    });
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.VENDOR_LISTING_NOT_FOUND, message: 'The requested vendor listing was not found.' });
  }

  private variantNotFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.PRODUCT_NOT_FOUND, message: 'The requested product variant was not found.' });
  }

  private conflict(): ConflictException {
    return new ConflictException({ code: ERROR_CODES.VENDOR_LISTING_CONFLICT, message: 'This variant is already listed by the vendor.' });
  }
}