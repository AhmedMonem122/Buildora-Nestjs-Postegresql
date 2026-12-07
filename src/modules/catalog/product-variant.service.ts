import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { SetDefiningAttributesDto } from './dto/set-defining-attributes.dto.js';
import type { CreateVariantDto } from './dto/create-variant.dto.js';
import type { VariantResponseDto, VariantValueResponseDto } from './dto/variant-response.dto.js';
import { AttributeMode, AttributeDataType } from '../../generated/prisma/enums.js';

interface ValueRow {
  attributeId: string;
  textValue: string | null;
  numberValue: number | null;
  booleanValue: boolean | null;
}

interface VariantRow {
  id: string;
  productId: string;
  isDefault: boolean;
  status: string;
  identityKey: string;
  createdAt: Date;
  updatedAt: Date;
  values: ValueRow[];
}

function toValueResponse(row: ValueRow): VariantValueResponseDto {
  return {
    attributeId: row.attributeId,
    textValue: row.textValue,
    numberValue: row.numberValue,
    booleanValue: row.booleanValue,
  };
}

function toResponse(row: VariantRow): VariantResponseDto {
  return {
    id: row.id,
    productId: row.productId,
    isDefault: row.isDefault,
    status: row.status as VariantResponseDto['status'],
    identityKey: row.identityKey,
    values: (row.values ?? []).map(toValueResponse),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class ProductVariantService {
  constructor(private readonly prisma: PrismaService) {}

  async setDefiningAttributes(productId: string, dto: SetDefiningAttributesDto): Promise<string[]> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, primaryCategoryId: true, status: true },
    });
    if (!product) {
      throw this.productNotFound();
    }
    if (product.status !== 'DRAFT') {
      throw this.stateInvalid();
    }

    const attributeIds = [...new Set(dto.attributeIds)];

    // Validate attributes exist and are assigned to the primary category.
    if (attributeIds.length > 0) {
      const assignments = await this.prisma.categoryAttribute.findMany({
        where: { categoryId: product.primaryCategoryId, attributeId: { in: attributeIds } },
        select: { attributeId: true },
      });
      const assigned = new Set(assignments.map((a) => a.attributeId));
      for (const attrId of attributeIds) {
        if (!assigned.has(attrId)) {
          throw this.attributeNotApplicable();
        }
      }
    }

    // Replace defining set.
    await this.prisma.$transaction(async (tx) => {
      await tx.productVariantDefiningAttribute.deleteMany({ where: { productId } });
      if (attributeIds.length > 0) {
        await tx.productVariantDefiningAttribute.createMany({
          data: attributeIds.map((attributeId) => ({ productId, attributeId })),
          skipDuplicates: true,
        });
      }
    });

    return attributeIds;
  }

  async getDefiningAttributes(productId: string): Promise<string[]> {
    const product = await this.prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (!product) {
      throw this.productNotFound();
    }
    const rows = await this.prisma.productVariantDefiningAttribute.findMany({
      where: { productId },
      select: { attributeId: true },
    });
    return rows.map((r) => r.attributeId);
  }

  async list(productId: string): Promise<VariantResponseDto[]> {
    const product = await this.prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (!product) {
      throw this.productNotFound();
    }
    const rows = await this.prisma.productVariant.findMany({
      where: { productId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
      include: { values: true },
    });
    return rows.map((row) => toResponse(row as unknown as VariantRow));
  }

  async findOne(productId: string, variantId: string): Promise<VariantResponseDto> {
    const row = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
      include: { values: true },
    });
    if (!row) {
      throw this.variantNotFound();
    }
    return toResponse(row);
  }

  async create(productId: string, dto: CreateVariantDto): Promise<VariantResponseDto> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, primaryCategoryId: true, status: true },
    });
    if (!product) {
      throw this.productNotFound();
    }
    if (product.status !== 'DRAFT') {
      throw this.stateInvalid();
    }

    const defining = await this.prisma.productVariantDefiningAttribute.findMany({
      where: { productId },
      select: { attributeId: true },
    });
    const definingIds = defining.map((d) => d.attributeId).sort();

    // Validate values correspond to defining attributes.
    const valueMap = new Map(dto.values.map((v) => [v.attributeId, v]));
    for (const attrId of definingIds) {
      if (!valueMap.has(attrId)) {
        throw this.missingVariantValue();
      }
    }
    for (const v of dto.values) {
      if (!definingIds.includes(v.attributeId)) {
        throw this.notDefiningAttribute();
      }
    }

    // Validate each value against attribute metadata.
    if (definingIds.length > 0) {
      const attrs = await this.prisma.attribute.findMany({
        where: { id: { in: definingIds } },
        include: { options: true },
      });
      const attrById = new Map(attrs.map((a) => [a.id, a]));
      for (const v of dto.values) {
        const attr = attrById.get(v.attributeId);
        if (!attr) {
          throw this.attributeNotFound();
        }
        this.validateValue(attr, v);
      }
    }

    const isDefault = dto.isDefault === true;
    if (isDefault && definingIds.length > 0) {
      throw this.defaultNotAllowed();
    }
    if (!isDefault && definingIds.length === 0) {
      // non-default variant without defining attributes is meaningless
      throw this.defaultRequired();
    }

    // Compute identity key.
    const identityKey = this.computeIdentityKey(definingIds, valueMap);

    // Check uniqueness.
    const existing = await this.prisma.productVariant.findUnique({
      where: { productId_identityKey: { productId, identityKey } },
      select: { id: true },
    });
    if (existing) {
      throw this.identityConflict();
    }

    // If no defining attributes, enforce single default.
    if (definingIds.length === 0) {
      const defaultExists = await this.prisma.productVariant.findFirst({
        where: { productId, isDefault: true },
        select: { id: true },
      });
      if (defaultExists) {
        throw this.defaultAlreadyExists();
      }
    }

    const created = await this.prisma.productVariant.create({
      data: {
        productId,
        isDefault: definingIds.length === 0 ? true : isDefault,
        status: 'ACTIVE',
        identityKey,
        values: {
          create: dto.values.map((v) => ({
            attributeId: v.attributeId,
            textValue: v.textValue ?? null,
            numberValue: v.numberValue ?? null,
            booleanValue: v.booleanValue ?? null,
          })),
        },
      },
      include: { values: true },
    });

    return toResponse(created);
  }

  async update(productId: string, variantId: string, dto: CreateVariantDto): Promise<VariantResponseDto> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { status: true },
    });
    if (!product) {
      throw this.productNotFound();
    }
    if (product.status !== 'DRAFT') {
      throw this.stateInvalid();
    }

    const existing = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
      include: { values: true },
    });
    if (!existing) {
      throw this.variantNotFound();
    }

    const defining = await this.prisma.productVariantDefiningAttribute.findMany({
      where: { productId },
      select: { attributeId: true },
    });
    const definingIds = defining.map((d) => d.attributeId).sort();
    const valueMap = new Map(dto.values.map((v) => [v.attributeId, v]));

    for (const attrId of definingIds) {
      if (!valueMap.has(attrId)) {
        throw this.missingVariantValue();
      }
    }
    for (const v of dto.values) {
      if (!definingIds.includes(v.attributeId)) {
        throw this.notDefiningAttribute();
      }
    }

    if (definingIds.length > 0) {
      const attrs = await this.prisma.attribute.findMany({
        where: { id: { in: definingIds } },
        include: { options: true },
      });
      const attrById = new Map(attrs.map((a) => [a.id, a]));
      for (const v of dto.values) {
        const attr = attrById.get(v.attributeId);
        if (!attr) throw this.attributeNotFound();
        this.validateValue(attr, v);
      }
    }

    const identityKey = this.computeIdentityKey(definingIds, valueMap);
    if (identityKey !== existing.identityKey) {
      const conflict = await this.prisma.productVariant.findUnique({
        where: { productId_identityKey: { productId, identityKey } },
        select: { id: true },
      });
      if (conflict && conflict.id !== variantId) {
        throw this.identityConflict();
      }
    }

    const updated = await this.prisma.productVariant.update({
      where: { id: variantId },
      data: {
        identityKey,
        values: {
          deleteMany: {},
          create: dto.values.map((v) => ({
            attributeId: v.attributeId,
            textValue: v.textValue ?? null,
            numberValue: v.numberValue ?? null,
            booleanValue: v.booleanValue ?? null,
          })),
        },
      },
      include: { values: true },
    });

    return toResponse(updated);
  }

  async setStatus(productId: string, variantId: string, status: 'ACTIVE' | 'INACTIVE'): Promise<VariantResponseDto> {
    const product = await this.prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
    if (!product) throw this.productNotFound();

    const existing = await this.prisma.productVariant.findFirst({ where: { id: variantId, productId }, include: { values: true } });
    if (!existing) throw this.variantNotFound();

    // Prevent deactivating the only active default? Allow.
    const updated = await this.prisma.productVariant.update({
      where: { id: variantId },
      data: { status },
      include: { values: true },
    });
    return toResponse(updated);
  }

  private computeIdentityKey(definingIds: string[], valueMap: Map<string, { attributeId: string; textValue?: string | null; numberValue?: number | null; booleanValue?: boolean | null }>): string {
    if (definingIds.length === 0) {
      return '__default__';
    }
    return definingIds
      .map((attrId) => {
        const v = valueMap.get(attrId)!;
        let canonical = '';
        if (v.textValue !== undefined && v.textValue !== null) canonical = `t:${v.textValue}`;
        else if (v.numberValue !== undefined && v.numberValue !== null) canonical = `n:${v.numberValue}`;
        else if (v.booleanValue !== undefined && v.booleanValue !== null) canonical = `b:${v.booleanValue}`;
        return `${attrId}=${canonical}`;
      })
      .sort()
      .join('|');
  }

  private validateValue(attr: { dataType: AttributeDataType; mode: AttributeMode; options?: { label: string }[] }, v: { textValue?: string | null; numberValue?: number | null; booleanValue?: boolean | null }): void {
    const { dataType, mode, options } = attr;
    // type checks
    if (dataType === AttributeDataType.TEXT) {
      if (v.textValue === undefined || v.textValue === null) throw this.invalidValue();
      if (v.numberValue !== undefined || v.booleanValue !== undefined) throw this.invalidValue();
    } else if (dataType === AttributeDataType.NUMBER) {
      if (v.numberValue === undefined || v.numberValue === null) throw this.invalidValue();
      if (v.textValue !== undefined || v.booleanValue !== undefined) throw this.invalidValue();
    } else if (dataType === AttributeDataType.BOOLEAN) {
      if (v.booleanValue === undefined || v.booleanValue === null) throw this.invalidValue();
      if (v.textValue !== undefined || v.numberValue !== undefined) throw this.invalidValue();
    }

    // mode checks
    if (mode === AttributeMode.PREDEFINED_ONLY || mode === AttributeMode.BOTH) {
      if (mode === AttributeMode.PREDEFINED_ONLY) {
        const labels = (options ?? []).map((o: { label: string }) => o.label);
        let candidate: string;
        if (dataType === AttributeDataType.TEXT) candidate = v.textValue as string;
        else if (dataType === AttributeDataType.NUMBER) candidate = String(v.numberValue);
        else candidate = String(v.booleanValue);
        if (!labels.includes(candidate)) {
          throw this.invalidOption();
        }
      }
    }
    if (mode === AttributeMode.FREE_FORM_ONLY) {
      // no option restriction
    }
  }

  private productNotFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.PRODUCT_NOT_FOUND, message: 'The requested product was not found.' });
  }

  private variantNotFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.PRODUCT_NOT_FOUND, message: 'The requested variant was not found.' });
  }

  private attributeNotFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.ATTRIBUTE_NOT_FOUND, message: 'The requested attribute was not found.' });
  }

  private attributeNotApplicable(): BadRequestException {
    return new BadRequestException({ code: ERROR_CODES.PRODUCT_PRIMARY_CATEGORY_INVALID, message: 'The attribute is not applicable to the primary category.' });
  }

  private stateInvalid(): ConflictException {
    return new ConflictException({ code: ERROR_CODES.PRODUCT_STATE_INVALID, message: 'The product state does not allow this operation.' });
  }

  private missingVariantValue(): BadRequestException {
    return new BadRequestException({ code: ERROR_CODES.PRODUCT_PUBLICATION_INVALID, message: 'A defining attribute value is missing.' });
  }

  private notDefiningAttribute(): BadRequestException {
    return new BadRequestException({ code: ERROR_CODES.PRODUCT_PUBLICATION_INVALID, message: 'The attribute is not a defining attribute.' });
  }

  private invalidValue(): BadRequestException {
    return new BadRequestException({ code: ERROR_CODES.PRODUCT_PUBLICATION_INVALID, message: 'Invalid attribute value payload.' });
  }

  private invalidOption(): BadRequestException {
    return new BadRequestException({ code: ERROR_CODES.PRODUCT_PUBLICATION_INVALID, message: 'The value is not a valid option.' });
  }

  private defaultNotAllowed(): BadRequestException {
    return new BadRequestException({ code: ERROR_CODES.PRODUCT_PUBLICATION_INVALID, message: 'Default variant is only allowed when no defining attributes are set.' });
  }

  private defaultRequired(): BadRequestException {
    return new BadRequestException({ code: ERROR_CODES.PRODUCT_PUBLICATION_INVALID, message: 'A variant must be default when no defining attributes are set.' });
  }

  private defaultAlreadyExists(): ConflictException {
    return new ConflictException({ code: ERROR_CODES.PRODUCT_STATE_INVALID, message: 'A default variant already exists.' });
  }

  private identityConflict(): ConflictException {
    return new ConflictException({ code: ERROR_CODES.PRODUCT_CATEGORY_OVERLAP, message: 'A variant with the same identity already exists.' });
  }
}