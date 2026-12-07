import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { JobQueueService } from './job-queue.service.js';

function harness(prisma: unknown): JobQueueService {
  return new JobQueueService(prisma as PrismaService);
}

describe('JobQueueService', () => {
  it('enqueue creates a pending job', async () => {
    const prisma = {
      backgroundJob: {
        create: vi.fn().mockResolvedValue({ id: 'job1' }),
      },
    };
    const service = harness(prisma);

    const result = await service.enqueue({ type: 'email', payload: { to: 'a@b.com' } });
    expect(result.id).toBe('job1');
    expect(prisma.backgroundJob.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ type: 'email', status: 'PENDING' }) }),
    );
  });

  it('processPending marks completed on success', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    const prisma = {
      backgroundJob: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'job1', type: 'email', payload: {}, attempts: 0, maxAttempts: 3, runAt: new Date() },
        ]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
    };
    const service = harness(prisma);
    service.register('email', handler);

    const result = await service.processPending();
    expect(result.processed).toBe(1);
    expect(result.failed).toBe(0);
    expect(handler).toHaveBeenCalled();
  });

  it('processPending retries then fails after max attempts', async () => {
    const handler = vi.fn().mockRejectedValue(new Error('boom'));
    const prisma = {
      backgroundJob: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'job1', type: 'email', payload: {}, attempts: 2, maxAttempts: 3, runAt: new Date() },
        ]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
    };
    const service = harness(prisma);
    service.register('email', handler);

    const result = await service.processPending();
    expect(result.failed).toBe(1);
    expect(prisma.backgroundJob.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });

  it('processPending marks failed when no handler', async () => {
    const prisma = {
      backgroundJob: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'job1', type: 'unknown', payload: {}, attempts: 0, maxAttempts: 3, runAt: new Date() },
        ]),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
    };
    const service = harness(prisma);

    const result = await service.processPending();
    expect(result.failed).toBe(1);
  });
});