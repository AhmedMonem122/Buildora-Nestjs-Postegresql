import { Module } from '@nestjs/common';
import { JobQueueService } from './job-queue.service.js';
import { JobsWorkerController } from './jobs-worker.controller.js';

@Module({
  controllers: [JobsWorkerController],
  providers: [JobQueueService],
  exports: [JobQueueService],
})
export class JobsModule {}