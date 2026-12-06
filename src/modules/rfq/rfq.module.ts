import { Module } from '@nestjs/common';
import { RfqController } from './rfq.controller.js';
import { RfqService } from './rfq.service.js';

@Module({
  controllers: [RfqController],
  providers: [RfqService],
  exports: [RfqService],
})
export class RfqModule {}