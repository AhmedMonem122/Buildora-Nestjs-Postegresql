import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

export type JobHandler = (payload: unknown) => Promise<void>;

export interface EnqueueJobInput {
  type: string;
  payload?: unknown;
  runAt?: Date;
  maxAttempts?: number;
}

@Injectable()
export class JobQueueService {
  private readonly handlers = new Map<string, JobHandler>();

  constructor(private readonly prisma: PrismaService) {}

  register(type: string, handler: JobHandler): void {
    this.handlers.set(type, handler);
  }

  async enqueue(input: EnqueueJobInput): Promise<{ id: string }> {
    const job = await this.prisma.backgroundJob.create({
      data: {
        type: input.type,
        payload: input.payload === undefined ? undefined : (input.payload as never),
        runAt: input.runAt ?? new Date(),
        maxAttempts: input.maxAttempts ?? 3,
        status: 'PENDING',
      },
      select: { id: true },
    });

    return { id: job.id };
  }

  async processPending(
    limit = 10,
    maxRuntimeMs?: number,
  ): Promise<{ processed: number; failed: number }> {
    const now = new Date();
    const startedAt = Date.now();
    const candidates = await this.prisma.backgroundJob.findMany({
      where: { status: 'PENDING', runAt: { lte: now } },
      orderBy: [{ runAt: 'asc' }, { createdAt: 'asc' }],
      take: limit,
    });

    let processed = 0;
    let failed = 0;

    for (const job of candidates) {
      if (maxRuntimeMs !== undefined && Date.now() - startedAt >= maxRuntimeMs) {
        break;
      }
      const locked = await this.prisma.backgroundJob.updateMany({
        where: { id: job.id, status: 'PENDING' },
        data: { status: 'PROCESSING', lockedAt: now },
      });

      if (locked.count === 0) {
        continue;
      }

      const handler = this.handlers.get(job.type);
      if (!handler) {
        await this.prisma.backgroundJob.update({
          where: { id: job.id },
          data: { status: 'FAILED', lastError: `No handler registered for type ${job.type}` },
        });
        failed += 1;
        continue;
      }

      try {
        await handler(job.payload);
        await this.prisma.backgroundJob.update({
          where: { id: job.id },
          data: { status: 'COMPLETED', lockedAt: null },
        });
        processed += 1;
      } catch (error: unknown) {
        const attempts = job.attempts + 1;
        const maxAttempts = job.maxAttempts;
        const message = error instanceof Error ? error.message : String(error);

        if (attempts >= maxAttempts) {
          await this.prisma.backgroundJob.update({
            where: { id: job.id },
            data: { status: 'FAILED', attempts, lastError: message, lockedAt: null },
          });
          failed += 1;
        } else {
          const backoffMs = Math.min(1000 * 2 ** (attempts - 1), 60000);
          await this.prisma.backgroundJob.update({
            where: { id: job.id },
            data: {
              status: 'PENDING',
              attempts,
              lastError: message,
              runAt: new Date(Date.now() + backoffMs),
              lockedAt: null,
            },
          });
        }
      }
    }

    return { processed, failed };
  }
}