import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { RfqService } from './rfq.service.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const vendorId = '33333333-3333-4333-8333-333333333333';
const rfqId = '44444444-4444-4444-8444-444444444444';
const quoteId = '55555555-5555-4555-8555-555555555555';

function harness(prisma: any): RfqService {
  return new RfqService(prisma as PrismaService);
}

describe('RfqService', () => {
  it('createRequest creates open RFQ', async () => {
    const prisma: any = {
      rfqRequest: { create: vi.fn().mockResolvedValue({ id: rfqId, status: 'OPEN' }) },
    };
    const service = harness(prisma);

    const result = await service.createRequest(userA, { subject: 'Need pipes' } as any);
    expect(result.status).toBe('OPEN');
  });

  it('submitQuote rejects non-member', async () => {
    const prisma: any = {
      rfqRequest: { findUnique: vi.fn().mockResolvedValue({ id: rfqId, status: 'OPEN' }) },
      vendorMember: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const service = harness(prisma);

    await expect(
      service.submitQuote(userB, rfqId, { vendorId, price: 10 } as any),
    ).rejects.toMatchObject({ response: { code: 'FORBIDDEN' } });
  });

  it('submitQuote rejects duplicate quote', async () => {
    const prisma: any = {
      rfqRequest: { findUnique: vi.fn().mockResolvedValue({ id: rfqId, status: 'OPEN' }) },
      vendorMember: { findFirst: vi.fn().mockResolvedValue({ id: 'm1' }) },
      rfqQuote: { findUnique: vi.fn().mockResolvedValue({ id: quoteId }) },
    };
    const service = harness(prisma);

    await expect(
      service.submitQuote(userB, rfqId, { vendorId, price: 10 } as any),
    ).rejects.toMatchObject({ response: { code: 'BAD_REQUEST' } });
  });

  it('submitQuote creates quote for member', async () => {
    const prisma: any = {
      rfqRequest: { findUnique: vi.fn().mockResolvedValue({ id: rfqId, status: 'OPEN' }) },
      vendorMember: { findFirst: vi.fn().mockResolvedValue({ id: 'm1' }) },
      rfqQuote: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: quoteId }),
      },
    };
    const service = harness(prisma);

    const result = await service.submitQuote(userB, rfqId, { vendorId, price: 10 } as any);
    expect(result.id).toBe(quoteId);
  });

  it('acceptQuote rejects non-requester', async () => {
    const tx: any = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: rfqId, requester_user_id: userA, status: 'OPEN' }]),
      rfqQuote: { findUnique: vi.fn() },
      rfqRequest: { update: vi.fn() },
    };
    const prisma: any = {
      $transaction: vi.fn(async (cb: any) => cb(tx)),
    };
    const service = harness(prisma);

    await expect(service.acceptQuote(userB, rfqId, quoteId)).rejects.toMatchObject({
      response: { code: 'FORBIDDEN' },
    });
  });

  it('closeRequest rejects non-requester', async () => {
    const prisma: any = {
      rfqRequest: { findUnique: vi.fn().mockResolvedValue({ id: rfqId, requesterUserId: userA }) },
    };
    const service = harness(prisma);

    await expect(service.closeRequest(userB, rfqId)).rejects.toMatchObject({
      response: { code: 'FORBIDDEN' },
    });
  });
});