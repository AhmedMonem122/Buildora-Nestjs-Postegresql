import { Module } from '@nestjs/common';
import { EmailModule } from '../../infrastructure/email/email.module.js';
import { RealtimeModule } from '../realtime/realtime.module.js';
import { NotificationController } from './notification.controller.js';
import { NotificationService } from './notification.service.js';

@Module({
  imports: [EmailModule, RealtimeModule],
  controllers: [NotificationController],
  providers: [NotificationService],
  exports: [NotificationService],
})
export class NotificationsModule {}