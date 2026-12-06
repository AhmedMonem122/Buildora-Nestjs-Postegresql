import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { MessagingService } from './messaging.service.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const convId = '33333333-3333-4333-8333-333333333333';

function harness(prisma: any, realtime: any = { notifyUser: vi.fn(), publish: vi.fn() }, notifications: any = { create: vi.fn() }): MessagingService {
  return new MessagingService(prisma as PrismaService, realtime as any, notifications as any);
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
      } as any),
    ).rejects.toMatchObject({ response: { code: 'BAD_REQUEST' } });
  });

  it('createConversation rejects creator in participants', async () => {
    const prisma: any = { user: { findMany: vi.fn() } };
    const service = harness(prisma);

    await expect(
      service.createConversation(userA, { participants: [{ userId: userA }] } as any),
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
      conversation: { create: vi.fn().mockResolvedValue(created) },
    };
    const service = harness(prisma);

    const result = await service.createConversation(userA, { participants: [{ userId: userB }] } as any);
    expect(result.id).toBe(convId);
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

    await expect(service.sendMessage(userA, convId, {} as any)).rejects.toMatchObject({
      response: { code: 'BAD_REQUEST' },
    });
  });

  it('sendMessage validates attachment ownership', async () => {
    const prisma: any = {
      conversationParticipant: { findUnique: vi.fn().mockResolvedValue({ id: 'p1' }) },
    };
    const service = harness(prisma);

    await expect(
      service.sendMessage(userA, convId, { attachments: ['users/other/file.png'] } as any),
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

    const result = await service.sendMessage(userA, convId, { body: 'hi' } as any);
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