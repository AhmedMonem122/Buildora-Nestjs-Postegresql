import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { NotificationService } from './notification.service.js';

function harness(prisma: any, email: any = { sendNotification: vi.fn() }, realtime: any = { notifyUser: vi.fn() }): NotificationService {
  return new NotificationService(prisma as PrismaService, email as any, realtime as any);
}

describe('NotificationService', () => {
  it('creates a notification', async () => {
    const prisma = {
      notification: {
        create: vi.fn().mockResolvedValue({
          id: 'n1',
          userId: 'u1',
          type: 'info',
          title: 'Hello',
          body: 'World',
          data: null,
          readAt: null,
          createdAt: new Date(),
        }),
      },
    };
    const service = harness(prisma);

    const result = await service.create({ userId: 'u1', type: 'info', title: 'Hello', body: 'World' });
    expect(result.id).toBe('n1');
    expect(result.title).toBe('Hello');
  });

  it('list scopes by user', async () => {
    const prisma = {
      notification: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    };
    const service = harness(prisma);

    const result = await service.list('u1');
    expect(result).toEqual([]);
    expect(prisma.notification.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'u1' } }));
  });

  it('markRead returns 404 for missing', async () => {
    const prisma = {
      notification: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const service = harness(prisma);

    await expect(service.markRead('u1', 'n1')).rejects.toMatchObject({
      response: { code: 'NOTIFICATION_NOT_FOUND' },
    });
  });

  it('markAllRead updates unread', async () => {
    const prisma = {
      notification: { updateMany: vi.fn().mockResolvedValue({ count: 2 }) },
    };
    const service = harness(prisma);

    await expect(service.markAllRead('u1')).resolves.toBeUndefined();
    expect(prisma.notification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'u1', readAt: null } }),
    );
  });
});