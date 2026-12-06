import { Injectable, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { EmailService } from '../../infrastructure/email/email.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import type { NotificationResponseDto } from './dto/notification-response.dto.js';

interface NotificationRow {
  id: string;
  userId: string;
  type: string;
  title: string;
  body: string | null;
  data: unknown;
  readAt: Date | null;
  createdAt: Date;
}

function toResponse(row: NotificationRow): NotificationResponseDto {
  return {
    id: row.id,
    userId: row.userId,
    type: row.type,
    title: row.title,
    body: row.body,
    data: row.data,
    readAt: row.readAt,
    createdAt: row.createdAt,
  };
}

export interface CreateNotificationInput {
  userId: string;
  email?: string;
  type: string;
  title: string;
  body?: string;
  data?: unknown;
  sendEmail?: boolean;
}

@Injectable()
export class NotificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly realtimeService: RealtimeService,
  ) {}

  async create(input: CreateNotificationInput): Promise<NotificationResponseDto> {
    const row = await this.prisma.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body ?? null,
        data: input.data === undefined ? undefined : (input.data as any),
      },
    });

    if (input.sendEmail && input.email) {
      await this.emailService.sendNotification({
        userId: input.userId,
        email: input.email,
        title: input.title,
        body: input.body,
      });
    }

    void this.realtimeService.notifyUser(input.userId, 'notification.created', toResponse(row as unknown as NotificationRow));

    return toResponse(row as unknown as NotificationRow);
  }

  async list(userId: string): Promise<NotificationResponseDto[]> {
    const rows = await this.prisma.notification.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });

    return rows.map((row) => toResponse(row as unknown as NotificationRow));
  }

  async markRead(userId: string, notificationId: string): Promise<NotificationResponseDto> {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });

    if (!existing) {
      throw new NotFoundException({ code: 'NOTIFICATION_NOT_FOUND', message: 'The requested notification was not found.' });
    }

    const updated = await this.prisma.notification.update({
      where: { id: notificationId },
      data: { readAt: existing.readAt ?? new Date() },
    });

    return toResponse(updated as unknown as NotificationRow);
  }

  async markAllRead(userId: string): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  }
}