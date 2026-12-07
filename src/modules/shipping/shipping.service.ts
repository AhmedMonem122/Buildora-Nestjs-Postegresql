import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

@Injectable()
export class ShippingService {
  constructor(private readonly prisma: PrismaService) {}

  async get(vendorId: string, vendorOrderId: string): Promise<unknown> {
    const vo = await this.prisma.vendorOrder.findFirst({ where: { id: vendorOrderId, vendorId } });
    if (!vo) throw new NotFoundException('Vendor order not found.');
    const shipment = await this.prisma.shipment.findUnique({ where: { vendorOrderId } });
    if (!shipment) throw new NotFoundException('Shipment not found.');
    return shipment;
  }

  async create(vendorId: string, vendorOrderId: string, carrier?: string, trackingNumber?: string): Promise<unknown> {
    const vo = await this.prisma.vendorOrder.findFirst({ where: { id: vendorOrderId, vendorId } });
    if (!vo) throw new NotFoundException('Vendor order not found.');
    const existing = await this.prisma.shipment.findUnique({ where: { vendorOrderId } });
    if (existing) throw new BadRequestException('Shipment already exists.');
    return this.prisma.shipment.create({
      data: { vendorOrderId, carrier, trackingNumber, status: 'PENDING' },
    });
  }

  async updateStatus(
    vendorId: string,
    vendorOrderId: string,
    status: 'PENDING' | 'SHIPPED' | 'DELIVERED',
    carrier?: string,
    trackingNumber?: string,
  ): Promise<unknown> {
    const vo = await this.prisma.vendorOrder.findFirst({ where: { id: vendorOrderId, vendorId } });
    if (!vo) throw new NotFoundException('Vendor order not found.');
    const shipment = await this.prisma.shipment.findUnique({ where: { vendorOrderId } });
    if (!shipment) throw new NotFoundException('Shipment not found.');

    if (status === 'SHIPPED' && shipment.status !== 'PENDING') {
      throw new BadRequestException('Shipment has already started.');
    }
    if (status === 'DELIVERED' && shipment.status !== 'SHIPPED') {
      throw new BadRequestException('Shipment must be shipped before delivery.');
    }
    if (status === 'PENDING' && shipment.status !== 'PENDING') {
      throw new BadRequestException('Shipment status cannot revert.');
    }

    const data: Record<string, unknown> = { status };
    if (carrier) data.carrier = carrier;
    if (trackingNumber) data.trackingNumber = trackingNumber;
    if (status === 'SHIPPED') data.shippedAt = new Date();
    if (status === 'DELIVERED') data.deliveredAt = new Date();

    const updated = await this.prisma.shipment.update({ where: { vendorOrderId }, data });

    if (status === 'DELIVERED') {
      await this.prisma.vendorOrder.update({ where: { id: vendorOrderId }, data: { status: 'FULFILLED' } });
      const order = await this.prisma.order.findUnique({ where: { id: vo.orderId }, include: { vendorOrders: true } });
      if (order && order.vendorOrders.every((v) => v.status === 'FULFILLED' || v.id === vendorOrderId)) {
        await this.prisma.order.update({ where: { id: vo.orderId }, data: { status: 'COMPLETED' } });
      }
    }
    return updated;
  }
}