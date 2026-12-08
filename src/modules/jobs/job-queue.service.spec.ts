import { Test } from '@nestjs/testing';
import { PrismaModule } from '../../infrastructure/database/prisma.module.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JobQueueService } from './job-queue.service.js';
import { JobsModule } from './jobs.module.js';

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

  it('processPending skips a job already claimed by another worker', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    const prisma = {
      backgroundJob: {
        findMany: vi.fn().mockResolvedValue([
          { id: 'job1', type: 'email', payload: {}, attempts: 0, maxAttempts: 3, runAt: new Date() },
        ]),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        update: vi.fn().mockResolvedValue({}),
      },
    };
    const service = harness(prisma);
    service.register('email', handler);

    const result = await service.processPending();
    expect(result.processed).toBe(0);
    expect(result.failed).toBe(0);
    expect(handler).not.toHaveBeenCalled();
  });

  it('processPending bounds the number of processed jobs by limit', async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    const jobs = Array.from({ length: 5 }, (_, i) => ({
      id: `job${i}`,
      type: 'email',
      payload: {},
      attempts: 0,
      maxAttempts: 3,
      runAt: new Date(),
    }));
    const prisma = {
      backgroundJob: {
        findMany: vi.fn().mockImplementation(async (args: { take?: number }) =>
          jobs.slice(0, args?.take ?? jobs.length),
        ),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
    };
    const service = harness(prisma);
    service.register('email', handler);

    const result = await service.processPending(2);
    expect(result.processed).toBe(2);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('processPending stops when maxRuntimeMs is exceeded', async () => {
    const handler = vi.fn().mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 50)));
    const jobs = Array.from({ length: 3 }, (_, i) => ({
      id: `job${i}`,
      type: 'email',
      payload: {},
      attempts: 0,
      maxAttempts: 3,
      runAt: new Date(),
    }));
    const prisma = {
      backgroundJob: {
        findMany: vi.fn().mockResolvedValue(jobs),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        update: vi.fn().mockResolvedValue({}),
      },
    };
    const service = harness(prisma);
    service.register('email', handler);

    const result = await service.processPending(10, 10);
    expect(result.processed).toBeLessThan(3);
  });
});

describe('JobsModule dependency injection', () => {
  it('resolves JobQueueService through the NestJS module context', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JobsModule, PrismaModule, ConfigModule.forRoot({ isGlobal: true })],
    })
      .overrideProvider(PrismaService)
      .useValue({
        backgroundJob: {
          create: vi.fn(),
          findMany: vi.fn(),
          updateMany: vi.fn(),
          update: vi.fn(),
        },
      })
      .overrideProvider(ConfigService)
      .useValue({ get: vi.fn(() => 'x'.repeat(40)) })
      .compile();

    const service = moduleRef.get(JobQueueService);
    expect(service).toBeInstanceOf(JobQueueService);
    await moduleRef.close();
  });
});