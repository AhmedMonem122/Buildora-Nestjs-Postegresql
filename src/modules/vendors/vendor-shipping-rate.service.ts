import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import {
  assertKnownCurrency,
  currencyExponent,
  fromMinorUnits,
  toMinorUnits,
} from '../../common/money/money.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { VendorShippingRateResponseDto } from './dto/vendor-shipping-rate-response.dto.js';

interface ShippingRateRow {
  id: string;
  vendorId: string;
  currency: string;
  fee: unknown;
  createdAt: Date;
  updatedAt: Date;
}

function toResponse(row: ShippingRateRow): VendorShippingRateResponseDto {
  return {
    id: row.id,
    vendorId: row.vendorId,
    currency: row.currency,
    fee: Number(row.fee),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Vendor-owned shipping rates. Each vendor has at most one authoritative fee
 * per currency, and every query is scoped by the authenticated route vendor so
 * one vendor can never read or change another vendor's rates.
 */
@Injectable()
export class VendorShippingRateService {
  constructor(private readonly prisma: PrismaService) {}

  async list(vendorId: string): Promise<VendorShippingRateResponseDto[]> {
    const rows = await this.prisma.vendorShippingRate.findMany({
      where: { vendorId },
      orderBy: [{ currency: 'asc' }],
    });
    return rows.map((row) => toResponse(row));
  }

  async upsert(
    vendorId: string,
    currency: string,
    fee: number,
  ): Promise<VendorShippingRateResponseDto> {
    const code = assertKnownCurrency(currency);
    const exponent = currencyExponent(code);
    const feeMinor = toMinorUnits(fee, exponent);
    if (feeMinor < 0n) {
      throw new BadRequestException('Shipping fee must be a non-negative number.');
    }

    const canonicalFee = fromMinorUnits(feeMinor, exponent);
    const row = await this.prisma.vendorShippingRate.upsert({
      where: { vendorId_currency: { vendorId, currency: code } },
      create: { vendorId, currency: code, fee: canonicalFee },
      update: { fee: canonicalFee },
    });
    return toResponse(row);
  }

  async remove(vendorId: string, currency: string): Promise<void> {
    const code = assertKnownCurrency(currency);
    const deleted = await this.prisma.vendorShippingRate.deleteMany({
      where: { vendorId, currency: code },
    });
    if (deleted.count === 0) {
      throw new NotFoundException({
        code: ERROR_CODES.VENDOR_SHIPPING_RATE_NOT_FOUND,
        message: 'The requested vendor shipping rate was not found.',
      });
    }
  }
}
