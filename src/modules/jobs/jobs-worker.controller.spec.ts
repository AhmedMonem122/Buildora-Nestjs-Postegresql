import type { ConfigService } from '@nestjs/config';
import { UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { JobsWorkerController } from './jobs-worker.controller.js';
import type { JobQueueService } from './job-queue.service.js';

describe('JobsWorkerController', () => {
  const SECRET = 'a'.repeat(40);

  function build(configValue: string | undefined): { controller: JobsWorkerController; jobQueue: JobQueueService } {
    const jobQueue = {
      processPending: vi.fn().mockResolvedValue({ processed: 1, failed: 0 }),
    } as unknown as JobQueueService;
    const config = {
      get: vi.fn((key: string) => (key === 'JOB_WORKER_SECRET' ? configValue : undefined)),
    } as unknown as ConfigService;
    const controller = new JobsWorkerController(jobQueue, config);
    return { controller, jobQueue };
  }

  it('returns 503 when worker secret is not configured', async () => {
    const { controller } = build(undefined);
    await expect(controller.run(SECRET)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('rejects missing secret', async () => {
    const { controller } = build(SECRET);
    await expect(controller.run(undefined)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects wrong secret', async () => {
    const { controller } = build(SECRET);
    await expect(controller.run('b'.repeat(40))).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects secret of different length (timing-safe)', async () => {
    const { controller } = build(SECRET);
    await expect(controller.run('short')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('processes successfully with valid secret', async () => {
    const { controller, jobQueue } = build(SECRET);
    const result = await controller.run(SECRET);
    expect(result).toEqual({ processed: 1, failed: 0 });
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const processPendingMock = jobQueue.processPending as ReturnType<typeof vi.fn>;
    expect(processPendingMock).toHaveBeenCalledWith(10, 8000);
  });

  it('passes bounded limit from query', async () => {
    const { controller, jobQueue } = build(SECRET);
    await controller.run(SECRET, '3');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const processPendingMock3 = jobQueue.processPending as ReturnType<typeof vi.fn>;
    expect(processPendingMock3).toHaveBeenCalledWith(3, 8000);
  });

  it('caps limit at hard max', async () => {
    const { controller, jobQueue } = build(SECRET);
    await controller.run(SECRET, '1000');
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const processPendingMock50 = jobQueue.processPending as ReturnType<typeof vi.fn>;
    expect(processPendingMock50).toHaveBeenCalledWith(50, 8000);
  });

  it('handles empty queue result', async () => {
    const { controller, jobQueue } = build(SECRET);
    (jobQueue.processPending as ReturnType<typeof vi.fn>).mockResolvedValue({ processed: 0, failed: 0 });
    const result = await controller.run(SECRET);
    expect(result).toEqual({ processed: 0, failed: 0 });
  });
});