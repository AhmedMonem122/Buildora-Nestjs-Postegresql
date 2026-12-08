import { Controller, Headers, Post, Query, UnauthorizedException, ServiceUnavailableException } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { Public } from '../../common/decorators/public.decorator.js';
import { JobQueueService } from './job-queue.service.js';

const DEFAULT_MAX_JOBS = 10;
const HARD_MAX_JOBS = 50;
const DEFAULT_MAX_RUNTIME_MS = 8000;

function secretsEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  try {
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

@ApiTags('Jobs')
@Controller('jobs')
export class JobsWorkerController {
  constructor(
    private readonly jobQueue: JobQueueService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('run')
  @ApiOperation({ summary: 'Process pending background jobs (worker trigger)' })
  @ApiHeader({ name: 'x-job-worker-secret', required: true, description: 'Dedicated worker secret.' })
  @ApiResponse({ status: 200, description: 'Processing result.' })
  @ApiResponse({ status: 401, description: 'Invalid or missing worker secret.' })
  @ApiResponse({ status: 503, description: 'Worker not configured.' })
  async run(
    @Headers('x-job-worker-secret') secret?: string,
    @Query('limit') limitRaw?: string,
  ): Promise<{ processed: number; failed: number }> {
    const expected = this.config.get<string>('JOB_WORKER_SECRET');
    if (!expected || expected.length === 0) {
      throw new ServiceUnavailableException('Job worker is not configured.');
    }

    const provided = (Array.isArray(secret) ? secret[0] : secret) as string | undefined;
    if (!provided || !secretsEqual(provided, expected)) {
      throw new UnauthorizedException('Invalid worker secret.');
    }

    const requested = Number(limitRaw);
    const limit = Number.isFinite(requested) && requested > 0
      ? Math.min(Math.floor(requested), HARD_MAX_JOBS)
      : DEFAULT_MAX_JOBS;

    const rawRuntime = this.config.get<string>('JOB_WORKER_MAX_RUNTIME_MS');
    const parsedRuntime = rawRuntime ? Number(rawRuntime) : NaN;
    const maxRuntimeMs = Number.isFinite(parsedRuntime) && parsedRuntime > 0 ? parsedRuntime : DEFAULT_MAX_RUNTIME_MS;

    return this.jobQueue.processPending(limit, maxRuntimeMs);
  }
}