import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { CreateRfqDto } from './dto/create-rfq.dto.js';
import type { SubmitQuoteDto } from './dto/submit-quote.dto.js';

@Injectable()
export class RfqService {
  constructor(private readonly prisma: PrismaService) {}

  async createRequest(userId: string, dto: CreateRfqDto): Promise<{ id: string; status: string }> {
    const rfq = await this.prisma.rfqRequest.create({
      data: {
        requesterUserId: userId,
        subject: dto.subject,
        description: dto.description ?? null,
        status: 'OPEN',
      },
      select: { id: true, status: true },
    });

    return rfq;
  }

  async listRequests(userId: string): Promise<unknown[]> {
    return this.prisma.rfqRequest.findMany({
      where: { requesterUserId: userId },
      orderBy: [{ createdAt: 'desc' }],
      include: { quotes: true },
    });
  }

  async getRequest(userId: string, rfqId: string): Promise<unknown> {
    const rfq = await this.prisma.rfqRequest.findUnique({
      where: { id: rfqId },
      include: { quotes: true },
    });

    if (!rfq) {
      throw new NotFoundException({ code: 'RFQ_NOT_FOUND', message: 'The requested RFQ was not found.' });
    }

    // requester or a participant vendor can view? Allow requester only for now; vendors see via quotes.
    if (rfq.requesterUserId !== userId) {
      // check if user submitted a quote for a vendor
      const submitted = await this.prisma.rfqQuote.findFirst({
        where: { rfqId, submittedByUserId: userId },
      });
      if (!submitted) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'You are not authorized to view this RFQ.' });
      }
    }

    return rfq;
  }

  async submitQuote(userId: string, rfqId: string, dto: SubmitQuoteDto): Promise<{ id: string }> {
    const rfq = await this.prisma.rfqRequest.findUnique({ where: { id: rfqId } });
    if (!rfq) {
      throw new NotFoundException({ code: 'RFQ_NOT_FOUND', message: 'The requested RFQ was not found.' });
    }
    if (rfq.status !== 'OPEN') {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'RFQ is not open for quotes.' });
    }

    // verify vendor membership
    const membership = await this.prisma.vendorMember.findFirst({
      where: { vendorId: dto.vendorId, userId, status: 'ACTIVE' },
    });
    if (!membership) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'You are not an active member of this vendor.' });
    }

    const existing = await this.prisma.rfqQuote.findUnique({
      where: { rfqId_vendorId: { rfqId, vendorId: dto.vendorId } },
    });
    if (existing) {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'A quote has already been submitted for this vendor.' });
    }

    try {
      const quote = await this.prisma.rfqQuote.create({
        data: {
          rfqId,
          vendorId: dto.vendorId,
          submittedByUserId: userId,
          price: new Prisma.Decimal(dto.price),
          message: dto.message ?? null,
          status: 'SUBMITTED',
        },
        select: { id: true },
      });

      return quote;
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new BadRequestException({ code: 'BAD_REQUEST', message: 'A quote has already been submitted for this vendor.' });
      }
      throw error;
    }
  }

  async acceptQuote(userId: string, rfqId: string, quoteId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const lockedRfq = await tx.$queryRaw<{ id: string; requester_user_id: string; status: string }[]>`
        SELECT id, requester_user_id, status FROM rfq_requests WHERE id = ${rfqId}::uuid FOR UPDATE
      `;

      const rfq = lockedRfq[0];
      if (!rfq) {
        throw new NotFoundException({ code: 'RFQ_NOT_FOUND', message: 'The requested RFQ was not found.' });
      }
      if (rfq.requester_user_id !== userId) {
        throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Only the requester can accept a quote.' });
      }
      if (rfq.status !== 'OPEN') {
        throw new BadRequestException({ code: 'BAD_REQUEST', message: 'RFQ is not open.' });
      }

      const quote = await tx.rfqQuote.findUnique({ where: { id: quoteId } });
      if (!quote || quote.rfqId !== rfqId) {
        throw new NotFoundException({ code: 'RFQ_QUOTE_NOT_FOUND', message: 'The requested quote was not found.' });
      }
      if (quote.status !== 'SUBMITTED') {
        throw new BadRequestException({ code: 'BAD_REQUEST', message: 'Quote is not eligible for acceptance.' });
      }

      await tx.rfqQuote.update({ where: { id: quoteId }, data: { status: 'ACCEPTED' } });
      await tx.rfqQuote.updateMany({
        where: { rfqId, id: { not: quoteId }, status: 'SUBMITTED' },
        data: { status: 'REJECTED' },
      });
      await tx.rfqRequest.update({ where: { id: rfqId }, data: { status: 'CLOSED' } });
    });
  }

  async closeRequest(userId: string, rfqId: string): Promise<void> {
    const rfq = await this.prisma.rfqRequest.findUnique({ where: { id: rfqId } });
    if (!rfq) {
      throw new NotFoundException({ code: 'RFQ_NOT_FOUND', message: 'The requested RFQ was not found.' });
    }
    if (rfq.requesterUserId !== userId) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Only the requester can close this RFQ.' });
    }
    if (rfq.status !== 'OPEN') {
      throw new BadRequestException({ code: 'BAD_REQUEST', message: 'RFQ is not open.' });
    }

    await this.prisma.rfqRequest.update({ where: { id: rfqId }, data: { status: 'CANCELLED' } });
  }
}