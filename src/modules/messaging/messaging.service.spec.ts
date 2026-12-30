import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { MessagingService } from './messaging.service.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const convId = '33333333-3333-4333-8333-333333333333';

function harness(prisma: any, realtime: any = { notifyUser: vi.fn(), publish: vi.fn() }, notifications: any = { create: vi.fn() }): MessagingService {
  return new MessagingService(prisma as PrismaService, realtime, notifications);
}

describe('MessagingService', () => {
  it('createConversation rejects duplicate participants', async () => {
    const prisma: any = {
      user: { findMany: vi.fn().mockResolvedValue([{ id: userA }, { id: userB }]) },
    };
    const service = harness(prisma);

    await expect(
      service.createConversation(userA, {
        participants: [{ userId: userB }, { userId: userB }],
      }),
    ).rejects.toMatchObject({ response: { code: 'BAD_REQUEST' } });
  });

  it('createConversation rejects creator in participants', async () => {
    const prisma: any = { user: { findMany: vi.fn() } };
    const service = harness(prisma);

    await expect(
      service.createConversation(userA, { participants: [{ userId: userA }] }),
    ).rejects.toMatchObject({ response: { code: 'BAD_REQUEST' } });
  });

  it('createConversation rejects direct with more than one participant', async () => {
    const prisma: any = {
      user: { findMany: vi.fn().mockResolvedValue([{ id: userA }, { id: userB }, { id: '33333333-3333-4333-8333-333333333333' }]) },
    };
    const service = harness(prisma);

    await expect(
      service.createConversation(userA, {
        type: 'DIRECT',
        participants: [{ userId: userB }, { userId: '33333333-3333-4333-8333-333333333333' }],
      } as any),
    ).rejects.toMatchObject({ response: { code: 'BAD_REQUEST' } });
  });

  it('createConversation creates conversation with participants', async () => {
    const created = { id: convId, type: 'DIRECT', subject: null, createdById: userA, createdAt: new Date(), updatedAt: new Date() };
    const prisma: any = {
      user: { findMany: vi.fn().mockResolvedValue([{ id: userA }, { id: userB }]) },
      conversation: { create: vi.fn().mockResolvedValue(created), findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = harness(prisma);

    const result = await service.createConversation(userA, { participants: [{ userId: userB }] });
    expect(result.id).toBe(convId);
  });

  it('createConversation resolves a vendorId target to the vendor owner', async () => {
    const vendorId = '44444444-4444-7444-8444-444444444444';
    const created = { id: convId, type: 'DIRECT', subject: null, createdById: userA, createdAt: new Date(), updatedAt: new Date() };
    const prisma: any = {
      vendor: { findFirst: vi.fn().mockResolvedValue({ id: vendorId, name: 'Nile Cement Co.' }) },
      vendorMember: {
        findFirst: vi.fn().mockResolvedValue({ userId: userB }),
      },
      user: { findMany: vi.fn().mockResolvedValue([{ id: userA }, { id: userB, firstName: 'Vendor', lastName: 'Owner' }]) },
      conversation: { create: vi.fn().mockResolvedValue(created), findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = harness(prisma);

    const result = await service.createConversation(userA, { participants: [{ vendorId }] });
    expect(result.id).toBe(convId);
    expect(result.counterpartName).toBe('Nile Cement Co.');
    expect(result.counterpartKind).toBe('vendor');
    expect(result.counterpartId).toBe(vendorId);
    expect(prisma.conversation.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          participants: {
            create: [
              { userId: userA, vendorId: null },
              { userId: userB, vendorId },
            ],
          },
        }),
      }),
    );
  });

  it('createConversation rejects a participant without userId or vendorId', async () => {
    const prisma: any = {};
    const service = harness(prisma);
    await expect(
      service.createConversation(userA, { participants: [{}] }),
    ).rejects.toMatchObject({ response: { code: 'BAD_REQUEST' } });
  });

  it('createConversation reuses an existing direct conversation', async () => {
    const existing = {
      id: convId,
      type: 'DIRECT',
      subject: null,
      createdById: userA,
      createdAt: new Date(),
      updatedAt: new Date(),
      participants: [{ userId: userA }, { userId: userB }],
    };
    const prisma: any = {
      user: { findMany: vi.fn().mockResolvedValue([{ id: userA }, { id: userB, firstName: 'B', lastName: 'User' }]) },
      conversation: { create: vi.fn(), findMany: vi.fn().mockResolvedValue([existing]) },
    };
    const service = harness(prisma);

    const result = await service.createConversation(userA, { participants: [{ userId: userB }] });
    expect(result.id).toBe(convId);
    expect(result.counterpartName).toBe('B User');
    expect(prisma.conversation.create).not.toHaveBeenCalled();
  });

  it('listContacts returns active vendors and the vendor customers', async () => {
    const vendorId = '44444444-4444-7444-8444-444444444444';
    const prisma: any = {
      vendorMember: {
        findMany: vi.fn().mockResolvedValue([{ vendorId }]),
        findFirst: vi.fn(),
      },
      vendor: {
        findMany: vi.fn().mockResolvedValue([
          { id: '55555555-5555-7555-8555-555555555555', name: 'Sinai Build Supply', description: 'Tools' },
        ]),
      },
      order: {
        findMany: vi.fn().mockResolvedValue([
          { userId: userB, user: { id: userB, firstName: 'Alice', lastName: 'Buyer' } },
        ]),
      },
    };
    const service = harness(prisma);

    const contacts = await service.listContacts(userA);
    expect(contacts).toEqual([
      {
        key: 'vendor:55555555-5555-7555-8555-555555555555',
        kind: 'vendor',
        name: 'Sinai Build Supply',
        subtitle: 'Tools',
        vendorId: '55555555-5555-7555-8555-555555555555',
        userId: null,
      },
      {
        key: `user:${userB}`,
        kind: 'customer',
        name: 'Alice Buyer',
        subtitle: null,
        vendorId: null,
        userId: userB,
      },
    ]);
    expect(prisma.vendor.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'ACTIVE', id: { notIn: [vendorId] } } }),
    );
  });

  it('listMessages returns 404 for non-participant', async () => {
    const prisma: any = {
      conversationParticipant: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    const service = harness(prisma);

    await expect(service.listMessages(userA, convId)).rejects.toMatchObject({
      response: { code: 'CONVERSATION_NOT_FOUND' },
    });
  });

  it('sendMessage requires body or attachments', async () => {
    const prisma: any = {
      conversationParticipant: { findUnique: vi.fn().mockResolvedValue({ id: 'p1' }) },
    };
    const service = harness(prisma);

    await expect(service.sendMessage(userA, convId, {})).rejects.toMatchObject({
      response: { code: 'BAD_REQUEST' },
    });
  });

  it('sendMessage validates attachment ownership', async () => {
    const prisma: any = {
      conversationParticipant: { findUnique: vi.fn().mockResolvedValue({ id: 'p1' }) },
    };
    const service = harness(prisma);

    await expect(
      service.sendMessage(userA, convId, { attachments: ['users/other/file.png'] }),
    ).rejects.toMatchObject({ response: { code: 'BAD_REQUEST' } });
  });

  it('sendMessage creates message and notifies', async () => {
    const msg = { id: 'm1', conversationId: convId, senderUserId: userA, senderVendorId: null, body: 'hi', attachments: null, createdAt: new Date() };
    const prisma: any = {
      conversationParticipant: {
        findUnique: vi.fn().mockResolvedValue({ id: 'p1' }),
        findMany: vi.fn().mockResolvedValue([{ userId: userB }]),
      },
      message: { create: vi.fn().mockResolvedValue(msg) },
      conversation: { update: vi.fn().mockResolvedValue({}) },
    };
    const notifications = { create: vi.fn().mockResolvedValue({}) };
    const realtime = { notifyUser: vi.fn(), publish: vi.fn() };
    const service = harness(prisma, realtime, notifications);

    const result = await service.sendMessage(userA, convId, { body: 'hi' });
    expect(result.id).toBe('m1');
    expect(notifications.create).toHaveBeenCalled();
  });

  it('markRead updates lastReadAt', async () => {
    const prisma: any = {
      conversationParticipant: {
        findUnique: vi.fn().mockResolvedValue({ id: 'p1' }),
        update: vi.fn().mockResolvedValue({}),
      },
    };
    const service = harness(prisma);

    await expect(service.markRead(userA, convId)).resolves.toBeUndefined();
    expect(prisma.conversationParticipant.update).toHaveBeenCalled();
  });

  it('getConversation returns 404 for non-participant', async () => {
    const prisma: any = {
      conversationParticipant: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    const service = harness(prisma);

    await expect(service.getConversation(userA, convId)).rejects.toMatchObject({
      response: { code: 'CONVERSATION_NOT_FOUND' },
    });
  });
});