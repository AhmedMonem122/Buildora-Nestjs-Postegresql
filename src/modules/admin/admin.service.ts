import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

const SAFE_USER_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  avatarUrl: true,
  status: true,
  emailVerifiedAt: true,
  deactivatedAt: true,
  suspendedAt: true,
  passwordChangedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

const SUPER_ADMIN_KEY = 'SUPER_ADMIN';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async dashboard(): Promise<unknown> {
    const [users, vendors, orders, payments, refunds, shipments, coupons, securityEvents] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.vendor.count(),
      this.prisma.order.count(),
      this.prisma.payment.count(),
      this.prisma.refund.count(),
      this.prisma.shipment.count(),
      this.prisma.coupon.count(),
      this.prisma.securityEvent.count(),
    ]);
    return {
      metrics: {
        users: { value: users, label: 'SIMULATED' },
        vendors: { value: vendors, label: 'SIMULATED' },
        orders: { value: orders, label: 'SIMULATED' },
        payments: { value: payments, label: 'SIMULATED' },
        refunds: { value: refunds, label: 'SIMULATED' },
        shipments: { value: shipments, label: 'SIMULATED' },
        coupons: { value: coupons, label: 'SIMULATED' },
        securityEvents: { value: securityEvents, label: 'SIMULATED' },
      },
      zeroStockListings: await this.prisma.inventoryItem.count({ where: { quantity: 0 } }),
    };
  }

  async listUsers(): Promise<unknown> {
    return this.prisma.user.findMany({
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        status: true,
        createdAt: true,
        platformRoles: {
          select: { platformRole: { select: { key: true, name: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async listPlatformRoles(): Promise<unknown> {
    return this.prisma.platformRole.findMany({
      orderBy: { key: 'asc' },
      select: {
        id: true,
        key: true,
        name: true,
        description: true,
        isSystem: true,
        permissions: {
          select: {
            platformPermission: { select: { key: true, description: true } },
          },
        },
      },
    });
  }

  async getUser(id: string): Promise<unknown> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: SAFE_USER_SELECT,
    });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  async getUserWithRoles(userId: string): Promise<unknown> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...SAFE_USER_SELECT,
        platformRoles: {
          include: {
            platformRole: {
              select: {
                id: true,
                key: true,
                name: true,
                description: true,
                isSystem: true,
                permissions: {
                  select: {
                    platformPermission: {
                      select: { key: true, description: true },
                    },
                  },
                },
              },
            },
          },
        },
        vendorMemberships: {
          include: {
            vendor: {
              select: { id: true, name: true, slug: true, status: true },
            },
            roles: {
              include: {
                vendorRole: {
                  select: {
                    id: true,
                    key: true,
                    name: true,
                    description: true,
                    isSystem: true,
                    isOwner: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found.');
    return user;
  }

  async assignPlatformRole(actorUserId: string, targetUserId: string, roleKey: string): Promise<unknown> {
    if (actorUserId === targetUserId) {
      throw new ConflictException('Cannot assign a role to yourself.');
    }

    const role = await this.prisma.platformRole.findUnique({
      where: { key: roleKey },
      select: { id: true, key: true, name: true },
    });
    if (!role) {
      throw new NotFoundException(`Platform role "${roleKey}" not found.`);
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, status: true },
    });
    if (!targetUser) {
      throw new NotFoundException('Target user not found.');
    }

    const assignment = await this.prisma.userPlatformRole.upsert({
      where: { userId_platformRoleId: { userId: targetUserId, platformRoleId: role.id } },
      create: {
        userId: targetUserId,
        platformRoleId: role.id,
        assignedByUserId: actorUserId,
      },
      update: {
        assignedByUserId: actorUserId,
      },
    });

    await this.prisma.securityEvent.create({
      data: {
        type: 'OWNERSHIP_GRANTED',
        actorUserId,
        subjectUserId: targetUserId,
        metadata: { action: 'platform_role_assigned', roleKey: role.key },
      },
    });

    return assignment;
  }

  async removePlatformRole(actorUserId: string, targetUserId: string, roleKey: string): Promise<unknown> {
    if (actorUserId === targetUserId) {
      throw new ConflictException('Cannot remove a role from yourself.');
    }

    const role = await this.prisma.platformRole.findUnique({
      where: { key: roleKey },
      select: { id: true, key: true },
    });
    if (!role) {
      throw new NotFoundException(`Platform role "${roleKey}" not found.`);
    }

    // Prevent removing the last SUPER_ADMIN
    if (role.key === SUPER_ADMIN_KEY) {
      const holders = await this.prisma.userPlatformRole.findMany({
        where: { platformRoleId: role.id },
        include: { user: { select: { status: true } } },
      });
      const activeHolders = holders.filter((h) => h.user.status === 'ACTIVE');
      const targetIsHolder = activeHolders.some((h) => h.userId === targetUserId);
      if (targetIsHolder && activeHolders.length <= 1) {
        throw new ConflictException('Cannot remove the last active SUPER_ADMIN.');
      }
    }

    const deleted = await this.prisma.userPlatformRole.delete({
      where: { userId_platformRoleId: { userId: targetUserId, platformRoleId: role.id } },
    });

    await this.prisma.securityEvent.create({
      data: {
        type: 'OWNERSHIP_REVOKED',
        actorUserId,
        subjectUserId: targetUserId,
        metadata: { action: 'platform_role_removed', roleKey: role.key },
      },
    });

    return deleted;
  }


  async convertToVendor(actorUserId: string, targetUserId: string): Promise<unknown> {
    if (actorUserId === targetUserId) {
      throw new ConflictException('Cannot convert yourself to a vendor.');
    }

    const targetUser = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, email: true, firstName: true, lastName: true, status: true },
    });
    if (!targetUser) {
      throw new NotFoundException('Target user not found.');
    }

    // Check if user already has an active vendor membership
    const memberships = await this.prisma.vendorMember.findMany({
      where: { userId: targetUserId, status: 'ACTIVE' },
      select: { id: true, vendorId: true },
    });
    if (memberships.length > 0) {
      throw new ConflictException('User already has an active vendor membership.');
    }

    // Create vendor and vendor membership atomically
    const result = await this.prisma.$transaction(async (tx) => {
      const vendor = await tx.vendor.create({
        data: {
          name: `${targetUser.firstName} ${targetUser.lastName}'s Vendor`,
          slug: `vendor-${targetUser.id.slice(0, 8)}`,
          email: targetUser.email,
          status: 'ACTIVE',
        },
      });

      const member = await tx.vendorMember.create({
        data: {
          vendorId: vendor.id,
          userId: targetUserId,
          status: 'ACTIVE',
          jobTitle: 'Owner',
          joinedAt: new Date(),
        },
      });

      // Find or create the OWNER vendor role for this vendor
      const ownerRole = await tx.vendorRole.upsert({
        where: { vendorId_key: { vendorId: vendor.id, key: 'OWNER' } },
        create: {
          vendorId: vendor.id,
          key: 'OWNER',
          name: 'Owner',
          description: 'Vendor owner with full vendor permissions.',
          isSystem: true,
          isOwner: true,
        },
        update: {
          isOwner: true,
        },
      });

      // Create vendor permissions if they don't exist
      const vendorPermissions = [
        { key: 'vendor.read', description: 'Read vendor data' },
        { key: 'vendor.update', description: 'Update vendor data' },
        { key: 'vendor.manage', description: 'Manage vendor resources' },
      ];

      for (const perm of vendorPermissions) {
        const permission = await tx.vendorPermission.upsert({
          where: { key: perm.key },
          create: { key: perm.key, description: perm.description },
          update: {},
        });

        await tx.vendorRolePermission.upsert({
          where: { vendorRoleId_permissionId: { vendorRoleId: ownerRole.id, permissionId: permission.id } },
          create: {
            vendorId: vendor.id,
            vendorRoleId: ownerRole.id,
            permissionId: permission.id,
          },
          update: {},
        });
      }

      // Assign the OWNER role to the member
      await tx.vendorMemberRole.create({
        data: {
          vendorId: vendor.id,
          vendorMemberId: member.id,
          vendorRoleId: ownerRole.id,
          assignedByUserId: actorUserId,
        },
      });

      await tx.securityEvent.create({
        data: {
          type: 'VENDOR_ROLE_CHANGED',
          actorUserId,
          subjectUserId: targetUserId,
          vendorId: vendor.id,
          metadata: { action: 'customer_converted_to_vendor', vendorId: vendor.id },
        },
      });

      return { vendor, member };
    });

    return result;
  }

  async suspendUser(actorUserId: string, userId: string): Promise<unknown> {
    if (actorUserId === userId) throw new ConflictException('Cannot suspend yourself.');
    await this.ensureNotLastAdmin(userId);
    const now = new Date();
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status: 'SUSPENDED', suspendedAt: now },
      select: SAFE_USER_SELECT,
    });
    await this.prisma.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now, revokedReason: 'ADMIN_ACTION' } });
    await this.prisma.securityEvent.create({
      data: { type: 'USER_SUSPENDED', actorUserId, subjectUserId: userId },
    });
    return updated;
  }

  async reactivateUser(actorUserId: string, userId: string): Promise<unknown> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
    if (!user) throw new NotFoundException('User not found.');
    if (user.status !== 'SUSPENDED') throw new ConflictException('Only suspended accounts can be reactivated.');
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { status: 'ACTIVE', suspendedAt: null },
      select: SAFE_USER_SELECT,
    });
    await this.prisma.securityEvent.create({
      data: { type: 'USER_REACTIVATED', actorUserId, subjectUserId: userId },
    });
    return updated;
  }

  private async ensureNotLastAdmin(userId: string): Promise<unknown> {
    const adminRoleIds = await this.prisma.platformRole.findMany({
      where: { permissions: { some: { platformPermission: { key: 'platform.admin.manage' } } } },
      select: { id: true },
    });
    const ids = adminRoleIds.map((r) => r.id);
    if (ids.length === 0) return;
    const holders = await this.prisma.userPlatformRole.findMany({
      where: { platformRoleId: { in: ids } },
      include: { user: { select: { status: true } } },
    });
    const activeHolders = holders.filter((h) => h.user.status === 'ACTIVE');
    const targetIsHolder = activeHolders.some((h) => h.userId === userId);
    if (targetIsHolder && activeHolders.length <= 1) {
      throw new ConflictException('Cannot suspend the last active platform administrator.');
    }
  }

  async listVendors(): Promise<unknown> {
    return this.prisma.vendor.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async listOrders(): Promise<unknown> {
    return this.prisma.order.findMany({ orderBy: { createdAt: 'desc' }, include: { items: true, vendorOrders: true } });
  }

  async listPayments(): Promise<unknown> {
    return this.prisma.payment.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async listRefunds(): Promise<unknown> {
    return this.prisma.refund.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async listShipments(): Promise<unknown> {
    return this.prisma.shipment.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async listSecurityEvents(): Promise<unknown> {
    return this.prisma.securityEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
  }

  async listCatalogVisibility(): Promise<unknown> {
    const [categories, products, variants] = await Promise.all([
      this.prisma.category.findMany(),
      this.prisma.product.findMany(),
      this.prisma.productVariant.findMany(),
    ]);
    return { categories, products, variants };
  }
}