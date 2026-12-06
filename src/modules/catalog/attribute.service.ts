import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { CreateAttributeDto } from './dto/create-attribute.dto.js';
import type { UpdateAttributeDto } from './dto/update-attribute.dto.js';
import type { CreateAttributeOptionDto } from './dto/create-attribute-option.dto.js';
import type { AssignCategoryAttributeDto } from './dto/assign-category-attribute.dto.js';
import type { AttributeResponseDto, AttributeOptionResponseDto } from './dto/attribute-response.dto.js';

interface AttributeRow {
  id: string;
  name: string;
  mode: string;
  dataType: string;
  createdAt: Date;
  updatedAt: Date;
  options?: { id: string; label: string; createdAt: Date; updatedAt: Date }[];
}

function toOption(row: { id: string; label: string; createdAt: Date; updatedAt: Date }): AttributeOptionResponseDto {
  return {
    id: row.id,
    label: row.label,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toResponse(row: AttributeRow): AttributeResponseDto {
  return {
    id: row.id,
    name: row.name,
    mode: row.mode as AttributeResponseDto['mode'],
    dataType: row.dataType as AttributeResponseDto['dataType'],
    options: (row.options ?? []).map(toOption),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class AttributeService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateAttributeDto): Promise<AttributeResponseDto> {
    try {
      const created = await this.prisma.attribute.create({
        data: {
          name: dto.name,
          mode: dto.mode,
          dataType: dto.dataType,
          options:
            dto.options && dto.options.length > 0
              ? { create: dto.options.map((label) => ({ label })) }
              : undefined,
        },
        include: { options: { orderBy: [{ label: 'asc' }, { id: 'asc' }] } },
      });

      return toResponse(created as unknown as AttributeRow);
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        throw this.nameConflict();
      }
      throw error;
    }
  }

  async findAll(): Promise<AttributeResponseDto[]> {
    const rows = await this.prisma.attribute.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      include: { options: { orderBy: [{ label: 'asc' }, { id: 'asc' }] } },
    });

    return rows.map((row) => toResponse(row as unknown as AttributeRow));
  }

  async findOne(id: string): Promise<AttributeResponseDto> {
    const row = await this.prisma.attribute.findUnique({
      where: { id },
      include: { options: { orderBy: [{ label: 'asc' }, { id: 'asc' }] } },
    });

    if (!row) {
      throw this.notFound();
    }

    return toResponse(row as unknown as AttributeRow);
  }

  async update(id: string, dto: UpdateAttributeDto): Promise<AttributeResponseDto> {
    try {
      const updated = await this.prisma.attribute.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.mode !== undefined ? { mode: dto.mode } : {}),
        },
        include: { options: { orderBy: [{ label: 'asc' }, { id: 'asc' }] } },
      });

      return toResponse(updated as unknown as AttributeRow);
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw this.notFound();
      }
      if (this.isUniqueViolation(error)) {
        throw this.nameConflict();
      }
      throw error;
    }
  }

  async addOption(attributeId: string, dto: CreateAttributeOptionDto): Promise<AttributeOptionResponseDto> {
    const attribute = await this.prisma.attribute.findUnique({ where: { id: attributeId }, select: { id: true } });
    if (!attribute) {
      throw this.notFound();
    }

    try {
      const created = await this.prisma.attributeOption.create({
        data: { attributeId, label: dto.label },
      });

      return toOption(created);
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        throw this.optionLabelConflict();
      }
      throw error;
    }
  }

  async assignToCategory(
    categoryId: string,
    attributeId: string,
    dto: AssignCategoryAttributeDto,
  ): Promise<{ categoryId: string; attributeId: string; isRequired: boolean }> {
    const [category, attribute] = await Promise.all([
      this.prisma.category.findUnique({ where: { id: categoryId }, select: { id: true } }),
      this.prisma.attribute.findUnique({ where: { id: attributeId }, select: { id: true } }),
    ]);

    if (!category) {
      throw this.categoryNotFound();
    }
    if (!attribute) {
      throw this.notFound();
    }

    try {
      const created = await this.prisma.categoryAttribute.create({
        data: {
          categoryId,
          attributeId,
          isRequired: dto.isRequired ?? false,
        },
      });

      return {
        categoryId: created.categoryId,
        attributeId: created.attributeId,
        isRequired: created.isRequired,
      };
    } catch (error: unknown) {
      if (this.isUniqueViolation(error)) {
        throw this.categoryAttributeConflict();
      }
      throw error;
    }
  }

  async unassignFromCategory(categoryId: string, attributeId: string): Promise<void> {
    try {
      await this.prisma.categoryAttribute.delete({
        where: { categoryId_attributeId: { categoryId, attributeId } },
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw this.categoryAttributeNotFound();
      }
      throw error;
    }
  }

  private isUniqueViolation(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }

  private notFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.ATTRIBUTE_NOT_FOUND, message: 'The requested attribute was not found.' });
  }

  private nameConflict(): ConflictException {
    return new ConflictException({ code: ERROR_CODES.ATTRIBUTE_NAME_CONFLICT, message: 'An attribute with the same name already exists.' });
  }

  private optionLabelConflict(): ConflictException {
    return new ConflictException({ code: ERROR_CODES.ATTRIBUTE_OPTION_LABEL_CONFLICT, message: 'An option with the same label already exists for this attribute.' });
  }

  private categoryNotFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.CATEGORY_NOT_FOUND, message: 'The requested category was not found.' });
  }

  private categoryAttributeConflict(): ConflictException {
    return new ConflictException({ code: ERROR_CODES.CATEGORY_ATTRIBUTE_CONFLICT, message: 'This attribute is already assigned to the category.' });
  }

  private categoryAttributeNotFound(): NotFoundException {
    return new NotFoundException({ code: ERROR_CODES.CATEGORY_ATTRIBUTE_NOT_FOUND, message: 'The attribute assignment was not found.' });
  }
}