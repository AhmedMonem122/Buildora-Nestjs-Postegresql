import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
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
      select: { id: true, email: true, firstName: true, lastName: true, status: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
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