import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { ERROR_CODES } from '../../common/constants/error-codes.js';
import { CATEGORY_TREE_ADVISORY_LOCK_KEY } from '../../common/constants/catalog.constants.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { CreateCategoryDto } from './dto/create-category.dto.js';
import type { RenameCategoryDto } from './dto/rename-category.dto.js';
import type { UpdateCategoryStatusDto } from './dto/update-category-status.dto.js';
import type { ReparentCategoryDto } from './dto/reparent-category.dto.js';
import type { CategoryResponseDto, CategoryTreeNodeDto } from './dto/category-response.dto.js';
import type { PublicCategoryNodeDto } from './dto/public-category-node.dto.js';
import { isCategoryNameConflict } from './category-name-conflict.js';
import { buildCategoryTree, wouldCreateCycle } from './category-tree.js';

interface CategoryRow {
  id: string;
  name: string;
  parentId: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

const CATEGORY_RESPONSE_FIELDS = {
  id: true,
  name: true,
  parentId: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} as const;

function toResponse(row: CategoryRow): CategoryResponseDto {
  return {
    id: row.id,
    name: row.name,
    parentId: row.parentId,
    status: row.status as CategoryResponseDto['status'],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateCategoryDto): Promise<CategoryResponseDto> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CATEGORY_TREE_ADVISORY_LOCK_KEY})`;

          const parentId = dto.parentId ?? null;
          if (parentId !== null) {
            const parent = await tx.category.findUnique({
              where: { id: parentId },
              select: { id: true, status: true },
            });

            if (!parent) {
              throw this.parentNotFound();
            }

            if (parent.status !== 'ACTIVE') {
              throw this.parentInactive();
            }

            await tx.$queryRaw`SELECT id FROM categories WHERE id = ${parentId}::uuid FOR UPDATE`;
          }

          const created = await tx.category.create({
            data: {
              name: dto.name,
              parentId,
            },
            select: CATEGORY_RESPONSE_FIELDS,
          });

          return toResponse(created);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error: unknown) {
      if (isCategoryNameConflict(error)) {
        throw this.nameConflict();
      }
      if (this.isForeignKeyViolation(error)) {
        throw this.parentNotFound();
      }
      throw error;
    }
  }

  async findOne(id: string): Promise<CategoryResponseDto> {
    const row = await this.prisma.category.findUnique({
      where: { id },
      select: CATEGORY_RESPONSE_FIELDS,
    });

    if (!row) {
      throw this.notFound();
    }

    return toResponse(row);
  }

  async findAll(
    view: 'tree' | 'flat' = 'tree',
  ): Promise<CategoryResponseDto[] | CategoryTreeNodeDto[]> {
    const rows = await this.prisma.category.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: CATEGORY_RESPONSE_FIELDS,
    });

    const mapped = rows.map((row) => toResponse(row));
    mapped.sort((left, right) => {
      if (left.name < right.name) return -1;
      if (left.name > right.name) return 1;
      if (left.id < right.id) return -1;
      if (left.id > right.id) return 1;
      return 0;
    });

    if (view === 'flat') {
      return mapped;
    }

    return buildCategoryTree(mapped) as CategoryTreeNodeDto[];
  }

  async findPublicCategories(): Promise<PublicCategoryNodeDto[]> {
    const rows = await this.prisma.category.findMany({
      select: { id: true, name: true, parentId: true, status: true },
    });

    const byId = new Map(rows.map((row) => [row.id, row]));
    const visibleIds = new Set<string>();

    for (const row of rows) {
      if (row.status !== 'ACTIVE') {
        continue;
      }

      let current: string | null = row.parentId;
      const visited = new Set<string>([row.id]);
      let visible = true;

      while (current !== null) {
        if (visited.has(current)) {
          visible = false;
          break;
        }
        visited.add(current);

        const parent = byId.get(current);
        if (!parent || parent.status !== 'ACTIVE') {
          visible = false;
          break;
        }

        current = parent.parentId;
      }

      if (visible) {
        visibleIds.add(row.id);
      }
    }

    const visibleRows = rows
      .filter((row) => visibleIds.has(row.id))
      .map((row) => ({
        id: row.id,
        name: row.name,
        parentId: row.parentId,
        status: 'ACTIVE',
        createdAt: new Date(0),
        updatedAt: new Date(0),
      }));

    const tree = buildCategoryTree(visibleRows);
    const publicRoots: PublicCategoryNodeDto[] = [];
    const stack: { source: (typeof tree)[number]; target: PublicCategoryNodeDto }[] = [];

    for (const root of tree) {
      const node: PublicCategoryNodeDto = {
        id: root.id,
        name: root.name,
        parentId: root.parentId,
        children: [],
      };
      publicRoots.push(node);
      stack.push({ source: root, target: node });
    }

    while (stack.length > 0) {
      const { source, target } = stack.pop() as {
        source: (typeof tree)[number];
        target: PublicCategoryNodeDto;
      };

      for (const child of source.children) {
        const childNode: PublicCategoryNodeDto = {
          id: child.id,
          name: child.name,
          parentId: child.parentId,
          children: [],
        };
        target.children.push(childNode);
        stack.push({ source: child, target: childNode });
      }
    }

    return publicRoots;
  }

  async rename(id: string, dto: RenameCategoryDto): Promise<CategoryResponseDto> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CATEGORY_TREE_ADVISORY_LOCK_KEY})`;

          const target = await tx.category.findUnique({
            where: { id },
            select: { id: true, parentId: true, status: true },
          });

          if (!target) {
            throw this.notFound();
          }

          await tx.$queryRaw`SELECT id FROM categories WHERE id = ${id}::uuid FOR UPDATE`;

          const updated = await tx.category.update({
            where: { id },
            data: {
              name: dto.name,
            },
            select: CATEGORY_RESPONSE_FIELDS,
          });

          return toResponse(updated);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error: unknown) {
      if (isCategoryNameConflict(error)) {
        throw this.nameConflict();
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw this.notFound();
      }
      throw error;
    }
  }

  async updateStatus(id: string, dto: UpdateCategoryStatusDto): Promise<CategoryResponseDto> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CATEGORY_TREE_ADVISORY_LOCK_KEY})`;

          const target = await tx.category.findUnique({
            where: { id },
            select: { id: true },
          });

          if (!target) {
            throw this.notFound();
          }

          await tx.$queryRaw`SELECT id FROM categories WHERE id = ${id}::uuid FOR UPDATE`;

          const updated = await tx.category.update({
            where: { id },
            data: { status: dto.status },
            select: CATEGORY_RESPONSE_FIELDS,
          });

          return toResponse(updated);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw this.notFound();
      }
      throw error;
    }
  }

  async reparent(id: string, dto: ReparentCategoryDto): Promise<CategoryResponseDto> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CATEGORY_TREE_ADVISORY_LOCK_KEY})`;

          const target = await tx.category.findUnique({
            where: { id },
            select: { id: true, parentId: true, status: true },
          });

          if (!target) {
            throw this.notFound();
          }

          const proposedParentId = dto.parentId ?? null;

          if (proposedParentId === id) {
            throw this.selfParent();
          }

          if (proposedParentId !== null) {
            const parent = await tx.category.findUnique({
              where: { id: proposedParentId },
              select: { id: true, status: true },
            });

            if (!parent) {
              throw this.parentNotFound();
            }

            if (parent.status !== 'ACTIVE') {
              throw this.parentInactive();
            }
          }

          const all = await tx.category.findMany({
            select: { id: true, parentId: true },
          });
          const parentById = new Map(all.map((row) => [row.id, row.parentId]));

          if (proposedParentId !== null && wouldCreateCycle(id, proposedParentId, parentById)) {
            throw this.cycleDetected();
          }

          const idsToLock = [id, proposedParentId].filter(
            (value): value is string => value !== null,
          );
          idsToLock.sort();
          for (const lockId of idsToLock) {
            await tx.$queryRaw`SELECT id FROM categories WHERE id = ${lockId}::uuid FOR UPDATE`;
          }

          const updated = await tx.category.update({
            where: { id },
            data: { parentId: proposedParentId },
            select: CATEGORY_RESPONSE_FIELDS,
          });

          return toResponse(updated);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error: unknown) {
      if (isCategoryNameConflict(error)) {
        throw this.nameConflict();
      }
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw this.notFound();
      }
      if (this.isForeignKeyViolation(error)) {
        throw this.parentNotFound();
      }
      throw error;
    }
  }

  private isForeignKeyViolation(error: unknown): boolean {
    return (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === 'P2003' || error.code === 'P2014')
    );
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      code: ERROR_CODES.CATEGORY_NOT_FOUND,
      message: 'The requested category was not found.',
    });
  }

  private parentNotFound(): NotFoundException {
    return new NotFoundException({
      code: ERROR_CODES.CATEGORY_PARENT_NOT_FOUND,
      message: 'The requested parent category was not found.',
    });
  }

  private parentInactive(): ConflictException {
    return new ConflictException({
      code: ERROR_CODES.CATEGORY_PARENT_INACTIVE,
      message: 'The parent category is inactive.',
    });
  }

  private nameConflict(): ConflictException {
    return new ConflictException({
      code: ERROR_CODES.CATEGORY_NAME_CONFLICT,
      message: 'A category with the same name already exists under this parent.',
    });
  }

  private cycleDetected(): ConflictException {
    return new ConflictException({
      code: ERROR_CODES.CATEGORY_CYCLE_DETECTED,
      message: 'Reparenting would create a cycle in the category tree.',
    });
  }

  private selfParent(): BadRequestException {
    return new BadRequestException({
      code: ERROR_CODES.CATEGORY_SELF_PARENT,
      message: 'A category cannot be its own parent.',
    });
  }
}
