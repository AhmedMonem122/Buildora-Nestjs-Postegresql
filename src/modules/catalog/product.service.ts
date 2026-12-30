import {
  ConflictException,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { CreateProductDto } from './dto/create-product.dto.js';
import type { UpdateProductDto } from './dto/update-product.dto.js';
import type { ProductResponseDto } from './dto/product-response.dto.js';
import type { PublicOfferDto, PublicProductDto } from './dto/public-product.dto.js';
import type { PublicVendorDto } from './dto/public-vendor.dto.js';

interface ProductRow {
  id: string;
  name: string;
  primaryCategoryId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  additionalCategories: { categoryId: string }[];
}

interface PublishedListingRow {
  id: string;
  vendorId: string;
  variantId: string;
  price: unknown;
  currency: string;
  vendor: { name: string; slug: string };
  inventory: { quantity: number; reserved: number } | null;
}

interface PublishedProductRow {
  id: string;
  name: string;
  primaryCategoryId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  additionalCategories: { categoryId: string }[];
  variants: { id: string; isDefault: boolean; listings: PublishedListingRow[] }[];
}

const PUBLIC_PRODUCT_INCLUDE = {
  additionalCategories: true,
  variants: {
    where: { status: 'ACTIVE' },
    orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    include: {
      listings: {
        where: { status: 'ACTIVE', vendor: { status: 'ACTIVE' } },
        orderBy: [{ price: 'asc' }, { id: 'asc' }],
        include: {
          vendor: { select: { name: true, slug: true } },
          inventory: { select: { quantity: true, reserved: true } },
        },
      },
    },
  },
} satisfies Prisma.ProductInclude;

function toPublicProduct(row: PublishedProductRow): PublicProductDto {
  const offers: PublicOfferDto[] = [];
  for (const variant of row.variants ?? []) {
    for (const listing of variant.listings ?? []) {
      const available = Math.max(0, (listing.inventory?.quantity ?? 0) - (listing.inventory?.reserved ?? 0));
      offers.push({
        id: listing.id,
        vendorId: listing.vendorId,
        vendorName: listing.vendor.name,
        vendorSlug: listing.vendor.slug,
        variantId: listing.variantId,
        price: Number(listing.price),
        currency: listing.currency,
        inStock: available > 0,
        availableQuantity: available,
      });
    }
  }

  return {
    id: row.id,
    name: row.name,
    primaryCategoryId: row.primaryCategoryId,
    additionalCategoryIds: (row.additionalCategories ?? []).map((entry) => entry.categoryId).sort(),
    status: 'PUBLISHED',
    offers,
    variants: (row.variants ?? []).map((v) => ({ id: v.id, isDefault: v.isDefault })),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toResponse(row: ProductRow): ProductResponseDto {
  return {
    id: row.id,
    name: row.name,
    primaryCategoryId: row.primaryCategoryId,
    additionalCategoryIds: (row.additionalCategories ?? [])
      .map((entry) => entry.categoryId)
      .sort(),
    status: row.status as ProductResponseDto['status'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class ProductService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateProductDto): Promise<ProductResponseDto> {
    const additionalIds = [...new Set(dto.additionalCategoryIds ?? [])];

    if (additionalIds.includes(dto.primaryCategoryId)) {
      throw this.categoryOverlap();
    }

    const primary = await this.prisma.category.findUnique({
      where: { id: dto.primaryCategoryId },
      select: { id: true },
    });
    if (!primary) {
      throw this.primaryCategoryInvalid();
    }

    if (additionalIds.length > 0) {
      const found = await this.prisma.category.findMany({
        where: { id: { in: additionalIds } },
        select: { id: true },
      });
      if (found.length !== additionalIds.length) {
        throw this.additionalCategoryInvalid();
      }
    }

    try {
      const created = await this.prisma.product.create({
        data: {
          name: dto.name,
          primaryCategoryId: dto.primaryCategoryId,
          status: 'DRAFT',
          additionalCategories: {
            create: additionalIds.map((categoryId) => ({ categoryId })),
          },
        },
        include: { additionalCategories: true },
      });

      return toResponse(created);
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw this.primaryCategoryInvalid();
      }
      throw error;
    }
  }

  async findAll(): Promise<ProductResponseDto[]> {
    const rows = await this.prisma.product.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: { additionalCategories: true },
    });

    return rows.map((row) => toResponse(row as unknown as ProductRow));
  }

  /** Published products with active offers from active vendors, for public browsing. */
  /** Active vendors that currently have at least one live offer in the public marketplace. */
  async findActiveVendors(): Promise<PublicVendorDto[]> {
    const vendors = await this.prisma.vendor.findMany({
      where: {
        status: 'ACTIVE',
        listings: {
          some: {
            status: 'ACTIVE',
            variant: { status: 'ACTIVE', product: { status: 'PUBLISHED' } },
          },
        },
      },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        slug: true,
        description: true,
        listings: {
          where: {
            status: 'ACTIVE',
            variant: { status: 'ACTIVE', product: { status: 'PUBLISHED' } },
          },
          select: { variant: { select: { productId: true } } },
        },
      },
    });

    return vendors.map((vendor) => ({
      id: vendor.id,
      name: vendor.name,
      slug: vendor.slug,
      description: vendor.description,
      offerCount: vendor.listings.length,
      productCount: new Set(vendor.listings.map((listing) => listing.variant.productId)).size,
    }));
  }

  async findPublished(): Promise<PublicProductDto[]> {
    const rows = await this.prisma.product.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: PUBLIC_PRODUCT_INCLUDE,
    });

    return rows.map((row) => toPublicProduct(row as unknown as PublishedProductRow));
  }

  async findPublishedOne(id: string): Promise<PublicProductDto> {
    const row = await this.prisma.product.findFirst({
      where: { id, status: 'PUBLISHED' },
      include: PUBLIC_PRODUCT_INCLUDE,
    });

    if (!row) {
      throw this.notFound();
    }

    return toPublicProduct(row);
  }

  async findOne(id: string): Promise<ProductResponseDto> {
    const row = await this.prisma.product.findUnique({
      where: { id },
      include: { additionalCategories: true },
    });

    if (!row) {
      throw this.notFound();
    }

    return toResponse(row);
  }

  async update(id: string, dto: UpdateProductDto): Promise<ProductResponseDto> {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { additionalCategories: true },
    });

    if (!existing) {
      throw this.notFound();
    }

    if (existing.status !== 'DRAFT') {
      throw this.stateInvalid();
    }

    const nextPrimaryId = dto.primaryCategoryId ?? existing.primaryCategoryId;
    const nextAdditionalIds =
      dto.additionalCategoryIds !== undefined
        ? [...new Set(dto.additionalCategoryIds)]
        : existing.additionalCategories.map((entry) => entry.categoryId);

    if (nextAdditionalIds.includes(nextPrimaryId)) {
      throw this.categoryOverlap();
    }

    if (dto.primaryCategoryId !== undefined) {
      const primary = await this.prisma.category.findUnique({
        where: { id: dto.primaryCategoryId },
        select: { id: true },
      });
      if (!primary) {
        throw this.primaryCategoryInvalid();
      }
    }

    if (dto.additionalCategoryIds !== undefined && nextAdditionalIds.length > 0) {
      const found = await this.prisma.category.findMany({
        where: { id: { in: nextAdditionalIds } },
        select: { id: true },
      });
      if (found.length !== nextAdditionalIds.length) {
        throw this.additionalCategoryInvalid();
      }
    }

    try {
      const updated = await this.prisma.product.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.primaryCategoryId !== undefined ? { primaryCategoryId: dto.primaryCategoryId } : {}),
          ...(dto.additionalCategoryIds !== undefined
            ? {
                additionalCategories: {
                  deleteMany: {},
                  create: nextAdditionalIds.map((categoryId) => ({ categoryId })),
                },
              }
            : {}),
        },
        include: { additionalCategories: true },
      });

      return toResponse(updated);
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw this.notFound();
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
        throw this.primaryCategoryInvalid();
      }
      throw error;
    }
  }

  async publish(id: string): Promise<ProductResponseDto> {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { additionalCategories: true },
    });

    if (!existing) {
      throw this.notFound();
    }

    if (existing.status !== 'DRAFT') {
      throw this.stateInvalid();
    }

    const primary = await this.prisma.category.findUnique({
      where: { id: existing.primaryCategoryId },
      select: { status: true },
    });
    if (!primary || primary.status !== 'ACTIVE') {
      throw this.publicationInvalid();
    }

    const additionalIds = existing.additionalCategories.map((entry) => entry.categoryId);
    if (additionalIds.length > 0) {
      const found = await this.prisma.category.findMany({
        where: { id: { in: additionalIds } },
        select: { id: true, status: true },
      });
      if (found.length !== additionalIds.length || found.some((category) => category.status !== 'ACTIVE')) {
        throw this.publicationInvalid();
      }
    }

    // Publication validation: at least one ACTIVE variant, required attributes present.
    const variants = await this.prisma.productVariant.findMany({
      where: { productId: id },
      include: { values: true },
    });
    const activeVariants = variants.filter((v: { status: string }) => v.status === 'ACTIVE');
    if (activeVariants.length === 0) {
      throw this.publicationInvalid();
    }

    const requiredAttrs = await this.prisma.categoryAttribute.findMany({
      where: { categoryId: existing.primaryCategoryId, isRequired: true },
      select: { attributeId: true },
    });
    const requiredIds = requiredAttrs.map((a: { attributeId: string }) => a.attributeId);
    for (const variant of activeVariants) {
      const valueAttrIds = new Set((variant.values ?? []).map((val: { attributeId: string }) => val.attributeId));
      for (const reqId of requiredIds) {
        if (!valueAttrIds.has(reqId)) {
          throw this.publicationInvalid();
        }
      }
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: { status: 'PUBLISHED' },
      include: { additionalCategories: true },
    });

    return toResponse(updated);
  }

  async archive(id: string): Promise<ProductResponseDto> {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { additionalCategories: true },
    });

    if (!existing) {
      throw this.notFound();
    }

    if (existing.status === 'ARCHIVED') {
      throw this.stateInvalid();
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: { status: 'ARCHIVED' },
      include: { additionalCategories: true },
    });

    return toResponse(updated);
  }

  async restore(id: string): Promise<ProductResponseDto> {
    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { additionalCategories: true },
    });

    if (!existing) {
      throw this.notFound();
    }

    if (existing.status !== 'ARCHIVED') {
      throw this.stateInvalid();
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: { status: 'DRAFT' },
      include: { additionalCategories: true },
    });

    return toResponse(updated);
  }

  async addAdditionalCategory(productId: string, categoryId: string): Promise<ProductResponseDto> {
    const existing = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { additionalCategories: true },
    });

    if (!existing) {
      throw this.notFound();
    }

    if (existing.status !== 'DRAFT') {
      throw this.stateInvalid();
    }

    if (categoryId === existing.primaryCategoryId) {
      throw this.categoryOverlap();
    }

    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
      select: { id: true },
    });
    if (!category) {
      throw this.additionalCategoryInvalid();
    }

    if (existing.additionalCategories.some((entry) => entry.categoryId === categoryId)) {
      throw this.categoryOverlap();
    }

    try {
      await this.prisma.productAdditionalCategory.create({
        data: { productId, categoryId },
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw this.categoryOverlap();
      }
      throw error;
    }

    return this.findOne(productId);
  }

  async removeAdditionalCategory(productId: string, categoryId: string): Promise<void> {
    const existing = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, status: true },
    });

    if (!existing) {
      throw this.notFound();
    }

    if (existing.status !== 'DRAFT') {
      throw this.stateInvalid();
    }

    try {
      await this.prisma.productAdditionalCategory.delete({
        where: { productId_categoryId: { productId, categoryId } },
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw this.additionalCategoryNotFound();
      }
      throw error;
    }
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.PRODUCT_NOT_FOUND, message: 'The requested product was not found.' });
  }

  private primaryCategoryInvalid(): BadRequestException {
    return new BadRequestException({ code: ERROR_CODES.PRODUCT_PRIMARY_CATEGORY_INVALID, message: 'The primary category is invalid.' });
  }

  private additionalCategoryInvalid(): BadRequestException {
    return new BadRequestException({ code: ERROR_CODES.PRODUCT_ADDITIONAL_CATEGORY_INVALID, message: 'One or more additional categories are invalid.' });
  }

  private additionalCategoryNotFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.PRODUCT_ADDITIONAL_CATEGORY_INVALID, message: 'The additional category assignment was not found.' });
  }

  private categoryOverlap(): ConflictException {
    return new ConflictException({ code: ERROR_CODES.PRODUCT_CATEGORY_OVERLAP, message: 'A category cannot be both primary and additional.' });
  }

  private stateInvalid(): ConflictException {
    return new ConflictException({ code: ERROR_CODES.PRODUCT_STATE_INVALID, message: 'The product state does not allow this operation.' });
  }

  private publicationInvalid(): ConflictException {
    return new ConflictException({ code: ERROR_CODES.PRODUCT_PUBLICATION_INVALID, message: 'The product does not satisfy publication requirements.' });
  }
}